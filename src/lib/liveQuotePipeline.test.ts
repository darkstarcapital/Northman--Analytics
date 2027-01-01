import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isQuoteNewerOrEqual,
  lookupLiveQuote,
  mergeLiveQuotesIntoStore,
  mergeRestIndexWithLiveState,
  normalizeIncomingWsQuote,
  recalculateNorthManIndex,
  shouldAcceptIncomingQuote,
  type CentralQuoteStoreMaps,
} from './liveQuotePipeline.ts';
import type { NorthManIndexData } from '../types/terminal.ts';

function makeIndex(overrides: Partial<NorthManIndexData> = {}): NorthManIndexData {
  return {
    id: 'it',
    name: 'NorthMan IT Index',
    shortName: 'IT Index',
    tagline: 'Test',
    description: 'Test',
    accentColor: 'blue',
    value: 1000,
    changeAbs: 0,
    changePercent: 0,
    intradayHigh: 1010,
    intradayLow: 990,
    open: 1000,
    prevClose: 1000,
    constituentCount: 2,
    loadedConstituentCount: 2,
    totalMarketCapCr: 1600000,
    indexPE: 25,
    launchDate: '2024-01-01',
    weightingMethod: 'Market Cap Weighted',
    marketStatus: 'live',
    lastUpdated: '2026-12-31T04:00:00.000Z',
    breakdown: [],
    benchmarkName: 'NIFTY IT',
    benchmarkAlpha1Y: 0,
    indexReturn1Y: 0,
    benchmarkReturn1Y: 0,
    benchmarkSeries: [],
    intelligenceMetrics: [],
    historyByTimeframe: {
      '1D': [],
      '1W': [],
      '1M': [],
      '3M': [],
      '6M': [],
      '1Y': [],
      '3Y': [],
      ALL: [],
    },
    constituents: [
      {
        symbol: 'TCS',
        name: 'TCS',
        price: 3000,
        changePercent: 0,
        changeAbs: 0,
        weight: 60,
        marketCapCr: 1000000,
        category: 'IT',
        pe: 28,
        sector: 'IT',
        indexId: 'it',
      },
      {
        symbol: 'INFY',
        name: 'Infosys',
        price: 1500,
        changePercent: 0,
        changeAbs: 0,
        weight: 40,
        marketCapCr: 600000,
        category: 'IT',
        pe: 24,
        sector: 'IT',
        indexId: 'it',
      },
    ],
    methodology: {
      eligibility: ['NSE listed'],
      construction: 'Test construction',
      weighting: 'Weighted',
      rebalancing: 'Quarterly',
      calculation: 'Free-float weighted',
      baseDate: '2024-01-01',
      baseValue: 1000,
    },
    ...overrides,
  };
}

test('monotonic timestamp guard rejects older and missing-timestamp incoming quotes', () => {
  const newer = normalizeIncomingWsQuote({
    instrumentKey: 'NSE_EQ|INE002A01018',
    symbol: 'RELIANCE',
    isin: 'INE002A01018',
    ltp: 1350,
    previousClose: 1340,
    lastTradedTimeMs: 200_000,
    receiptTimestamp: '2026-12-31T05:00:01.000Z',
    source: 'upstox-v3-ltpc',
    visibility: 'private',
    freshness: 'LIVE',
  })!;
  const older = normalizeIncomingWsQuote({
    instrumentKey: 'NSE_EQ|INE002A01018',
    symbol: 'RELIANCE',
    isin: 'INE002A01018',
    ltp: 1300,
    previousClose: 1340,
    lastTradedTimeMs: 100_000,
    receiptTimestamp: '2026-12-31T05:00:05.000Z',
    source: 'upstox-v3-ltpc',
    visibility: 'private',
    freshness: 'LIVE',
  })!;
  const missingTs = normalizeIncomingWsQuote({
    instrumentKey: 'NSE_EQ|INE002A01018',
    symbol: 'RELIANCE',
    isin: 'INE002A01018',
    ltp: 1320,
    previousClose: 1340,
    source: 'upstox-v3-ltpc',
    visibility: 'private',
  })!;

  assert.equal(shouldAcceptIncomingQuote(newer, older), false);
  assert.equal(shouldAcceptIncomingQuote(newer, missingTs), false);
  assert.equal(shouldAcceptIncomingQuote(older, newer), true);
  assert.equal(missingTs.sourceTimestamp, null); // Never substitutes Date.now()
});

test('immutable batch merge indexes by symbol/ISIN/key and returns same ref on no-op', () => {
  const empty: CentralQuoteStoreMaps = { bySymbol: {}, byIsin: {}, byKey: {} };
  const q1 = normalizeIncomingWsQuote({
    instrumentKey: 'NSE_EQ|INE002A01018',
    symbol: 'RELIANCE',
    isin: 'INE002A01018',
    ltp: 1350,
    previousClose: 1340,
    lastTradedTimeMs: 200_000,
  })!;
  const r1 = mergeLiveQuotesIntoStore(empty, [q1]);
  assert.equal(r1.changedCount, 1);
  assert.equal(lookupLiveQuote(r1.next, { isin: 'INE002A01018' })?.price, 1350);
  assert.equal(lookupLiveQuote(r1.next, { instrumentKey: 'NSE_EQ|INE002A01018' })?.price, 1350);
  assert.equal(lookupLiveQuote(r1.next, { symbol: 'RELIANCE.NS' })?.price, 1350);

  // Replaying older or identical quote returns exact same store reference
  const stale = normalizeIncomingWsQuote({
    instrumentKey: 'NSE_EQ|INE002A01018',
    symbol: 'RELIANCE',
    isin: 'INE002A01018',
    ltp: 1200,
    lastTradedTimeMs: 100_000,
  })!;
  const r2 = mergeLiveQuotesIntoStore(r1.next, [stale, q1]);
  assert.equal(r2.changedCount, 0);
  assert.equal(r2.next, r1.next);
});

test('derived NorthMan index recalculation uses weights and skips incomplete coverage', () => {
  const base = makeIndex();
  const tcsTick = normalizeIncomingWsQuote({
    symbol: 'TCS',
    ltp: 3060,
    previousClose: 3000,
    changeAbs: 60,
    changePercent: 2.0,
    lastTradedTimeMs: Date.parse('2026-12-31T04:10:00.000Z'),
  })!;
  const infyTick = normalizeIncomingWsQuote({
    symbol: 'INFY',
    ltp: 1515,
    previousClose: 1500,
    changeAbs: 15,
    changePercent: 1.0,
    lastTradedTimeMs: Date.parse('2026-12-31T04:11:00.000Z'),
  })!;

  // 60% * 2.0 + 40% * 1.0 = +1.60% -> index value 1016.00
  const recalc = recalculateNorthManIndex(base, { TCS: tcsTick, INFY: infyTick });
  assert.equal(recalc.changePercent, 1.6);
  assert.equal(recalc.value, 1016);
  assert.equal(recalc.changeAbs, 16);
  assert.equal(recalc.lastUpdated, '2026-12-31T04:11:00.000Z');

  // Incomplete coverage (<50% weight) updates constituent but preserves headline index value
  const incomplete = makeIndex({
    constituents: [
      { ...base.constituents[0], weight: 80, changePercent: 0, price: 0 },
      { ...base.constituents[1], weight: 20, changePercent: 0, price: 1500 },
    ],
  });
  const recalcIncomplete = recalculateNorthManIndex(incomplete, { INFY: infyTick });
  assert.equal(recalcIncomplete.value, 1000);
  assert.equal(recalcIncomplete.constituents[1].price, 1515);
});

test('stale REST /api/index-data response cannot overwrite newer WS constituent quotes', () => {
  const restIndex = makeIndex({
    lastUpdated: '2026-12-31T04:00:00.000Z',
    constituents: [
      { ...makeIndex().constituents[0], price: 3000, changePercent: 0 },
      { ...makeIndex().constituents[1], price: 1500, changePercent: 0 },
    ],
  });
  const liveTcs = normalizeIncomingWsQuote({
    symbol: 'TCS',
    ltp: 3090,
    previousClose: 3000,
    changeAbs: 90,
    changePercent: 3.0,
    lastTradedTimeMs: Date.parse('2026-12-31T04:05:00.000Z'),
  })!;
  assert.equal(isQuoteNewerOrEqual(restIndex.lastUpdated, liveTcs), true);

  const merged = mergeRestIndexWithLiveState(restIndex, undefined, { TCS: liveTcs });
  assert.equal(merged.constituents[0].price, 3090);
  assert.equal(merged.lastUpdated, '2026-12-31T04:05:00.000Z');
  // 60% * 3.0% + 40% * 0% = +1.80%
  assert.equal(merged.changePercent, 1.8);
  assert.equal(merged.value, 1018);

  // Older WS tick cannot overwrite newer REST baseline
  const staleWs = normalizeIncomingWsQuote({
    symbol: 'TCS',
    ltp: 2950,
    lastTradedTimeMs: Date.parse('2026-12-31T03:55:00.000Z'),
  })!;
  assert.equal(isQuoteNewerOrEqual(restIndex.lastUpdated, staleWs), false);
});

test('rejects invalid / zero-price WS payloads cleanly', () => {
  assert.equal(normalizeIncomingWsQuote({ symbol: 'TCS', ltp: 0 }), null);
  assert.equal(normalizeIncomingWsQuote({ symbol: '', ltp: 100 }), null);
  assert.equal(normalizeIncomingWsQuote({ symbol: 'TCS', ltp: Number.NaN }), null);
});
