import crypto from 'crypto';
import type {
  AlertCondition,
  CorporateActionEvent,
  ExecutionMode,
  JournalEntry,
  LedgerEntryType,
  OhlcvBar,
  OrderSide,
  PaperAccount,
  PaperFill,
  PaperOrder,
  PaperOrderRequest,
  PaperQuoteSnapshot,
  PaperWorkspaceSnapshot,
  PriceAlert,
} from '../../src/types/paper.ts';
import {
  applyCorporateActionToLots,
  applyFillFifoAccounting,
  computeAccountMetrics,
  computePortfolioAnalytics,
  roundQty,
  roundUsd,
  validateOrderRequest,
  evaluateOrderFill,
} from '../../src/utils/paperTradingEngine.ts';
import { getUsMarketSessionInfo } from '../../src/utils/technicalIndicators.ts';
import { paperMarketDataEngine } from './paperMarketDataEngine.ts';
import { paperTradingStore } from './paperTradingStore.ts';
import { usSecurityMaster } from './usSecurityMaster.ts';
import { fetchYahooChart } from './yahooSession.ts';

class PaperTradingService {
  private wired = false;

  initListeners() {
    if (this.wired) return;
    this.wired = true;
    paperMarketDataEngine.onQuotesUpdated((quotes) => {
      this.processMarketQuotes(quotes);
    });
  }

  async getWorkspaceSnapshot(
    ownerUid: string,
    accountId?: string | null
  ): Promise<PaperWorkspaceSnapshot> {
    this.initListeners();
    await usSecurityMaster.ensureInitialized();

    const account = paperTradingStore.getAccountForOwner(ownerUid, accountId);
    if (!account) {
      throw new Error('Requested trading account was not found or belongs to another user.');
    }
    const accounts = paperTradingStore.listAccounts(ownerUid);
    const orders = paperTradingStore.listOrders(account.id);
    const fills = paperTradingStore.listFills(account.id);
    const lots = paperTradingStore.listLots(account.id);
    const ledger = paperTradingStore.listLedger(account.id);
    const corporateActions = paperTradingStore.listCorporateActions(account.id);
    const journal = paperTradingStore.listJournal(account.id);
    const watchlists = paperTradingStore.listWatchlists(account.id);
    const alerts = paperTradingStore.listAlerts(account.id);
    const equitySnapshots = paperTradingStore.listEquityHistory(account.id);

    // Ensure held tickers + default watchlist tickers have hydrated quotes
    const neededTickers = new Set<string>();
    for (const l of lots) neededTickers.add(l.ticker);
    for (const wl of watchlists) {
      for (const t of wl.tickers.slice(0, 15)) neededTickers.add(t);
    }
    if (neededTickers.size > 0) {
      await paperMarketDataEngine.getQuotes(Array.from(neededTickers), false);
    }

    const secMap = await usSecurityMaster.getByTickerMap();
    const quoteMap = paperMarketDataEngine.getCachedQuoteMap();

    const { metrics, positions } = computeAccountMetrics({
      account,
      lots,
      fills,
      securitiesByTicker: secMap,
      quotesByTicker: quoteMap,
    });

    const analytics = computePortfolioAnalytics({
      account,
      metrics,
      positions,
      fills,
      ledger,
      equitySnapshots,
    });

    return {
      account,
      accounts,
      metrics,
      orders,
      fills,
      positions,
      lots,
      ledger,
      corporateActions,
      journal,
      watchlists,
      alerts,
      analytics,
      session: getUsMarketSessionInfo(),
      providerStatus: paperMarketDataEngine.getProviderStatus(),
    };
  }

  async submitOrder(
    ownerUid: string,
    rawReq: PaperOrderRequest
  ): Promise<{
    accepted: boolean;
    error?: string;
    order?: PaperOrder;
    childOrders?: PaperOrder[];
    fills?: PaperFill[];
  }> {
    this.initListeners();
    await usSecurityMaster.ensureInitialized();

    const ticker = rawReq.ticker.trim().toUpperCase();
    const req: PaperOrderRequest = { ...rawReq, ticker };
    const account = paperTradingStore.getAccountForOwner(ownerUid, req.accountId || null);
    if (!account) {
      return { accepted: false, error: 'Trading account not found or unauthorized.' };
    }
    const security = await usSecurityMaster.getSecurity(ticker);
    const quotes = await paperMarketDataEngine.getQuotes([ticker], false);
    const quote = quotes[0] ?? null;
    const session = getUsMarketSessionInfo();

    const secMap = await usSecurityMaster.getByTickerMap();
    const quoteMap = paperMarketDataEngine.getCachedQuoteMap();
    const lots = paperTradingStore.listLots(account.id);
    const existingFills = paperTradingStore.listFills(account.id);
    const { metrics, positions } = computeAccountMetrics({
      account,
      lots,
      fills: existingFills,
      securitiesByTicker: secMap,
      quotesByTicker: quoteMap,
    });

    const validation = validateOrderRequest({
      req,
      account,
      security,
      quote,
      session,
      positions,
      metrics,
    });

    const now = new Date().toISOString();
    const mode: ExecutionMode = req.executionMode ?? 'LIVE_FEED';

    if (!validation.valid) {
      const rejectedOrder: PaperOrder = {
        id: `ord-${crypto.randomUUID().slice(0, 8)}`,
        accountId: account.id,
        ticker,
        side: req.side,
        orderType: req.orderType,
        quantity: roundQty(req.quantity),
        filledQuantity: 0,
        remainingQuantity: roundQty(req.quantity),
        avgFillPrice: null,
        limitPrice: req.limitPrice ?? null,
        stopPrice: req.stopPrice ?? null,
        trailAmount: req.trailAmount ?? null,
        trailPercent: req.trailPercent ?? null,
        trailAnchorPrice: null,
        takeProfitPrice: req.takeProfitPrice ?? null,
        stopLossPrice: req.stopLossPrice ?? null,
        parentOrderId: null,
        ocoGroupId: null,
        timeInForce: req.timeInForce,
        extendedHours: Boolean(req.extendedHours),
        status: 'REJECTED',
        rejectReason: validation.reason ?? 'Order validation failed.',
        executionNotes: null,
        submittedAt: now,
        updatedAt: now,
        filledAt: null,
      };
      paperTradingStore.upsertOrder(rejectedOrder);
      return {
        accepted: false,
        error: validation.reason,
        order: rejectedOrder,
      };
    }

    // Special handling for OCO order pair: creates two linked resting exit/entry orders
    if (req.orderType === 'OCO') {
      const ocoGroupId = `oco-${crypto.randomUUID().slice(0, 8)}`;
      const limitLeg: PaperOrder = {
        id: `ord-${crypto.randomUUID().slice(0, 8)}`,
        accountId: account.id,
        ticker,
        side: req.side,
        orderType: 'LIMIT',
        quantity: roundQty(req.quantity),
        filledQuantity: 0,
        remainingQuantity: roundQty(req.quantity),
        avgFillPrice: null,
        limitPrice: req.ocoLimitPrice!,
        stopPrice: null,
        trailAmount: null,
        trailPercent: null,
        trailAnchorPrice: null,
        takeProfitPrice: null,
        stopLossPrice: null,
        parentOrderId: null,
        ocoGroupId,
        timeInForce: req.timeInForce,
        extendedHours: Boolean(req.extendedHours),
        status: 'ACCEPTED',
        rejectReason: null,
        executionNotes: `OCO Limit leg (${ocoGroupId})`,
        submittedAt: now,
        updatedAt: now,
        filledAt: null,
      };
      const stopLeg: PaperOrder = {
        id: `ord-${crypto.randomUUID().slice(0, 8)}`,
        accountId: account.id,
        ticker,
        side: req.side,
        orderType: 'STOP',
        quantity: roundQty(req.quantity),
        filledQuantity: 0,
        remainingQuantity: roundQty(req.quantity),
        avgFillPrice: null,
        limitPrice: null,
        stopPrice: req.ocoStopPrice!,
        trailAmount: null,
        trailPercent: null,
        trailAnchorPrice: null,
        takeProfitPrice: null,
        stopLossPrice: null,
        parentOrderId: null,
        ocoGroupId,
        timeInForce: req.timeInForce,
        extendedHours: false,
        status: 'ACCEPTED',
        rejectReason: null,
        executionNotes: `OCO Stop leg (${ocoGroupId})`,
        submittedAt: now,
        updatedAt: now,
        filledAt: null,
      };

      paperTradingStore.runTransaction(() => {
        paperTradingStore.upsertOrder(limitLeg);
        paperTradingStore.upsertOrder(stopLeg);
      });
      paperMarketDataEngine.broadcastAccountSync(account.id, ownerUid);
      return { accepted: true, order: limitLeg, childOrders: [stopLeg], fills: [] };
    }

    const baseOrder: PaperOrder = {
      id: `ord-${crypto.randomUUID().slice(0, 8)}`,
      accountId: account.id,
      ticker,
      side: req.side,
      orderType: req.orderType,
      quantity: roundQty(req.quantity),
      filledQuantity: 0,
      remainingQuantity: roundQty(req.quantity),
      avgFillPrice: null,
      limitPrice: req.limitPrice ?? null,
      stopPrice: req.stopPrice ?? null,
      trailAmount: req.trailAmount ?? null,
      trailPercent: req.trailPercent ?? null,
      trailAnchorPrice:
        req.orderType === 'TRAILING_STOP'
          ? mode === 'HISTORICAL_REPLAY'
            ? req.replayBar?.close ?? null
            : quote?.price ?? null
          : null,
      takeProfitPrice: req.takeProfitPrice ?? null,
      stopLossPrice: req.stopLossPrice ?? null,
      parentOrderId: null,
      ocoGroupId: null,
      timeInForce: req.timeInForce,
      extendedHours: Boolean(req.extendedHours),
      status: 'ACCEPTED',
      rejectReason: null,
      executionNotes:
        mode === 'HISTORICAL_REPLAY'
          ? 'Submitted in Historical Bar Replay mode'
          : `Routed to Paper Execution Engine (${quote?.dataSource ?? 'Working'})`,
      submittedAt: now,
      updatedAt: now,
      filledAt: null,
    };

    const resultFills: PaperFill[] = [];
    const childOrders: PaperOrder[] = [];

    paperTradingStore.runTransaction(() => {
      paperTradingStore.upsertOrder(baseOrder);

      const evalOutcome = evaluateOrderFill({
        order: baseOrder,
        account,
        quote,
        replayBar: req.replayBar,
        executionMode: mode,
        session,
      });

      if (evalOutcome.action === 'FILL' || evalOutcome.action === 'PARTIAL_FILL') {
        const fill = this.applyExecutionTx({
          order: baseOrder,
          account,
          fillData: evalOutcome.fill!,
          executionMode: mode,
          feedSource:
            mode === 'HISTORICAL_REPLAY'
              ? 'Historical Bar Replay'
              : quote?.dataSource ?? 'Simulated Execution',
          secMap,
          quoteMap,
        });
        resultFills.push(fill);

        // Spawn Bracket Take-Profit & Stop-Loss OCO child legs on bracket entry fill
        if (baseOrder.orderType === 'BRACKET' && baseOrder.stopLossPrice && baseOrder.takeProfitPrice) {
          const exitSide: OrderSide = baseOrder.side === 'BUY' ? 'SELL' : 'COVER';
          const bracketOco = `oco-brk-${crypto.randomUUID().slice(0, 6)}`;
          const filledNow = fill.quantity;

          const tpOrder: PaperOrder = {
            id: `ord-${crypto.randomUUID().slice(0, 8)}`,
            accountId: account.id,
            ticker,
            side: exitSide,
            orderType: 'LIMIT',
            quantity: filledNow,
            filledQuantity: 0,
            remainingQuantity: filledNow,
            avgFillPrice: null,
            limitPrice: baseOrder.takeProfitPrice,
            stopPrice: null,
            trailAmount: null,
            trailPercent: null,
            trailAnchorPrice: null,
            takeProfitPrice: null,
            stopLossPrice: null,
            parentOrderId: baseOrder.id,
            ocoGroupId: bracketOco,
            timeInForce: 'GTC',
            extendedHours: false,
            status: 'ACCEPTED',
            rejectReason: null,
            executionNotes: `Bracket Take-Profit leg for ${baseOrder.id}`,
            submittedAt: now,
            updatedAt: now,
            filledAt: null,
          };

          const slOrder: PaperOrder = {
            id: `ord-${crypto.randomUUID().slice(0, 8)}`,
            accountId: account.id,
            ticker,
            side: exitSide,
            orderType: 'STOP',
            quantity: filledNow,
            filledQuantity: 0,
            remainingQuantity: filledNow,
            avgFillPrice: null,
            limitPrice: null,
            stopPrice: baseOrder.stopLossPrice,
            trailAmount: null,
            trailPercent: null,
            trailAnchorPrice: null,
            takeProfitPrice: null,
            stopLossPrice: null,
            parentOrderId: baseOrder.id,
            ocoGroupId: bracketOco,
            timeInForce: 'GTC',
            extendedHours: false,
            status: 'ACCEPTED',
            rejectReason: null,
            executionNotes: `Bracket Stop-Loss leg for ${baseOrder.id}`,
            submittedAt: now,
            updatedAt: now,
            filledAt: null,
          };

          paperTradingStore.upsertOrder(tpOrder);
          paperTradingStore.upsertOrder(slOrder);
          childOrders.push(tpOrder, slOrder);
        }
      }
    });

    paperMarketDataEngine.broadcastAccountSync(account.id, ownerUid);
    const refreshedOrder = paperTradingStore.getOrder(baseOrder.id) ?? baseOrder;
    return { accepted: true, order: refreshedOrder, childOrders, fills: resultFills };
  }

  private applyExecutionTx(params: {
    order: PaperOrder;
    account: PaperAccount;
    fillData: NonNullable<ReturnType<typeof evaluateOrderFill>['fill']>;
    executionMode: ExecutionMode;
    feedSource: string;
    secMap: Map<string, Awaited<ReturnType<typeof usSecurityMaster.getByTickerMap>> extends Map<string, infer V> ? V : never>;
    quoteMap: Map<string, PaperQuoteSnapshot>;
  }): PaperFill {
    const { order, account, fillData, executionMode, feedSource, secMap, quoteMap } = params;
    const now = new Date().toISOString();
    const prevFilled = order.filledQuantity;
    const newFilledTotal = roundQty(prevFilled + fillData.filledQty);
    const remaining = roundQty(Math.max(0, order.quantity - newFilledTotal));
    const weightedAvg =
      prevFilled > 0 && order.avgFillPrice
        ? (prevFilled * order.avgFillPrice + fillData.filledQty * fillData.fillPrice) / newFilledTotal
        : fillData.fillPrice;

    order.filledQuantity = newFilledTotal;
    order.remainingQuantity = remaining;
    order.avgFillPrice = Number(weightedAvg.toFixed(4));
    order.status = remaining <= 1e-7 ? 'FILLED' : 'PARTIALLY_FILLED';
    order.executionNotes = fillData.notes;
    order.updatedAt = now;
    if (order.status === 'FILLED') {
      order.filledAt = now;
    }

    const currentLots = paperTradingStore.listLots(account.id);
    const acctFillsBefore = paperTradingStore.listFills(account.id);
    const lotId = `lot-${crypto.randomUUID().slice(0, 8)}`;

    const fifo = applyFillFifoAccounting({
      lots: currentLots,
      accountId: account.id,
      ticker: order.ticker,
      side: order.side,
      qty: fillData.filledQty,
      fillPrice: fillData.fillPrice,
      stopLossPrice: order.stopLossPrice,
      takeProfitPrice: order.takeProfitPrice,
      timestamp: now,
      newLotId: lotId,
    });

    const newCash = roundUsd(account.cashBalance + fifo.cashDelta);
    const newShortProceeds = roundUsd(Math.max(0, account.shortProceeds + fifo.shortProceedsDelta));

    paperTradingStore.updateAccountBalances(account.id, newCash, newShortProceeds);
    account.cashBalance = newCash;
    account.shortProceeds = newShortProceeds;
    paperTradingStore.replaceAccountLots(account.id, fifo.updatedLots);
    paperTradingStore.upsertOrder(order);

    const fill: PaperFill = {
      id: `fill-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      accountId: account.id,
      ticker: order.ticker,
      side: order.side,
      quantity: fillData.filledQty,
      price: fillData.fillPrice,
      referenceBid: fillData.referenceBid,
      referenceAsk: fillData.referenceAsk,
      slippageBps: fillData.slippageBps,
      spreadCost: fillData.spreadCost,
      realisedPnl: fifo.realisedPnl,
      feedSource,
      executionMode,
      notes: fillData.notes,
      executedAt: now,
    };
    paperTradingStore.insertFill(fill);

    const ledgerTypeMap: Record<OrderSide, LedgerEntryType> = {
      BUY: 'TRADE_BUY',
      SELL: 'TRADE_SELL',
      SHORT: 'SHORT_SALE',
      COVER: 'BUY_TO_COVER',
    };
    paperTradingStore.insertLedger({
      id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
      accountId: account.id,
      type: ledgerTypeMap[order.side],
      ticker: order.ticker,
      amountCash: fifo.cashDelta,
      balanceAfter: newCash,
      description: `${order.side} ${fillData.filledQty} ${order.ticker} @ $${fillData.fillPrice.toFixed(2)} (${order.orderType})`,
      createdAt: now,
    });

    // If order is part of an OCO group and filled, automatically cancel sibling OCO orders
    if (order.ocoGroupId && order.status === 'FILLED') {
      const siblings = paperTradingStore
        .listOrders(account.id)
        .filter(
          (o) =>
            o.ocoGroupId === order.ocoGroupId &&
            o.id !== order.id &&
            (o.status === 'ACCEPTED' || o.status === 'PENDING' || o.status === 'PARTIALLY_FILLED')
        );
      for (const sib of siblings) {
        sib.status = 'CANCELLED';
        sib.executionNotes = `Cancelled automatically via OCO linkage after ${order.id} filled.`;
        sib.updatedAt = now;
        paperTradingStore.upsertOrder(sib);
      }
    }

    // Record equity snapshot point for drawdown/curve analytics
    const updatedMetrics = computeAccountMetrics({
      account,
      lots: fifo.updatedLots,
      fills: [fill, ...acctFillsBefore],
      securitiesByTicker: secMap,
      quotesByTicker: quoteMap,
    });
    paperTradingStore.insertEquitySnapshot(
      account.id,
      now,
      updatedMetrics.metrics.netLiquidationValue,
      newCash
    );

    return fill;
  }

  async cancelOrder(
    ownerUid: string,
    accountId: string,
    orderId: string
  ): Promise<{ ok: boolean; error?: string }> {
    const account = paperTradingStore.getAccountForOwner(ownerUid, accountId);
    if (!account) {
      return { ok: false, error: 'Account not found or unauthorized.' };
    }
    const order = paperTradingStore.getOrder(orderId);
    if (!order || order.accountId !== account.id) {
      return { ok: false, error: 'Order not found for active account.' };
    }
    if (order.status === 'FILLED' || order.status === 'CANCELLED' || order.status === 'REJECTED') {
      return { ok: false, error: `Cannot cancel order in ${order.status} status.` };
    }
    order.status = 'CANCELLED';
    order.updatedAt = new Date().toISOString();
    order.executionNotes = 'Cancelled by user';
    paperTradingStore.upsertOrder(order);
    paperMarketDataEngine.broadcastAccountSync(account.id, ownerUid);
    return { ok: true };
  }

  async closePosition(
    ownerUid: string,
    params: {
      accountId: string;
      ticker: string;
      side: 'LONG' | 'SHORT';
      quantity?: number;
      executionMode?: ExecutionMode;
      replayBar?: OhlcvBar | null;
    }
  ) {
    const account = paperTradingStore.getAccountForOwner(ownerUid, params.accountId);
    if (!account) {
      return { accepted: false, error: 'Trading account not found or unauthorized.' };
    }
    const lots = paperTradingStore.listLots(account.id);
    const totalHeld = lots
      .filter((l) => l.ticker === params.ticker.toUpperCase() && l.side === params.side)
      .reduce((s, l) => s + l.quantityOpen, 0);

    if (totalHeld <= 1e-7) {
      return { accepted: false, error: `No open ${params.side} position in ${params.ticker}.` };
    }
    const qty = params.quantity ? Math.min(totalHeld, params.quantity) : totalHeld;
    return this.submitOrder(ownerUid, {
      accountId: account.id,
      ticker: params.ticker.toUpperCase(),
      side: params.side === 'LONG' ? 'SELL' : 'COVER',
      orderType: 'MARKET',
      quantity: roundQty(qty),
      timeInForce: 'DAY',
      executionMode: params.executionMode ?? 'LIVE_FEED',
      replayBar: params.replayBar,
    });
  }

  /**
   * Steps working orders for a ticker in Historical Replay Mode against a stepped bar.
   */
  async stepReplayBar(
    ownerUid: string,
    accountId: string,
    ticker: string,
    bar: OhlcvBar
  ): Promise<{ executedFills: PaperFill[] }> {
    await usSecurityMaster.ensureInitialized();
    const clean = ticker.trim().toUpperCase();
    const account = paperTradingStore.getAccountForOwner(ownerUid, accountId);
    if (!account) {
      throw new Error('Account not found or unauthorized.');
    }
    const session = getUsMarketSessionInfo();
    const secMap = await usSecurityMaster.getByTickerMap();
    const quoteMap = paperMarketDataEngine.getCachedQuoteMap();

    const working = paperTradingStore
      .listOrders(account.id)
      .filter(
        (o) =>
          o.ticker === clean &&
          (o.status === 'ACCEPTED' || o.status === 'PENDING' || o.status === 'PARTIALLY_FILLED')
      );

    const executedFills: PaperFill[] = [];
    if (working.length === 0) return { executedFills };

    paperTradingStore.runTransaction(() => {
      for (const ord of working) {
        // Reload current status inside transaction in case an OCO sibling just cancelled it
        const latest = paperTradingStore.getOrder(ord.id);
        if (!latest || latest.status === 'CANCELLED' || latest.status === 'FILLED') continue;

        const outcome = evaluateOrderFill({
          order: latest,
          account,
          quote: null,
          replayBar: bar,
          executionMode: 'HISTORICAL_REPLAY',
          session,
        });

        if (outcome.action === 'UPDATE_ANCHOR') {
          if (outcome.nextTrailAnchor) latest.trailAnchorPrice = outcome.nextTrailAnchor;
          if (outcome.triggeredToLimit) {
            latest.orderType = 'LIMIT';
            latest.executionNotes = `Stop triggered in replay bar -> converted to Limit $${latest.limitPrice?.toFixed(2)}`;
          }
          latest.updatedAt = new Date().toISOString();
          paperTradingStore.upsertOrder(latest);
        } else if (outcome.action === 'FILL' || outcome.action === 'PARTIAL_FILL') {
          const fill = this.applyExecutionTx({
            order: latest,
            account,
            fillData: outcome.fill!,
            executionMode: 'HISTORICAL_REPLAY',
            feedSource: 'Historical Bar Replay',
            secMap,
            quoteMap,
          });
          executedFills.push(fill);
        }
      }
    });

    if (executedFills.length > 0) {
      paperMarketDataEngine.broadcastAccountSync(account.id, ownerUid);
    }
    return { executedFills };
  }

  /**
   * Evaluates pending working orders & active price alerts whenever fresh quotes stream in.
   */
  processMarketQuotes(quotes: PaperQuoteSnapshot[]) {
    if (quotes.length === 0) return;
    const bySym = new Map<string, PaperQuoteSnapshot>();
    for (const q of quotes) bySym.set(q.ticker, q);

    const session = getUsMarketSessionInfo();
    const quoteMap = paperMarketDataEngine.getCachedQuoteMap();

    // 1. Evaluate active price alerts
    const activeAlerts = paperTradingStore.listAlerts();
    const touchedAccounts = new Set<string>();
    const now = new Date().toISOString();

    for (const alert of activeAlerts) {
      const q = bySym.get(alert.ticker);
      if (!q || q.price === null) continue;
      let fired = false;
      if (alert.condition === 'ABOVE' && q.price >= alert.threshold) fired = true;
      else if (alert.condition === 'BELOW' && q.price <= alert.threshold) fired = true;
      else if (alert.condition === 'PCT_CHANGE_UP' && (q.changePercent ?? 0) >= alert.threshold) fired = true;
      else if (alert.condition === 'PCT_CHANGE_DOWN' && (q.changePercent ?? 0) <= -Math.abs(alert.threshold)) fired = true;
      else if (alert.condition === 'DAY_HIGH' && q.high !== null && q.price >= q.high) fired = true;
      else if (alert.condition === 'DAY_LOW' && q.low !== null && q.price <= q.low) fired = true;

      if (fired) {
        alert.active = false;
        alert.triggeredAt = now;
        alert.triggeredPrice = q.price;
        alert.message = `${alert.ticker} hit ${alert.condition} (${alert.threshold}) @ $${q.price.toFixed(2)}`;
        paperTradingStore.upsertAlert(alert);
        touchedAccounts.add(alert.accountId);
      }
    }

    // 2. Evaluate resting working orders synchronously when secMap is ready
    const workingOrders = paperTradingStore.listWorkingOrdersAllAccounts();
    if (workingOrders.length > 0) {
      void usSecurityMaster.getByTickerMap().then((secMap) => {
        for (const ord of workingOrders) {
          const q = bySym.get(ord.ticker);
          if (!q || q.price === null || q.freshness === 'STALE' || q.freshness === 'DATA UNAVAILABLE') {
            continue;
          }
          const latest = paperTradingStore.getOrder(ord.id);
          if (!latest || latest.status === 'FILLED' || latest.status === 'CANCELLED') continue;
          const account = paperTradingStore.getAccount(latest.accountId);
          if (!account) continue;

          const outcome = evaluateOrderFill({
            order: latest,
            account,
            quote: q,
            executionMode: 'LIVE_FEED',
            session,
          });

          if (outcome.action === 'UPDATE_ANCHOR') {
            if (outcome.nextTrailAnchor) latest.trailAnchorPrice = outcome.nextTrailAnchor;
            if (outcome.triggeredToLimit) {
              latest.orderType = 'LIMIT';
              latest.executionNotes = `Stop triggered -> resting Limit $${latest.limitPrice?.toFixed(2)}`;
            }
            latest.updatedAt = new Date().toISOString();
            paperTradingStore.upsertOrder(latest);
            touchedAccounts.add(account.id);
          } else if (outcome.action === 'FILL' || outcome.action === 'PARTIAL_FILL') {
            paperTradingStore.runTransaction(() => {
              this.applyExecutionTx({
                order: latest,
                account,
                fillData: outcome.fill!,
                executionMode: 'LIVE_FEED',
                feedSource: q.dataSource,
                secMap,
                quoteMap,
              });
            });
            touchedAccounts.add(account.id);
          }
        }
        for (const aid of touchedAccounts) {
          paperMarketDataEngine.broadcastAccountSync(aid, paperTradingStore.getAccountOwnerUid(aid));
        }
      });
    } else {
      for (const aid of touchedAccounts) {
        paperMarketDataEngine.broadcastAccountSync(aid, paperTradingStore.getAccountOwnerUid(aid));
      }
    }
  }

  /**
   * Syncs real historical stock splits & cash dividends from free Yahoo Finance events
   * for currently held tickers without double counting.
   */
  async syncCorporateActionsForAccount(
    ownerUid: string,
    accountId: string
  ): Promise<{
    applied: CorporateActionEvent[];
  }> {
    const account = paperTradingStore.getAccountForOwner(ownerUid, accountId);
    if (!account) return { applied: [] };
    const lots = paperTradingStore.listLots(account.id);
    if (lots.length === 0) return { applied: [] };

    const earliestByTicker = new Map<string, string>();
    for (const l of lots) {
      const prev = earliestByTicker.get(l.ticker);
      if (!prev || l.openedAt < prev) earliestByTicker.set(l.ticker, l.openedAt);
    }

    const applied: CorporateActionEvent[] = [];

    for (const [ticker, earliestIso] of earliestByTicker.entries()) {
      const chart = await fetchYahooChart(ticker, '1y', '1d', true);
      if (!chart?.events) continue;
      const earliestDate = earliestIso.slice(0, 10);

      // Process splits
      for (const sp of Object.values(chart.events.splits ?? {})) {
        if (!sp.date || !sp.numerator || !sp.denominator) continue;
        const exDate = new Date(sp.date * 1000).toISOString().slice(0, 10);
        if (exDate < earliestDate) continue;
        const ratio = Number((sp.numerator / sp.denominator).toFixed(6));
        if (paperTradingStore.hasCorporateAction(account.id, ticker, 'SPLIT', exDate)) continue;

        paperTradingStore.runTransaction(() => {
          const curLots = paperTradingStore.listLots(account.id);
          const adj = applyCorporateActionToLots({
            lots: curLots,
            accountId: account.id,
            ticker,
            actionType: ratio >= 1 ? 'SPLIT' : 'REVERSE_SPLIT',
            ratioOrAmount: ratio,
          });
          paperTradingStore.replaceAccountLots(account.id, adj.updatedLots);
          const ev: CorporateActionEvent = {
            id: `ca-${crypto.randomUUID().slice(0, 8)}`,
            accountId: account.id,
            ticker,
            actionType: ratio >= 1 ? 'SPLIT' : 'REVERSE_SPLIT',
            exDate,
            payDate: exDate,
            ratioOrAmount: ratio,
            cashCredit: 0,
            sharesDelta: adj.sharesDelta,
            description: `${sp.numerator}:${sp.denominator} stock split applied (${adj.sharesDelta >= 0 ? '+' : ''}${adj.sharesDelta} shares)`,
            appliedAt: new Date().toISOString(),
          };
          paperTradingStore.insertCorporateAction(ev);
          paperTradingStore.insertLedger({
            id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
            accountId: account.id,
            type: 'SPLIT_ADJUSTMENT',
            ticker,
            amountCash: 0,
            balanceAfter: account.cashBalance,
            description: ev.description,
            createdAt: ev.appliedAt,
          });
          applied.push(ev);
        });
      }

      // Process dividends
      for (const div of Object.values(chart.events.dividends ?? {})) {
        if (!div.date || !div.amount) continue;
        const exDate = new Date(div.date * 1000).toISOString().slice(0, 10);
        if (exDate < earliestDate) continue;
        if (paperTradingStore.hasCorporateAction(account.id, ticker, 'CASH_DIVIDEND', exDate)) continue;

        paperTradingStore.runTransaction(() => {
          const freshAcct = paperTradingStore.getAccount(account.id);
          if (!freshAcct) return;
          const curLots = paperTradingStore.listLots(account.id);
          const adj = applyCorporateActionToLots({
            lots: curLots,
            accountId: account.id,
            ticker,
            actionType: 'CASH_DIVIDEND',
            ratioOrAmount: div.amount!,
          });
          if (Math.abs(adj.cashCredit) > 0) {
            const newCash = roundUsd(freshAcct.cashBalance + adj.cashCredit);
            paperTradingStore.updateAccountBalances(account.id, newCash, freshAcct.shortProceeds);
            const ev: CorporateActionEvent = {
              id: `ca-${crypto.randomUUID().slice(0, 8)}`,
              accountId: account.id,
              ticker,
              actionType: 'CASH_DIVIDEND',
              exDate,
              payDate: exDate,
              ratioOrAmount: div.amount!,
              cashCredit: adj.cashCredit,
              sharesDelta: 0,
              description: `$${div.amount!.toFixed(4)}/sh dividend (${adj.cashCredit >= 0 ? '+' : ''}$${adj.cashCredit.toFixed(2)} cash)`,
              appliedAt: new Date().toISOString(),
            };
            paperTradingStore.insertCorporateAction(ev);
            paperTradingStore.insertLedger({
              id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
              accountId: account.id,
              type: 'DIVIDEND',
              ticker,
              amountCash: adj.cashCredit,
              balanceAfter: newCash,
              description: ev.description,
              createdAt: ev.appliedAt,
            });
            applied.push(ev);
          }
        });
      }
    }

    if (applied.length > 0) {
      paperMarketDataEngine.broadcastAccountSync(account.id, ownerUid);
    }
    return { applied };
  }

  resetAccount(params: {
    ownerUid: string;
    accountId: string;
    initialCapital?: number;
  }): PaperAccount | null {
    const account = paperTradingStore.getAccountForOwner(params.ownerUid, params.accountId);
    if (!account) return null;
    const nextCap =
      params.initialCapital && [10_000, 25_000, 50_000, 100_000, 250_000].includes(params.initialCapital)
        ? params.initialCapital
        : account.initialCapital;
    const now = new Date().toISOString();

    paperTradingStore.runTransaction(() => {
      // Cancel open working orders
      const orders = paperTradingStore.listOrders(account.id);
      for (const ord of orders) {
        if (ord.status === 'PENDING' || ord.status === 'ACCEPTED' || ord.status === 'PARTIALLY_FILLED') {
          ord.status = 'CANCELLED';
          ord.executionNotes = 'Cancelled during account reset';
          ord.updatedAt = now;
          paperTradingStore.upsertOrder(ord);
        }
      }
      paperTradingStore.replaceAccountLots(account.id, []);
      paperTradingStore.clearEquityHistory(account.id);
      paperTradingStore.updateAccountBalances(account.id, nextCap, 0, account.resetCount + 1, nextCap);
      paperTradingStore.insertLedger({
        id: `ldg-${crypto.randomUUID().slice(0, 8)}`,
        accountId: account.id,
        type: 'ACCOUNT_RESET',
        ticker: null,
        amountCash: nextCap,
        balanceAfter: nextCap,
        description: `Account reset #${account.resetCount + 1}: open positions cleared and balance restored to $${nextCap.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
        createdAt: now,
      });
      paperTradingStore.insertEquitySnapshot(account.id, now, nextCap, nextCap);
    });

    paperMarketDataEngine.broadcastAccountSync(account.id, params.ownerUid);
    return paperTradingStore.getAccountForOwner(params.ownerUid, account.id);
  }

  upsertJournal(ownerUid: string, accountId: string, body: Partial<JournalEntry>): JournalEntry | null {
    const account = paperTradingStore.getAccountForOwner(ownerUid, accountId);
    if (!account) return null;
    const now = new Date().toISOString();
    const existing = body.id
      ? paperTradingStore.listJournal(account.id).find((j) => j.id === body.id)
      : undefined;
    const entry: JournalEntry = {
      id: existing?.id ?? `jrn-${crypto.randomUUID().slice(0, 8)}`,
      accountId: account.id,
      fillId: body.fillId ?? existing?.fillId ?? null,
      ticker: (body.ticker ?? existing?.ticker ?? 'SPY').toUpperCase(),
      side: body.side ?? existing?.side ?? null,
      strategy: body.strategy ?? existing?.strategy ?? 'Discretionary Setup',
      rationale: body.rationale ?? existing?.rationale ?? '',
      entryStrategy: body.entryStrategy ?? existing?.entryStrategy ?? '',
      exitStrategy: body.exitStrategy ?? existing?.exitStrategy ?? '',
      intendedRiskUsd:
        body.intendedRiskUsd !== undefined ? body.intendedRiskUsd : existing?.intendedRiskUsd ?? null,
      actualOutcomeUsd:
        body.actualOutcomeUsd !== undefined ? body.actualOutcomeUsd : existing?.actualOutcomeUsd ?? null,
      lessonsLearned: body.lessonsLearned ?? existing?.lessonsLearned ?? '',
      notes: body.notes ?? existing?.notes ?? '',
      orderType: body.orderType ?? existing?.orderType ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    return paperTradingStore.upsertJournalEntry(entry);
  }

  createAlert(params: {
    ownerUid: string;
    accountId: string;
    ticker: string;
    condition: AlertCondition;
    threshold: number;
  }): PriceAlert | null {
    const account = paperTradingStore.getAccountForOwner(params.ownerUid, params.accountId);
    if (!account) return null;
    const alert: PriceAlert = {
      id: `alt-${crypto.randomUUID().slice(0, 8)}`,
      accountId: account.id,
      ticker: params.ticker.trim().toUpperCase(),
      condition: params.condition,
      threshold: params.threshold,
      active: true,
      triggeredAt: null,
      triggeredPrice: null,
      message: null,
      createdAt: new Date().toISOString(),
    };
    paperTradingStore.upsertAlert(alert);
    return alert;
  }
}

export const paperTradingService = new PaperTradingService();
