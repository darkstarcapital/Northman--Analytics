import type { DataFeedStatus, NorthManIndexData } from '../types/terminal';

/**
 * Canonical live quote stored in NorthMan Terminal's central client-side quote store.
 * Preserves independent source event time vs backend receipt time, provider identity,
 * and source visibility without ever substituting Date.now() for exchange trade time.
 */
export interface LiveQuoteRecord {
  instrumentKey: string | null;
  symbol: string;
  isin: string | null;
  price: number;
  previousClose: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  lastTradedQuantity: number | null;
  /** Exchange trade timestamp (epoch ms) when available from source */
  sourceTimestampMs: number | null;
  /** ISO source event timestamp (never substituted with retrieval time) */
  sourceTimestamp: string | null;
  /** ISO backend receipt timestamp */
  receiptTimestamp: string | null;
  /** Provider source ID (e.g. 'upstox-v3-ltpc', 'public-yahoo-india') */
  providerId: string;
  /** Computed freshness label */
  freshness: string;
  /** Source visibility scope */
  visibility: 'public' | 'private';
}

export interface RawWsQuotePayload {
  instrumentKey?: string;
  symbol?: string;
  isin?: string | null;
  ltp?: number | null;
  previousClose?: number | null;
  changeAbs?: number | null;
  changePercent?: number | null;
  lastTradedQuantity?: number | null;
  lastTradedTimeMs?: number | null;
  feedTimestamp?: string | null;
  receiptTimestamp?: string | null;
  source?: string;
  freshness?: string;
  visibility?: 'public' | 'private';
}

export function parseValidTimestampMs(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function normalizeIncomingWsQuote(q: RawWsQuotePayload): LiveQuoteRecord | null {
  if (!q.symbol || typeof q.ltp !== 'number' || !Number.isFinite(q.ltp) || q.ltp <= 0) {
    return null;
  }
  const symbol = q.symbol.trim().toUpperCase();
  const isin = typeof q.isin === 'string' && q.isin.trim() ? q.isin.trim().toUpperCase() : null;
  const instrumentKey =
    typeof q.instrumentKey === 'string' && q.instrumentKey.trim()
      ? q.instrumentKey.trim()
      : null;

  const sourceTimestampMs =
    parseValidTimestampMs(q.lastTradedTimeMs) ?? parseValidTimestampMs(q.feedTimestamp);
  const sourceTimestamp =
    sourceTimestampMs !== null ? new Date(sourceTimestampMs).toISOString() : null;

  const price = Number(q.ltp.toFixed(2));
  const previousClose =
    typeof q.previousClose === 'number' && Number.isFinite(q.previousClose) && q.previousClose > 0
      ? Number(q.previousClose.toFixed(2))
      : null;
  const changeAbs =
    typeof q.changeAbs === 'number' && Number.isFinite(q.changeAbs)
      ? Number(q.changeAbs.toFixed(2))
      : previousClose !== null
        ? Number((price - previousClose).toFixed(2))
        : null;
  const changePercent =
    typeof q.changePercent === 'number' && Number.isFinite(q.changePercent)
      ? Number(q.changePercent.toFixed(2))
      : changeAbs !== null && previousClose !== null && previousClose > 0
        ? Number(((changeAbs / previousClose) * 100).toFixed(2))
        : null;

  return {
    instrumentKey,
    symbol,
    isin,
    price,
    previousClose,
    changeAbs,
    changePercent,
    lastTradedQuantity:
      typeof q.lastTradedQuantity === 'number' && Number.isFinite(q.lastTradedQuantity)
        ? q.lastTradedQuantity
        : null,
    sourceTimestampMs,
    sourceTimestamp,
    receiptTimestamp:
      typeof q.receiptTimestamp === 'string' && q.receiptTimestamp.trim()
        ? q.receiptTimestamp
        : null,
    providerId: q.source ?? 'upstox-v3-ltpc',
    freshness: q.freshness ?? 'LIVE',
    visibility: q.visibility === 'public' ? 'public' : 'private',
  };
}

/**
 * Monotonic source-timestamp comparison with deterministic tie-breaking:
 * - Strictly older source timestamp -> REJECT (preserve existing).
 * - Missing incoming source timestamp when existing has valid source timestamp -> REJECT.
 * - Strictly newer source timestamp -> ACCEPT.
 * - Equal timestamps -> accept only when price, previousClose, ltq, or freshness changed
 *   (or when incoming carries a newer valid receiptTimestamp).
 */
export function shouldAcceptIncomingQuote(
  existing: LiveQuoteRecord | undefined,
  incoming: LiveQuoteRecord
): boolean {
  if (!existing) return true;

  const exTs = existing.sourceTimestampMs;
  const inTs = incoming.sourceTimestampMs;

  if (exTs !== null && inTs === null) return false;
  if (exTs === null && inTs !== null) return true;
  if (exTs !== null && inTs !== null) {
    if (inTs < exTs) return false;
    if (inTs > exTs) return true;
  }

  // Deterministic tie-breaker for identical (or both absent) source timestamps
  if (incoming.price !== existing.price) return true;
  if (incoming.previousClose !== existing.previousClose) return true;
  if (incoming.lastTradedQuantity !== existing.lastTradedQuantity) return true;
  if (incoming.freshness !== existing.freshness) return true;
  const exRx = parseValidTimestampMs(existing.receiptTimestamp);
  const inRx = parseValidTimestampMs(incoming.receiptTimestamp);
  if (exRx !== null && inRx !== null && inRx > exRx) return true;

  return false;
}

/**
 * Determines whether a live quote should replace a REST-supplied baseline quote
 * given the baseline's source timestamp (never replaces a newer REST observation with an older tick).
 */
export function isQuoteNewerOrEqual(
  baselineTimestamp: string | number | null | undefined,
  liveQuote: LiveQuoteRecord | null | undefined
): boolean {
  if (!liveQuote) return false;
  const baseMs = parseValidTimestampMs(baselineTimestamp);
  const liveMs = liveQuote.sourceTimestampMs;

  if (baseMs === null) return liveMs !== null || liveQuote.price > 0;
  if (liveMs === null) return false;
  return liveMs >= baseMs;
}

export function mapFreshnessToFeedStatus(
  freshness: string | undefined,
  marketOpenIndia: boolean
): DataFeedStatus {
  const upper = (freshness ?? '').toUpperCase();
  if (upper === 'LIVE') return marketOpenIndia ? 'live' : 'closed';
  if (upper === 'MARKET CLOSED' || !marketOpenIndia) return 'closed';
  if (upper === 'DELAYED' || upper === 'STALE') return 'delayed';
  return 'snapshot';
}

export interface CentralQuoteStoreMaps {
  bySymbol: Record<string, LiveQuoteRecord>;
  byIsin: Record<string, LiveQuoteRecord>;
  byKey: Record<string, LiveQuoteRecord>;
}

/**
 * Immutable batch merge into symbol/ISIN/instrumentKey indexed maps.
 * Returns the exact previous `store` reference when no record actually changed
 * so downstream React consumers avoid unnecessary rerenders.
 */
export function mergeLiveQuotesIntoStore(
  prev: CentralQuoteStoreMaps,
  incomingList: LiveQuoteRecord[]
): { next: CentralQuoteStoreMaps; updatedSymbols: Map<string, LiveQuoteRecord>; changedCount: number } {
  const updatedSymbols = new Map<string, LiveQuoteRecord>();
  if (incomingList.length === 0) {
    return { next: prev, updatedSymbols, changedCount: 0 };
  }

  let nextBySymbol = prev.bySymbol;
  let nextByIsin = prev.byIsin;
  let nextByKey = prev.byKey;
  let changedCount = 0;

  for (const incoming of incomingList) {
    const existing =
      (incoming.instrumentKey ? nextByKey[incoming.instrumentKey] : undefined) ??
      (incoming.isin ? nextByIsin[incoming.isin] : undefined) ??
      nextBySymbol[incoming.symbol];

    if (!shouldAcceptIncomingQuote(existing, incoming)) {
      continue;
    }

    if (nextBySymbol === prev.bySymbol) nextBySymbol = { ...prev.bySymbol };
    nextBySymbol[incoming.symbol] = incoming;

    if (incoming.isin) {
      if (nextByIsin === prev.byIsin) nextByIsin = { ...prev.byIsin };
      nextByIsin[incoming.isin] = incoming;
    }

    if (incoming.instrumentKey) {
      if (nextByKey === prev.byKey) nextByKey = { ...prev.byKey };
      nextByKey[incoming.instrumentKey] = incoming;
    }

    updatedSymbols.set(incoming.symbol, incoming);
    changedCount += 1;
  }

  if (changedCount === 0) {
    return { next: prev, updatedSymbols, changedCount: 0 };
  }

  return {
    next: { bySymbol: nextBySymbol, byIsin: nextByIsin, byKey: nextByKey },
    updatedSymbols,
    changedCount,
  };
}

/**
 * Recalculates a derived NorthMan proprietary index using its official constituent weights
 * and previous-close base (`indexData.prevClose`), matching server.ts methodology.
 * Refuses to recalculate if weighted constituent coverage is incomplete (< 50% of weight).
 */
export function recalculateNorthManIndex(
  indexData: NorthManIndexData,
  liveQuotesBySymbol: Record<string, LiveQuoteRecord>
): NorthManIndexData {
  let touched = false;
  let liveWeightSum = 0;
  let liveWeightedChangeSum = 0;
  let liveConstituentCount = 0;
  let newestSourceTsMs: number | null = parseValidTimestampMs(indexData.lastUpdated);

  const constituents = indexData.constituents.map((c) => {
    const sym = c.symbol.toUpperCase();
    const tick = liveQuotesBySymbol[sym];
    let price = c.price;
    let changeAbs = c.changeAbs;
    let changePercent = c.changePercent;

    if (tick && tick.price > 0) {
      const nextChangeAbs = tick.changeAbs ?? c.changeAbs;
      const nextChangePct = tick.changePercent ?? c.changePercent;
      if (
        tick.price !== c.price ||
        nextChangeAbs !== c.changeAbs ||
        nextChangePct !== c.changePercent
      ) {
        touched = true;
        price = tick.price;
        changeAbs = nextChangeAbs;
        changePercent = nextChangePct;
      }
      if (tick.sourceTimestampMs !== null) {
        if (newestSourceTsMs === null || tick.sourceTimestampMs > newestSourceTsMs) {
          newestSourceTsMs = tick.sourceTimestampMs;
        }
      }
    }

    if (Number.isFinite(changePercent) && c.weight > 0 && price > 0) {
      liveWeightSum += c.weight;
      liveWeightedChangeSum += c.weight * changePercent;
      liveConstituentCount += 1;
    }

    return price === c.price && changeAbs === c.changeAbs && changePercent === c.changePercent
      ? c
      : { ...c, price, changeAbs, changePercent };
  });

  if (!touched) return indexData;

  const totalDeclaredWeight = indexData.constituents.reduce(
    (sum, c) => sum + (c.weight > 0 ? c.weight : 0),
    0
  );
  const coverageRatio = totalDeclaredWeight > 0 ? liveWeightSum / totalDeclaredWeight : 0;

  // Only recalculate index headline value when we have valid coverage (>= 50% of index weight)
  // and a valid base previous close.
  if (
    liveConstituentCount > 0 &&
    liveWeightSum > 0 &&
    coverageRatio >= 0.5 &&
    indexData.prevClose > 0
  ) {
    const weightedChangePct = Number((liveWeightedChangeSum / liveWeightSum).toFixed(2));
    const recomputedValue = Number(
      (indexData.prevClose * (1 + weightedChangePct / 100)).toFixed(2)
    );
    const recomputedAbs = Number((recomputedValue - indexData.prevClose).toFixed(2));

    return {
      ...indexData,
      value: recomputedValue,
      changeAbs: recomputedAbs,
      changePercent: weightedChangePct,
      lastUpdated:
        newestSourceTsMs !== null ? new Date(newestSourceTsMs).toISOString() : indexData.lastUpdated,
      loadedConstituentCount: constituents.length,
      constituents,
    };
  }

  return {
    ...indexData,
    lastUpdated:
      newestSourceTsMs !== null ? new Date(newestSourceTsMs).toISOString() : indexData.lastUpdated,
    constituents,
  };
}

/**
 * Merges a 60s REST `/api/index-data` response with current live WS state without allowing
 * an older REST response to overwrite newer streaming constituent quotes or derived index values.
 */
export function mergeRestIndexWithLiveState(
  restIndex: NorthManIndexData,
  currentIndex: NorthManIndexData | undefined,
  liveQuotesBySymbol: Record<string, LiveQuoteRecord>
): NorthManIndexData {
  const restTs = parseValidTimestampMs(restIndex.lastUpdated);
  const currentTs = currentIndex ? parseValidTimestampMs(currentIndex.lastUpdated) : null;
  const effectiveLiveQuotes: Record<string, LiveQuoteRecord> = {};

  const baseConstituents = restIndex.constituents.map((restC) => {
    const sym = restC.symbol.toUpperCase();
    const liveTick = liveQuotesBySymbol[sym];
    if (liveTick && isQuoteNewerOrEqual(restTs, liveTick)) {
      effectiveLiveQuotes[sym] = liveTick;
      return restC;
    }
    const prevC = currentIndex?.constituents.find((c) => c.symbol.toUpperCase() === sym);
    if (prevC && restTs !== null && currentTs !== null && currentTs > restTs) {
      return prevC;
    }
    return restC;
  });

  const baseIndex: NorthManIndexData =
    baseConstituents.every((c, idx) => c === restIndex.constituents[idx])
      ? restIndex
      : { ...restIndex, constituents: baseConstituents };

  return recalculateNorthManIndex(baseIndex, effectiveLiveQuotes);
}

export function lookupLiveQuote(
  store: CentralQuoteStoreMaps,
  opts: { instrumentKey?: string | null; isin?: string | null; symbol?: string | null }
): LiveQuoteRecord | null {
  if (opts.instrumentKey) {
    const found = store.byKey[opts.instrumentKey.trim()];
    if (found) return found;
  }
  if (opts.isin) {
    const found = store.byIsin[opts.isin.trim().toUpperCase()];
    if (found) return found;
  }
  if (opts.symbol) {
    const clean = opts.symbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
    const found = store.bySymbol[clean];
    if (found) return found;
  }
  return null;
}
