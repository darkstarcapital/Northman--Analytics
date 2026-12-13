import type {
  CorporateActionEvent,
  ExecutionMode,
  LedgerEntry,
  MarketSessionInfo,
  OhlcvBar,
  OrderSide,
  PaperAccount,
  PaperAccountMetrics,
  PaperFill,
  PaperOrder,
  PaperOrderRequest,
  PaperPortfolioAnalytics,
  PaperPosition,
  PaperQuoteSnapshot,
  PaperTaxLot,
  USSecurityRecord,
} from '../types/paper.ts';

export function roundQty(q: number): number {
  return Math.round(q * 1_000_000) / 1_000_000;
}

export function roundUsd(v: number): number {
  return Math.round(v * 100) / 100;
}

export function roundPrice(p: number): number {
  return p >= 1 ? Math.round(p * 10000) / 10000 : Math.round(p * 1000000) / 1000000;
}

/**
 * Computes conservative simulated slippage in basis points based on:
 * - base account slippage bps
 * - order size relative to available top-of-book quote size (or bar volume)
 * - bid/ask spread width
 * - recent relative volatility (%)
 */
export function computeSlippageBps(params: {
  baseBps: number;
  orderQty: number;
  availableSize: number | null;
  spreadBps: number | null;
  volatilityPct?: number | null;
}): number {
  const base = Math.max(0, params.baseBps);
  const avail = params.availableSize && params.availableSize > 0 ? params.availableSize : 500;
  const sizeRatio = Math.min(8, params.orderQty / avail);
  const sizeImpact = sizeRatio > 0.25 ? (sizeRatio - 0.25) * 4.5 : 0;
  const spreadComponent = params.spreadBps && params.spreadBps > 0 ? Math.min(25, params.spreadBps * 0.25) : 1.0;
  const volComponent = params.volatilityPct && params.volatilityPct > 0 ? Math.min(20, params.volatilityPct * 0.8) : 0;
  return Number(Math.min(75, base + sizeImpact + spreadComponent + volComponent).toFixed(2));
}

export interface OrderValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateOrderRequest(params: {
  req: PaperOrderRequest;
  account: PaperAccount;
  security: USSecurityRecord | null;
  quote: PaperQuoteSnapshot | null;
  session: MarketSessionInfo;
  positions: PaperPosition[];
  metrics: PaperAccountMetrics;
}): OrderValidationResult {
  const { req, account, security, quote, session, positions, metrics } = params;

  if (!security) {
    return { valid: false, reason: `Ticker '${req.ticker}' was not found in the US Security Master.` };
  }
  if (!security.tradable || security.listingStatus === 'Delisted') {
    return { valid: false, reason: `${security.ticker} is marked ${security.listingStatus} and is not tradable.` };
  }
  if (!Number.isFinite(req.quantity) || req.quantity <= 0) {
    return { valid: false, reason: 'Order quantity must be a positive number.' };
  }

  const isFractional = Math.abs(req.quantity - Math.round(req.quantity)) > 1e-7;
  if (isFractional) {
    if (!account.fractionalEnabled) {
      return { valid: false, reason: 'Fractional share trading is disabled in Account & Settings.' };
    }
    if (!security.fractionalEligible) {
      return { valid: false, reason: `${security.ticker} is not eligible for fractional shares.` };
    }
    if (req.orderType !== 'MARKET' && req.orderType !== 'LIMIT') {
      return { valid: false, reason: 'Fractional quantities are supported on Market and Limit orders only.' };
    }
    if (req.side === 'SHORT' || req.side === 'COVER') {
      return { valid: false, reason: 'Fractional quantities are not permitted on short-sale orders.' };
    }
  }

  if (req.side === 'SHORT') {
    if (!account.shortSellingEnabled || account.accountType !== 'MARGIN') {
      return {
        valid: false,
        reason: 'Simulated short selling requires a Margin account with Short Selling enabled in Account & Settings.',
      };
    }
    if (!security.shortEligible) {
      return { valid: false, reason: `${security.ticker} is marked unavailable for simulated short locate.` };
    }
  }

  const existingLong = positions.find((p) => p.ticker === security.ticker && p.side === 'LONG');
  const existingShort = positions.find((p) => p.ticker === security.ticker && p.side === 'SHORT');

  if (req.side === 'SELL') {
    if (!existingLong || existingLong.quantity + 1e-7 < req.quantity) {
      return {
        valid: false,
        reason: `Insufficient long shares of ${security.ticker} to sell (held: ${existingLong?.quantity ?? 0}). Use SHORT to open a short sale.`,
      };
    }
  }
  if (req.side === 'COVER') {
    if (!existingShort || existingShort.quantity + 1e-7 < req.quantity) {
      return {
        valid: false,
        reason: `Cover quantity (${req.quantity}) exceeds open short position (${existingShort?.quantity ?? 0}).`,
      };
    }
  }

  // Order parameter validations
  if ((req.orderType === 'LIMIT' || req.orderType === 'STOP_LIMIT') && (!req.limitPrice || req.limitPrice <= 0)) {
    return { valid: false, reason: 'A positive limit price is required.' };
  }
  if ((req.orderType === 'STOP' || req.orderType === 'STOP_LIMIT') && (!req.stopPrice || req.stopPrice <= 0)) {
    return { valid: false, reason: 'A positive stop trigger price is required.' };
  }
  if (req.orderType === 'TRAILING_STOP') {
    const hasAmt = Boolean(req.trailAmount && req.trailAmount > 0);
    const hasPct = Boolean(req.trailPercent && req.trailPercent > 0 && req.trailPercent < 100);
    if (!hasAmt && !hasPct) {
      return { valid: false, reason: 'Trailing Stop requires a positive trail dollar amount or percentage (<100%).' };
    }
  }
  if (req.orderType === 'BRACKET') {
    if (!req.stopLossPrice || req.stopLossPrice <= 0 || !req.takeProfitPrice || req.takeProfitPrice <= 0) {
      return { valid: false, reason: 'Bracket orders require both Stop-Loss and Take-Profit prices.' };
    }
  }
  if (req.orderType === 'OCO') {
    if (!req.ocoLimitPrice || req.ocoLimitPrice <= 0 || !req.ocoStopPrice || req.ocoStopPrice <= 0) {
      return { valid: false, reason: 'OCO orders require both a Limit Take-Profit price and a Stop price.' };
    }
  }

  const mode: ExecutionMode = req.executionMode ?? 'LIVE_FEED';

  if (mode === 'LIVE_FEED') {
    if (req.orderType === 'MARKET') {
      if (!quote || quote.price === null || quote.freshness === 'DATA UNAVAILABLE') {
        return {
          valid: false,
          reason: `Executable market quote unavailable for ${security.ticker}. Refusing to fill against missing data.`,
        };
      }
      if (quote.freshness === 'STALE') {
        return {
          valid: false,
          reason: `Market quote for ${security.ticker} is STALE. Market orders are blocked to protect against stale fills.`,
        };
      }
      if (session.phase === 'PRE_MARKET' || session.phase === 'AFTER_HOURS' || session.phase === 'CLOSED') {
        return {
          valid: false,
          reason: `${session.label}: Market orders do not execute outside regular US hours (09:30–16:00 ET). Place a Limit/Stop order or switch to Historical Replay.`,
        };
      }
    } else if (req.extendedHours && !account.extendedHoursEnabled) {
      return { valid: false, reason: 'Extended-hours trading is disabled in Account & Settings.' };
    } else if (req.extendedHours && req.orderType !== 'LIMIT') {
      return { valid: false, reason: 'Only Limit orders are permitted during extended-hours sessions.' };
    }
  } else {
    // Historical replay mode requires a valid replay bar
    if (!req.replayBar || !Number.isFinite(req.replayBar.close) || req.replayBar.close <= 0) {
      return { valid: false, reason: 'Historical Replay execution requires an active historical price bar.' };
    }
  }

  // Buying power check on BUY or SHORT
  const refPrice =
    mode === 'HISTORICAL_REPLAY'
      ? req.replayBar!.close
      : req.limitPrice ?? req.stopPrice ?? quote?.ask ?? quote?.price ?? security.price ?? 0;

  if (req.side === 'BUY' && refPrice > 0) {
    const estCost = req.quantity * refPrice;
    if (estCost > metrics.buyingPower + 0.01) {
      return {
        valid: false,
        reason: `Insufficient virtual buying power ($${metrics.buyingPower.toFixed(2)} available, ~$${estCost.toFixed(2)} required).`,
      };
    }
  }
  if (req.side === 'SHORT' && refPrice > 0) {
    const marginNeeded = req.quantity * refPrice * account.initialMarginRatio;
    if (marginNeeded > metrics.buyingPower + 0.01) {
      return {
        valid: false,
        reason: `Insufficient initial margin for simulated short ($${metrics.buyingPower.toFixed(2)} available, ~$${marginNeeded.toFixed(2)} initial margin required).`,
      };
    }
  }

  return { valid: true };
}

export interface SimulatedFillResult {
  filledQty: number;
  fillPrice: number;
  referenceBid: number | null;
  referenceAsk: number | null;
  slippageBps: number;
  spreadCost: number;
  notes: string;
}

/**
 * Evaluates whether a working or newly submitted order can fill against a live/delayed quote
 * OR a historical replay bar, using conservative bid/ask, spread, slippage, and partial-fill rules.
 */
export function evaluateOrderFill(params: {
  order: PaperOrder;
  account: PaperAccount;
  quote: PaperQuoteSnapshot | null;
  replayBar?: OhlcvBar | null;
  executionMode: ExecutionMode;
  session: MarketSessionInfo;
}): {
  action: 'FILL' | 'PARTIAL_FILL' | 'WAIT' | 'UPDATE_ANCHOR' | 'EXPIRE';
  fill?: SimulatedFillResult;
  nextTrailAnchor?: number;
  triggeredToLimit?: boolean;
} {
  const { order, account, quote, replayBar, executionMode, session } = params;
  const remaining = roundQty(order.quantity - order.filledQuantity);
  if (remaining <= 0) return { action: 'WAIT' };

  let refBid: number | null = null;
  let refAsk: number | null = null;
  let bidSize: number | null = null;
  let askSize: number | null = null;
  let lastPrice: number | null = null;
  let spreadBps: number | null = null;
  let highBar: number | null = null;
  let lowBar: number | null = null;

  if (executionMode === 'HISTORICAL_REPLAY' && replayBar) {
    lastPrice = replayBar.close;
    highBar = replayBar.high;
    lowBar = replayBar.low;
    const estHalfSpread = Math.max(0.01, replayBar.close * 0.00025);
    refBid = roundPrice(replayBar.close - estHalfSpread);
    refAsk = roundPrice(replayBar.close + estHalfSpread);
    spreadBps = Number((((refAsk - refBid) / replayBar.close) * 10000).toFixed(2));
    // Simulate conservative liquidity capacity per bar
    const barLiquidityChunk = Math.max(25, Math.floor((replayBar.volume || 5000) * 0.02));
    bidSize = barLiquidityChunk;
    askSize = barLiquidityChunk;
  } else {
    if (!quote || quote.price === null || quote.freshness === 'STALE' || quote.freshness === 'DATA UNAVAILABLE') {
      return { action: 'WAIT' };
    }
    if (!session.isOpenRegular && !(order.extendedHours && session.isExtendedHours && order.orderType === 'LIMIT')) {
      return { action: 'WAIT' };
    }
    lastPrice = quote.price;
    const estHalfSpread = Math.max(0.01, quote.price * 0.0003);
    refBid = quote.bid ?? roundPrice(quote.price - estHalfSpread);
    refAsk = quote.ask ?? roundPrice(quote.price + estHalfSpread);
    bidSize = quote.bidSize ?? 300;
    askSize = quote.askSize ?? 300;
    spreadBps = quote.spreadBps ?? Number((((refAsk - refBid) / quote.price) * 10000).toFixed(2));
  }

  const isBuySide = order.side === 'BUY' || order.side === 'COVER';
  const availableTopSize = isBuySide ? askSize : bidSize;
  const maxExecutableThisEvent =
    availableTopSize && availableTopSize > 0
      ? Math.min(remaining, Math.max(1, availableTopSize))
      : remaining;

  const execQty = roundQty(
    remaining < 1 ? remaining : Math.min(remaining, maxExecutableThisEvent)
  );
  const isPartial = execQty + 1e-7 < remaining;

  const buildFill = (baseRef: number, reasonNote: string): SimulatedFillResult => {
    const slipBps = computeSlippageBps({
      baseBps: account.slippageBpsBase,
      orderQty: execQty,
      availableSize: availableTopSize,
      spreadBps,
    });
    const slipFactor = isBuySide ? 1 + slipBps / 10000 : Math.max(0.0001, 1 - slipBps / 10000);
    const fillPrice = roundPrice(baseRef * slipFactor);
    const spreadCost =
      refBid !== null && refAsk !== null ? roundUsd(((refAsk - refBid) / 2) * execQty) : 0;

    return {
      filledQty: execQty,
      fillPrice,
      referenceBid: refBid,
      referenceAsk: refAsk,
      slippageBps: slipBps,
      spreadCost,
      notes: reasonNote,
    };
  };

  if (order.orderType === 'MARKET' || order.orderType === 'BRACKET') {
    const baseRef = isBuySide ? refAsk! : refBid!;
    return {
      action: isPartial ? 'PARTIAL_FILL' : 'FILL',
      fill: buildFill(
        baseRef,
        isPartial
          ? `Partial fill against ${executionMode === 'HISTORICAL_REPLAY' ? 'historical bar liquidity' : 'quoted top-of-book size'}`
          : `Executed at ${isBuySide ? 'ask' : 'bid'} with ${account.slippageBpsBase}+ bps slippage model`
      ),
    };
  }

  if (order.orderType === 'LIMIT') {
    const limit = order.limitPrice!;
    if (executionMode === 'HISTORICAL_REPLAY' && highBar !== null && lowBar !== null) {
      // Conservative historical limit fill: require price to strictly cross limit (low < limit for buy, high > limit for sell)
      const crossed = isBuySide ? lowBar < limit : highBar > limit;
      if (!crossed) return { action: 'WAIT' };
      const favorablePrice = isBuySide
        ? Math.min(limit, Math.max(lowBar, refAsk!))
        : Math.max(limit, Math.min(highBar, refBid!));
      return {
        action: isPartial ? 'PARTIAL_FILL' : 'FILL',
        fill: buildFill(favorablePrice, `Conservative limit cross fill in replay bar (limit $${limit.toFixed(2)})`),
      };
    }
    const qualified = isBuySide ? refAsk! <= limit : refBid! >= limit;
    if (!qualified) return { action: 'WAIT' };
    const execRef = isBuySide ? Math.min(limit, refAsk!) : Math.max(limit, refBid!);
    return {
      action: isPartial ? 'PARTIAL_FILL' : 'FILL',
      fill: buildFill(execRef, `Limit price crossed ${isBuySide ? 'ask' : 'bid'} (simulated queue approximation)`),
    };
  }

  if (order.orderType === 'STOP') {
    const stop = order.stopPrice!;
    const triggered =
      executionMode === 'HISTORICAL_REPLAY' && highBar !== null && lowBar !== null
        ? isBuySide
          ? highBar >= stop
          : lowBar <= stop
        : isBuySide
          ? lastPrice! >= stop
          : lastPrice! <= stop;
    if (!triggered) return { action: 'WAIT' };
    const execRef = isBuySide ? Math.max(stop, refAsk!) : Math.min(stop, refBid!);
    return {
      action: isPartial ? 'PARTIAL_FILL' : 'FILL',
      fill: buildFill(execRef, `Stop triggered at $${stop.toFixed(2)} -> converted to simulated market fill`),
    };
  }

  if (order.orderType === 'STOP_LIMIT') {
    const stop = order.stopPrice!;
    const limit = order.limitPrice!;
    const triggered =
      executionMode === 'HISTORICAL_REPLAY' && highBar !== null && lowBar !== null
        ? isBuySide
          ? highBar >= stop
          : lowBar <= stop
        : isBuySide
          ? lastPrice! >= stop
          : lastPrice! <= stop;
    if (!triggered) return { action: 'WAIT' };

    const limitOk =
      executionMode === 'HISTORICAL_REPLAY' && highBar !== null && lowBar !== null
        ? isBuySide
          ? lowBar <= limit
          : highBar >= limit
        : isBuySide
          ? refAsk! <= limit
          : refBid! >= limit;

    if (!limitOk) {
      // Stop triggered, but market gapped beyond limit; convert to resting LIMIT order
      return { action: 'UPDATE_ANCHOR', triggeredToLimit: true };
    }
    const execRef = isBuySide ? Math.min(limit, refAsk!) : Math.max(limit, refBid!);
    return {
      action: isPartial ? 'PARTIAL_FILL' : 'FILL',
      fill: buildFill(execRef, `Stop $${stop.toFixed(2)} triggered & filled within limit $${limit.toFixed(2)}`),
    };
  }

  if (order.orderType === 'TRAILING_STOP') {
    const currentRef = lastPrice!;
    const prevAnchor = order.trailAnchorPrice ?? currentRef;
    const updatedAnchor = isBuySide
      ? Math.min(prevAnchor, currentRef)
      : Math.max(prevAnchor, currentRef);

    const trailDist = order.trailPercent
      ? updatedAnchor * (order.trailPercent / 100)
      : order.trailAmount ?? 0;

    const triggerPrice = isBuySide ? updatedAnchor + trailDist : updatedAnchor - trailDist;
    const triggered = isBuySide ? currentRef >= triggerPrice : currentRef <= triggerPrice;

    if (!triggered) {
      if (Math.abs(updatedAnchor - prevAnchor) > 1e-6) {
        return { action: 'UPDATE_ANCHOR', nextTrailAnchor: roundPrice(updatedAnchor) };
      }
      return { action: 'WAIT' };
    }

    const baseRef = isBuySide ? refAsk! : refBid!;
    return {
      action: isPartial ? 'PARTIAL_FILL' : 'FILL',
      fill: buildFill(
        baseRef,
        `Trailing stop triggered (anchor $${updatedAnchor.toFixed(2)}, stop $${triggerPrice.toFixed(2)})`
      ),
    };
  }

  return { action: 'WAIT' };
}

/**
 * Applies a fill to FIFO tax lots and returns realised P&L and updated cash/shortProceeds deltas.
 */
export function applyFillFifoAccounting(params: {
  lots: PaperTaxLot[];
  accountId: string;
  ticker: string;
  side: OrderSide;
  qty: number;
  fillPrice: number;
  stopLossPrice?: number | null;
  takeProfitPrice?: number | null;
  timestamp: string;
  newLotId: string;
}): {
  updatedLots: PaperTaxLot[];
  realisedPnl: number | null;
  cashDelta: number;
  shortProceedsDelta: number;
} {
  const { lots, accountId, ticker, side, qty, fillPrice, stopLossPrice, takeProfitPrice, timestamp, newLotId } = params;
  const nextLots = lots.map((l) => ({ ...l }));

  if (side === 'BUY') {
    nextLots.push({
      id: newLotId,
      accountId,
      ticker,
      side: 'LONG',
      quantityOpen: roundQty(qty),
      entryPrice: fillPrice,
      stopLossPrice: stopLossPrice ?? null,
      takeProfitPrice: takeProfitPrice ?? null,
      openedAt: timestamp,
    });
    return {
      updatedLots: nextLots,
      realisedPnl: null,
      cashDelta: roundUsd(-(qty * fillPrice)),
      shortProceedsDelta: 0,
    };
  }

  if (side === 'SHORT') {
    nextLots.push({
      id: newLotId,
      accountId,
      ticker,
      side: 'SHORT',
      quantityOpen: roundQty(qty),
      entryPrice: fillPrice,
      stopLossPrice: stopLossPrice ?? null,
      takeProfitPrice: takeProfitPrice ?? null,
      openedAt: timestamp,
    });
    return {
      updatedLots: nextLots,
      realisedPnl: null,
      cashDelta: 0,
      shortProceedsDelta: roundUsd(qty * fillPrice),
    };
  }

  if (side === 'SELL') {
    let remainingToClose = roundQty(qty);
    let realised = 0;
    const longLots = nextLots
      .filter((l) => l.ticker === ticker && l.side === 'LONG' && l.quantityOpen > 0)
      .sort((a, b) => a.openedAt.localeCompare(b.openedAt));

    for (const lot of longLots) {
      if (remainingToClose <= 0) break;
      const take = Math.min(lot.quantityOpen, remainingToClose);
      realised += (fillPrice - lot.entryPrice) * take;
      lot.quantityOpen = roundQty(lot.quantityOpen - take);
      remainingToClose = roundQty(remainingToClose - take);
    }

    return {
      updatedLots: nextLots.filter((l) => l.quantityOpen > 1e-7),
      realisedPnl: roundUsd(realised),
      cashDelta: roundUsd(qty * fillPrice),
      shortProceedsDelta: 0,
    };
  }

  // BUY_TO_COVER
  let remainingToCover = roundQty(qty);
  let realised = 0;
  let originalShortProceedsReleased = 0;
  const shortLots = nextLots
    .filter((l) => l.ticker === ticker && l.side === 'SHORT' && l.quantityOpen > 0)
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));

  for (const lot of shortLots) {
    if (remainingToCover <= 0) break;
    const take = Math.min(lot.quantityOpen, remainingToCover);
    realised += (lot.entryPrice - fillPrice) * take;
    originalShortProceedsReleased += lot.entryPrice * take;
    lot.quantityOpen = roundQty(lot.quantityOpen - take);
    remainingToCover = roundQty(remainingToCover - take);
  }

  // Cash settles by realised profit/loss while reserved short proceeds unwind
  return {
    updatedLots: nextLots.filter((l) => l.quantityOpen > 1e-7),
    realisedPnl: roundUsd(realised),
    cashDelta: roundUsd(realised),
    shortProceedsDelta: roundUsd(-originalShortProceedsReleased),
  };
}

export function aggregatePositionsFromLots(
  lots: PaperTaxLot[],
  securitiesByTicker: Map<string, USSecurityRecord>,
  quotesByTicker: Map<string, PaperQuoteSnapshot>,
  netLiquidationValue: number
): PaperPosition[] {
  const grouped = new Map<string, { ticker: string; side: 'LONG' | 'SHORT'; qty: number; costSum: number; sl: number | null; tp: number | null }>();

  for (const lot of lots) {
    if (lot.quantityOpen <= 1e-7) continue;
    const key = `${lot.ticker}:${lot.side}`;
    const existing = grouped.get(key) ?? {
      ticker: lot.ticker,
      side: lot.side,
      qty: 0,
      costSum: 0,
      sl: lot.stopLossPrice,
      tp: lot.takeProfitPrice,
    };
    existing.qty = roundQty(existing.qty + lot.quantityOpen);
    existing.costSum += lot.quantityOpen * lot.entryPrice;
    if (lot.stopLossPrice) existing.sl = lot.stopLossPrice;
    if (lot.takeProfitPrice) existing.tp = lot.takeProfitPrice;
    grouped.set(key, existing);
  }

  const out: PaperPosition[] = [];
  for (const g of grouped.values()) {
    const sec = securitiesByTicker.get(g.ticker);
    const quote = quotesByTicker.get(g.ticker);
    const avgEntry = roundPrice(g.costSum / g.qty);
    const curPrice = quote?.price ?? sec?.price ?? avgEntry;
    const marketValue = roundUsd(g.qty * curPrice);
    const costBasis = roundUsd(g.costSum);
    const unrealised =
      g.side === 'LONG'
        ? roundUsd((curPrice - avgEntry) * g.qty)
        : roundUsd((avgEntry - curPrice) * g.qty);
    const retPct = costBasis > 0 ? Number(((unrealised / costBasis) * 100).toFixed(2)) : 0;
    const weightPct = netLiquidationValue > 0 ? Number(((marketValue / netLiquidationValue) * 100).toFixed(2)) : 0;

    out.push({
      ticker: g.ticker,
      companyName: sec?.companyName ?? g.ticker,
      exchange: sec?.exchange ?? 'NASDAQ',
      sector: sec?.sector ?? 'US Listed Equities',
      side: g.side,
      quantity: g.qty,
      avgEntryPrice: avgEntry,
      currentPrice: quote?.price ?? sec?.price ?? null,
      marketValue,
      costBasis,
      unrealisedPnl: unrealised,
      returnPercent: retPct,
      stopLossPrice: g.sl,
      takeProfitPrice: g.tp,
      weightPercent: weightPct,
    });
  }

  return out.sort((a, b) => b.marketValue - a.marketValue);
}

export function computeAccountMetrics(params: {
  account: PaperAccount;
  lots: PaperTaxLot[];
  fills: PaperFill[];
  securitiesByTicker: Map<string, USSecurityRecord>;
  quotesByTicker: Map<string, PaperQuoteSnapshot>;
}): { metrics: PaperAccountMetrics; positions: PaperPosition[] } {
  const { account, lots, fills, securitiesByTicker, quotesByTicker } = params;

  // Initial pass with cash + cost basis to approximate NLV for weights
  const rawPositions = aggregatePositionsFromLots(lots, securitiesByTicker, quotesByTicker, account.initialCapital);
  let longMv = 0;
  let shortMv = 0;
  let unrealisedPnl = 0;
  let dailyPnl = 0;

  for (const p of rawPositions) {
    unrealisedPnl += p.unrealisedPnl;
    const quote = quotesByTicker.get(p.ticker);
    const prevClose = quote?.prevClose ?? securitiesByTicker.get(p.ticker)?.prevClose;
    if (prevClose && p.currentPrice) {
      dailyPnl += p.side === 'LONG' ? (p.currentPrice - prevClose) * p.quantity : (prevClose - p.currentPrice) * p.quantity;
    }
    if (p.side === 'LONG') longMv += p.marketValue;
    else shortMv += p.marketValue;
  }

  // Equity = Cash + ShortProceeds + Long Market Value - Short Market Value
  // (Equivalently: Cash + Realised already in Cash + Unrealised on open positions)
  const netLiquidation = roundUsd(account.cashBalance + account.shortProceeds + longMv - shortMv);
  const realisedPnl = roundUsd(
    fills.reduce((sum, f) => sum + (typeof f.realisedPnl === 'number' ? f.realisedPnl : 0), 0)
  );
  const totalPnl = roundUsd(netLiquidation - account.initialCapital);
  const totalReturnPercent =
    account.initialCapital > 0
      ? Number(((totalPnl / account.initialCapital) * 100).toFixed(2))
      : 0;

  const positions = aggregatePositionsFromLots(lots, securitiesByTicker, quotesByTicker, Math.max(1, netLiquidation));

  const marginRequired =
    account.accountType === 'MARGIN'
      ? roundUsd(longMv * account.initialMarginRatio + shortMv * account.initialMarginRatio)
      : roundUsd(longMv);

  const maintenanceRequired =
    account.accountType === 'MARGIN'
      ? roundUsd(longMv * account.maintenanceMarginRatio + shortMv * Math.max(0.3, account.maintenanceMarginRatio))
      : 0;

  const buyingPower =
    account.accountType === 'MARGIN'
      ? roundUsd(Math.max(0, (netLiquidation - marginRequired) / Math.max(0.1, account.initialMarginRatio)))
      : roundUsd(Math.max(0, account.cashBalance));

  const marginUtilPct =
    account.accountType === 'MARGIN' && netLiquidation > 0
      ? Number(Math.min(200, (maintenanceRequired / netLiquidation) * 100).toFixed(2))
      : 0;

  const metrics: PaperAccountMetrics = {
    netLiquidationValue: netLiquidation,
    virtualCash: roundUsd(account.cashBalance),
    buyingPower,
    longMarketValue: roundUsd(longMv),
    shortMarketValue: roundUsd(shortMv),
    totalMarketValue: roundUsd(longMv + shortMv),
    dailyPnl: roundUsd(dailyPnl),
    totalPnl,
    realisedPnl,
    unrealisedPnl: roundUsd(unrealisedPnl),
    totalReturnPercent,
    openPositionsCount: positions.length,
    availableFunds: roundUsd(Math.max(0, netLiquidation - marginRequired)),
    marginRequired,
    maintenanceMarginRequired: maintenanceRequired,
    marginUtilizationPercent: marginUtilPct,
    marginCallWarning: account.accountType === 'MARGIN' && marginUtilPct >= 80,
    liquidationWarning: account.accountType === 'MARGIN' && maintenanceRequired > netLiquidation,
  };

  return { metrics, positions };
}

export function computePortfolioAnalytics(params: {
  account: PaperAccount;
  metrics: PaperAccountMetrics;
  positions: PaperPosition[];
  fills: PaperFill[];
  ledger: LedgerEntry[];
  equitySnapshots: Array<{ time: string; equity: number; cash: number }>;
}): PaperPortfolioAnalytics {
  const { account, metrics, positions, fills, equitySnapshots } = params;

  const closingFills = fills.filter((f) => typeof f.realisedPnl === 'number');
  const winners = closingFills.filter((f) => (f.realisedPnl ?? 0) > 0);
  const losers = closingFills.filter((f) => (f.realisedPnl ?? 0) < 0);

  const grossProfit = winners.reduce((s, f) => s + (f.realisedPnl ?? 0), 0);
  const grossLoss = Math.abs(losers.reduce((s, f) => s + (f.realisedPnl ?? 0), 0));

  const avgProfit = winners.length > 0 ? roundUsd(grossProfit / winners.length) : null;
  const avgLoss = losers.length > 0 ? roundUsd(-(grossLoss / losers.length)) : null;

  const profitFactor =
    grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 99.9 : null;

  const riskRewardRatio =
    avgProfit !== null && avgLoss !== null && avgLoss !== 0
      ? Number(Math.abs(avgProfit / avgLoss).toFixed(2))
      : null;

  const bestTradePnl =
    closingFills.length > 0
      ? Math.max(...closingFills.map((f) => f.realisedPnl ?? 0))
      : null;
  const worstTradeFills = [...closingFills].sort((a, b) => (a.realisedPnl ?? 0) - (b.realisedPnl ?? 0));
  const worstTrade = worstTradeFills[0] ?? null;

  // Consecutive wins/losses streaks from chronological closing fills
  const chrono = [...closingFills].sort((a, b) => a.executedAt.localeCompare(b.executedAt));
  let maxConsecWins = 0;
  let maxConsecLosses = 0;
  let curWins = 0;
  let curLosses = 0;
  for (const f of chrono) {
    if ((f.realisedPnl ?? 0) > 0) {
      curWins += 1;
      curLosses = 0;
      if (curWins > maxConsecWins) maxConsecWins = curWins;
    } else if ((f.realisedPnl ?? 0) < 0) {
      curLosses += 1;
      curWins = 0;
      if (curLosses > maxConsecLosses) maxConsecLosses = curLosses;
    }
  }

  // Equity curve + Max Drawdown + Volatility
  const curve =
    equitySnapshots.length > 0
      ? [...equitySnapshots, { time: new Date().toISOString(), equity: metrics.netLiquidationValue, cash: metrics.virtualCash }]
      : [
          { time: account.createdAt, equity: account.initialCapital, cash: account.initialCapital },
          { time: new Date().toISOString(), equity: metrics.netLiquidationValue, cash: metrics.virtualCash },
        ];

  let peak = curve[0].equity;
  let maxDrawdownPct = 0;
  const stepReturns: number[] = [];
  for (let i = 0; i < curve.length; i++) {
    const eq = curve[i].equity;
    if (eq > peak) peak = eq;
    if (peak > 0) {
      const dd = ((peak - eq) / peak) * 100;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    }
    if (i > 0 && curve[i - 1].equity > 0) {
      stepReturns.push((eq - curve[i - 1].equity) / curve[i - 1].equity);
    }
  }

  let annVol: number | null = null;
  if (stepReturns.length >= 3) {
    const mean = stepReturns.reduce((s, r) => s + r, 0) / stepReturns.length;
    const variance =
      stepReturns.reduce((s, r) => s + (r - mean) ** 2, 0) / (stepReturns.length - 1);
    annVol = Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(2));
  }

  // Sector & Position Concentration Exposure
  const sectorMap = new Map<string, number>();
  const totalAbsMv = positions.reduce((s, p) => s + p.marketValue, 0);
  for (const p of positions) {
    sectorMap.set(p.sector, (sectorMap.get(p.sector) ?? 0) + p.marketValue);
  }
  const sectorExposure = Array.from(sectorMap.entries())
    .map(([sector, mv]) => ({
      sector,
      marketValue: roundUsd(mv),
      weightPercent: totalAbsMv > 0 ? Number(((mv / totalAbsMv) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.marketValue - a.marketValue);

  const positionExposure = positions.map((p) => ({
    ticker: p.ticker,
    side: p.side,
    marketValue: p.marketValue,
    weightPercent: totalAbsMv > 0 ? Number(((p.marketValue / totalAbsMv) * 100).toFixed(2)) : 0,
  }));

  const hhi = Number(
    positionExposure.reduce((s, p) => s + p.weightPercent ** 2, 0).toFixed(0)
  );

  const dailyReturnPercent =
    metrics.netLiquidationValue > 0
      ? Number(((metrics.dailyPnl / metrics.netLiquidationValue) * 100).toFixed(2))
      : 0;

  return {
    totalReturnPercent: metrics.totalReturnPercent,
    dailyReturnPercent,
    cumulativeReturnUsd: metrics.totalPnl,
    realisedPnl: metrics.realisedPnl,
    unrealisedPnl: metrics.unrealisedPnl,
    bestTradePnl: bestTradePnl !== null ? roundUsd(bestTradePnl) : null,
    worstTradePnl: worstTrade?.realisedPnl ?? null,
    maxDrawdownPercent: Number(maxDrawdownPct.toFixed(2)),
    annualizedVolatilityPercent: annVol,
    concentrationHhi: hhi,
    largestHolding: positions[0]
      ? {
          ticker: positions[0].ticker,
          weightPercent: positions[0].weightPercent,
          marketValue: positions[0].marketValue,
        }
      : null,
    largestLossTrade:
      worstTrade && (worstTrade.realisedPnl ?? 0) < 0
        ? {
            ticker: worstTrade.ticker,
            pnl: worstTrade.realisedPnl ?? 0,
            executedAt: worstTrade.executedAt,
          }
        : null,
    riskRewardRatio,
    sectorExposure,
    positionExposure,
    equityCurve: curve,
    tradingStats: {
      totalTrades: fills.length,
      closingTrades: closingFills.length,
      winningTrades: winners.length,
      losingTrades: losers.length,
      winRatePercent:
        closingFills.length > 0
          ? Number(((winners.length / closingFills.length) * 100).toFixed(1))
          : null,
      avgProfit,
      avgLoss,
      profitFactor,
      avgHoldingHours: null,
      consecutiveWins: maxConsecWins,
      consecutiveLosses: maxConsecLosses,
    },
  };
}

/**
 * Applies a stock split or cash dividend across open tax lots without double-counting.
 */
export function applyCorporateActionToLots(params: {
  lots: PaperTaxLot[];
  accountId: string;
  ticker: string;
  actionType: CorporateActionEvent['actionType'];
  ratioOrAmount: number;
}): {
  updatedLots: PaperTaxLot[];
  cashCredit: number;
  sharesDelta: number;
} {
  const { lots, ticker, actionType, ratioOrAmount } = params;
  const nextLots = lots.map((l) => ({ ...l }));

  if (actionType === 'SPLIT' || actionType === 'REVERSE_SPLIT') {
    if (!Number.isFinite(ratioOrAmount) || ratioOrAmount <= 0) {
      return { updatedLots: nextLots, cashCredit: 0, sharesDelta: 0 };
    }
    let delta = 0;
    for (const lot of nextLots) {
      if (lot.ticker !== ticker || lot.quantityOpen <= 0) continue;
      const oldQty = lot.quantityOpen;
      const newQty = roundQty(oldQty * ratioOrAmount);
      delta += newQty - oldQty;
      lot.quantityOpen = newQty;
      lot.entryPrice = roundPrice(lot.entryPrice / ratioOrAmount);
      if (lot.stopLossPrice) lot.stopLossPrice = roundPrice(lot.stopLossPrice / ratioOrAmount);
      if (lot.takeProfitPrice) lot.takeProfitPrice = roundPrice(lot.takeProfitPrice / ratioOrAmount);
    }
    return { updatedLots: nextLots, cashCredit: 0, sharesDelta: roundQty(delta) };
  }

  if (actionType === 'CASH_DIVIDEND' || actionType === 'SPECIAL_DIVIDEND') {
    if (!Number.isFinite(ratioOrAmount) || ratioOrAmount <= 0) {
      return { updatedLots: nextLots, cashCredit: 0, sharesDelta: 0 };
    }
    let netDiv = 0;
    for (const lot of nextLots) {
      if (lot.ticker !== ticker || lot.quantityOpen <= 0) continue;
      // Longs receive dividend cash; shorts pay dividend cash obligation
      netDiv += lot.side === 'LONG' ? lot.quantityOpen * ratioOrAmount : -(lot.quantityOpen * ratioOrAmount);
    }
    return { updatedLots: nextLots, cashCredit: roundUsd(netDiv), sharesDelta: 0 };
  }

  return { updatedLots: nextLots, cashCredit: 0, sharesDelta: 0 };
}
