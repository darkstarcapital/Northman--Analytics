import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCorporateActionToLots,
  applyFillFifoAccounting,
  computeAccountMetrics,
  computePortfolioAnalytics,
  evaluateOrderFill,
  validateOrderRequest,
} from './paperTradingEngine.ts';
import {
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
  computeVWAP,
  getUsMarketSessionInfo,
  resampleToFourHourBars,
} from './technicalIndicators.ts';
import type {
  MarketSessionInfo,
  OhlcvBar,
  PaperAccount,
  PaperOrder,
  PaperQuoteSnapshot,
  USSecurityRecord,
} from '../types/paper.ts';

const baseAccount: PaperAccount = {
  id: 'acc-1',
  name: 'Core Margin Sim',
  accountType: 'MARGIN',
  initialCapital: 100000,
  cashBalance: 100000,
  shortProceeds: 0,
  shortSellingEnabled: true,
  extendedHoursEnabled: true,
  fractionalEnabled: true,
  slippageBpsBase: 2,
  borrowRateAnnual: 2.5,
  initialMarginRatio: 0.5,
  maintenanceMarginRatio: 0.25,
  resetCount: 0,
  createdAt: '2026-01-01T14:30:00.000Z',
  updatedAt: '2026-01-01T14:30:00.000Z',
};

const aaplSecurity: USSecurityRecord = {
  ticker: 'AAPL',
  displayTicker: 'AAPL',
  companyName: 'Apple Inc.',
  exchange: 'NASDAQ',
  securityType: 'Common Stock',
  cusip: null,
  cik: '0000320193',
  isin: null,
  industry: 'Consumer Electronics',
  sector: 'Technology',
  listingStatus: 'Active',
  tradable: true,
  country: 'United States',
  primaryListing: 'NASDAQ',
  isAdr: false,
  shareClassLabel: null,
  fractionalEligible: true,
  shortEligible: true,
  lastUpdated: '2026-01-02T15:00:00.000Z',
  price: 250,
  prevClose: 248,
  changeAbs: 2,
  changePercent: 0.81,
  marketCap: 3.7e12,
  volume: 32_000_000,
  avgVolume: 40_000_000,
  week52High: 260,
  week52Low: 180,
};

const regularSession: MarketSessionInfo = {
  phase: 'REGULAR',
  label: 'Regular Trading Hours',
  isOpenRegular: true,
  isExtendedHours: false,
  etTimeFormatted: '10:30 EST',
  istTimeFormatted: '10 Dec, 21:00 IST',
  etDateStr: '2026-12-10',
  nextTransitionLabel: 'Regular close 16:00 ET',
  isHoliday: false,
  holidayName: null,
};

const freshQuote: PaperQuoteSnapshot = {
  ticker: 'AAPL',
  price: 250.0,
  prevClose: 248.0,
  open: 249.0,
  high: 251.0,
  low: 248.5,
  changeAbs: 2.0,
  changePercent: 0.81,
  bid: 249.95,
  ask: 250.05,
  bidSize: 100,
  askSize: 100,
  spread: 0.1,
  spreadBps: 4.0,
  volume: 10_000_000,
  avgVolume: 40_000_000,
  week52High: 260,
  week52Low: 180,
  marketCap: 3.7e12,
  providerTimestamp: '2026-12-10T15:30:00.000Z',
  exchangeTimestamp: '2026-12-10T15:30:00.000Z',
  receiptTimestamp: '2026-12-10T15:30:00.000Z',
  dataSource: 'Alpaca Basic (IEX)',
  feedType: 'IEX-ONLY',
  freshness: 'LIVE',
  nbboIsSimulated: false,
  disclaimer: 'IEX venue only',
  providerDisagreementNote: null,
};

test('stale quotes strictly block live market orders while historical replay bars allow deterministic simulation', () => {
  const secMap = new Map([['AAPL', aaplSecurity]]);
  const staleQuote: PaperQuoteSnapshot = { ...freshQuote, freshness: 'STALE' };
  const quoteMap = new Map([['AAPL', staleQuote]]);
  const { metrics, positions } = computeAccountMetrics({
    account: baseAccount,
    lots: [],
    fills: [],
    securitiesByTicker: secMap,
    quotesByTicker: quoteMap,
  });

  const blocked = validateOrderRequest({
    req: {
      accountId: 'acc-1',
      ticker: 'AAPL',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 10,
      timeInForce: 'DAY',
      executionMode: 'LIVE_FEED',
    },
    account: baseAccount,
    security: aaplSecurity,
    quote: staleQuote,
    session: regularSession,
    positions,
    metrics,
  });
  assert.equal(blocked.valid, false);
  assert.match(blocked.reason ?? '', /STALE/i);

  const replayBar: OhlcvBar = { time: 1765380000, open: 249, high: 252, low: 248, close: 250, volume: 100_000 };
  const allowedReplay = validateOrderRequest({
    req: {
      accountId: 'acc-1',
      ticker: 'AAPL',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: 10,
      timeInForce: 'DAY',
      executionMode: 'HISTORICAL_REPLAY',
      replayBar,
    },
    account: baseAccount,
    security: aaplSecurity,
    quote: staleQuote,
    session: regularSession,
    positions,
    metrics,
  });
  assert.equal(allowedReplay.valid, true);
});

test('partial fills respect top-of-book size and bid/ask spread + slippage', () => {
  const largeOrder: PaperOrder = {
    id: 'ord-1',
    accountId: 'acc-1',
    ticker: 'AAPL',
    side: 'BUY',
    orderType: 'MARKET',
    quantity: 250,
    filledQuantity: 0,
    remainingQuantity: 250,
    avgFillPrice: null,
    limitPrice: null,
    stopPrice: null,
    trailAmount: null,
    trailPercent: null,
    trailAnchorPrice: null,
    takeProfitPrice: null,
    stopLossPrice: null,
    parentOrderId: null,
    ocoGroupId: null,
    timeInForce: 'DAY',
    extendedHours: false,
    status: 'ACCEPTED',
    rejectReason: null,
    executionNotes: null,
    submittedAt: '2026-12-10T15:30:00.000Z',
    updatedAt: '2026-12-10T15:30:00.000Z',
    filledAt: null,
  };

  // askSize is 100 -> partial fill of 100 shares at ask + slippage (> 250.05)
  const evalRes = evaluateOrderFill({
    order: largeOrder,
    account: baseAccount,
    quote: freshQuote,
    executionMode: 'LIVE_FEED',
    session: regularSession,
  });
  assert.equal(evalRes.action, 'PARTIAL_FILL');
  assert.equal(evalRes.fill?.filledQty, 100);
  assert.ok((evalRes.fill?.fillPrice ?? 0) > 250.05);
});

test('FIFO tax-lot accounting matches sells & short covers accurately and computes analytics', () => {
  const lot1 = applyFillFifoAccounting({
    lots: [],
    accountId: 'acc-1',
    ticker: 'AAPL',
    side: 'BUY',
    qty: 10,
    fillPrice: 200,
    timestamp: '2026-01-02T15:00:00.000Z',
    newLotId: 'lot-1',
  });
  const lot2 = applyFillFifoAccounting({
    lots: lot1.updatedLots,
    accountId: 'acc-1',
    ticker: 'AAPL',
    side: 'BUY',
    qty: 10,
    fillPrice: 220,
    timestamp: '2026-01-03T15:00:00.000Z',
    newLotId: 'lot-2',
  });
  // Sell 15 -> 10 from lot1 (+500) and 5 from lot2 (+150) at 250 -> +650 realised
  const sellRes = applyFillFifoAccounting({
    lots: lot2.updatedLots,
    accountId: 'acc-1',
    ticker: 'AAPL',
    side: 'SELL',
    qty: 15,
    fillPrice: 250,
    timestamp: '2026-01-04T15:00:00.000Z',
    newLotId: 'unused',
  });
  assert.equal(sellRes.realisedPnl, 650);
  assert.equal(sellRes.updatedLots.length, 1);
  assert.equal(sellRes.updatedLots[0].quantityOpen, 5);
  assert.equal(sellRes.updatedLots[0].entryPrice, 220);

  // Stock split 2-for-1 doubles remaining 5 shares -> 10 shares at 110
  const splitRes = applyCorporateActionToLots({
    lots: sellRes.updatedLots,
    accountId: 'acc-1',
    ticker: 'AAPL',
    actionType: 'SPLIT',
    ratioOrAmount: 2,
  });
  assert.equal(splitRes.sharesDelta, 5);
  assert.equal(splitRes.updatedLots[0].quantityOpen, 10);
  assert.equal(splitRes.updatedLots[0].entryPrice, 110);

  const secMap = new Map([['AAPL', aaplSecurity]]);
  const quoteMap = new Map([['AAPL', freshQuote]]);
  const accAfter: PaperAccount = {
    ...baseAccount,
    cashBalance: 100000 - 2000 - 2200 + 3750, // 99550
  };
  const { metrics, positions } = computeAccountMetrics({
    account: accAfter,
    lots: splitRes.updatedLots,
    fills: [
      {
        id: 'f1',
        orderId: 'o1',
        accountId: 'acc-1',
        ticker: 'AAPL',
        side: 'SELL',
        quantity: 15,
        price: 250,
        referenceBid: 249.9,
        referenceAsk: 250.1,
        slippageBps: 2,
        spreadCost: 1.5,
        realisedPnl: 650,
        feedSource: 'IEX-ONLY',
        executionMode: 'LIVE_FEED',
        notes: 'test',
        executedAt: '2026-01-04T15:00:00.000Z',
      },
    ],
    securitiesByTicker: secMap,
    quotesByTicker: quoteMap,
  });
  assert.equal(metrics.realisedPnl, 650);
  assert.equal(positions[0].quantity, 10);

  const analytics = computePortfolioAnalytics({
    account: accAfter,
    metrics,
    positions,
    fills: [
      {
        id: 'f1',
        orderId: 'o1',
        accountId: 'acc-1',
        ticker: 'AAPL',
        side: 'SELL',
        quantity: 15,
        price: 250,
        referenceBid: 249.9,
        referenceAsk: 250.1,
        slippageBps: 2,
        spreadCost: 1.5,
        realisedPnl: 650,
        feedSource: 'IEX-ONLY',
        executionMode: 'LIVE_FEED',
        notes: 'test',
        executedAt: '2026-01-04T15:00:00.000Z',
      },
    ],
    ledger: [],
    equitySnapshots: [],
  });
  assert.equal(analytics.tradingStats.winningTrades, 1);
  assert.equal(analytics.tradingStats.winRatePercent, 100);
});

test('technical indicator calculations (SMA, EMA, VWAP, RSI, MACD, Bollinger, ATR, 4H) compute cleanly from real OHLCV bars', () => {
  const bars: OhlcvBar[] = Array.from({ length: 45 }, (_, i) => {
    const base = 100 + i * 0.8 + Math.sin(i / 3) * 2;
    return {
      time: 1765000000 + i * 3600,
      open: Number((base - 0.5).toFixed(2)),
      high: Number((base + 1.2).toFixed(2)),
      low: Number((base - 1.1).toFixed(2)),
      close: Number(base.toFixed(2)),
      volume: 10000 + i * 250,
    };
  });

  assert.equal(computeSMA(bars, 10).length, 36);
  assert.equal(computeEMA(bars, 10).length, 36);
  assert.equal(computeVWAP(bars).length, 45);
  const rsi = computeRSI(bars, 14);
  assert.ok(rsi.length > 20 && rsi.every((p) => p.value >= 0 && p.value <= 100));
  const macd = computeMACD(bars, 12, 26, 9);
  assert.ok(macd.length > 5);
  const bb = computeBollingerBands(bars, 20, 2);
  assert.ok(bb.every((b) => b.upper >= b.middle && b.middle >= b.lower));
  const atr = computeATR(bars, 14);
  assert.ok(atr.every((a) => a.value > 0));
  const h4 = resampleToFourHourBars(bars);
  assert.ok(h4.length > 0 && h4.length <= Math.ceil(bars.length / 4) + 1);
  const session = getUsMarketSessionInfo(new Date('2026-12-10T15:30:00.000Z'));
  assert.equal(session.phase, 'REGULAR');
});
