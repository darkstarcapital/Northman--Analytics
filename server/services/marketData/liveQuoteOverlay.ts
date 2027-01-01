import type { IndianEquitySummary } from '../../../src/types/equity.ts';
import type { ConnectionState, NormalizedMarketQuote } from '../../../src/types/marketData.ts';
import type { DataFeedStatus } from '../../../src/types/terminal.ts';

export interface LiveFeedSummary {
  connectionState: ConnectionState;
  cacheSize: number;
  hasFreshLiveTicks: boolean;
  marketOpenIST: boolean;
  latestTimestamp: string | null;
}

export interface LiveQuoteProviderBridge {
  getQuoteForStock: (opts: {
    isin?: string | null;
    symbol?: string | null;
  }) => NormalizedMarketQuote | null;
  getFeedSummary: () => LiveFeedSummary;
}

let activeProvider: LiveQuoteProviderBridge | null = null;

/**
 * Registers the live Upstox V3 quote provider into a cycle-free bridge consumed by
 * securityMaster, equityResearchService, heatmapService, unifiedSearchService, and server.ts.
 */
export function registerLiveQuoteProvider(provider: LiveQuoteProviderBridge): void {
  activeProvider = provider;
}

export function getLiveQuoteForStock(opts: {
  isin?: string | null;
  symbol?: string | null;
}): NormalizedMarketQuote | null {
  return activeProvider?.getQuoteForStock(opts) ?? null;
}

export function getLiveFeedSummary(): LiveFeedSummary {
  if (!activeProvider) {
    return {
      connectionState: 'DISCONNECTED',
      cacheSize: 0,
      hasFreshLiveTicks: false,
      marketOpenIST: false,
      latestTimestamp: null,
    };
  }
  return activeProvider.getFeedSummary();
}

function mapFreshnessToFeedStatus(
  quote: NormalizedMarketQuote,
  marketOpenIST: boolean
): DataFeedStatus {
  if (quote.freshness === 'LIVE') return 'live';
  if (quote.freshness === 'MARKET CLOSED' || !marketOpenIST) return 'closed';
  if (quote.freshness === 'DELAYED') return 'delayed';
  if (quote.freshness === 'STALE') return marketOpenIST ? 'delayed' : 'closed';
  return 'snapshot';
}

function parseSourceTimestampMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * Returns a non-mutating copy of an IndianEquitySummary overlaid with Upstox Market Data Feed V3
 * price fields (`price`, `previousClose`, `changeAbs`, `changePercent`, `quoteUpdatedAt`, `quoteStatus`).
 * Enforces monotonic source-timestamp priority so older quotes never overwrite newer observations.
 * Fundamentals (`marketCapCr`, `pe`, `pb`, `roe`, `roce`, etc.) remain intact.
 */
export function overlayLiveQuoteOnEquity(rec: IndianEquitySummary): IndianEquitySummary {
  if (!activeProvider) return rec;
  const quote = activeProvider.getQuoteForStock({
    isin: rec.isin,
    symbol: rec.nseSymbol ?? rec.primarySymbol,
  });
  if (!quote || quote.ltp === null) return rec;

  const incomingSourceMs =
    quote.lastTradedTimeMs && quote.lastTradedTimeMs > 0
      ? quote.lastTradedTimeMs
      : parseSourceTimestampMs(quote.feedTimestamp);
  const existingSourceMs = parseSourceTimestampMs(rec.quoteUpdatedAt);

  // Monotonic guard: preserve newer source observation if incoming is strictly older
  if (
    rec.price !== null &&
    existingSourceMs !== null &&
    incomingSourceMs !== null &&
    incomingSourceMs < existingSourceMs
  ) {
    return rec;
  }
  // Conservative rule: missing source timestamp cannot overwrite a timestamped existing price
  if (rec.price !== null && existingSourceMs !== null && incomingSourceMs === null) {
    return rec;
  }

  const summary = activeProvider.getFeedSummary();
  const price = Number(quote.ltp.toFixed(2));
  const previousClose =
    quote.previousClose !== null && quote.previousClose > 0
      ? Number(quote.previousClose.toFixed(2))
      : rec.previousClose;
  const changeAbs =
    quote.changeAbs !== null
      ? Number(quote.changeAbs.toFixed(2))
      : previousClose !== null
        ? Number((price - previousClose).toFixed(2))
        : rec.changeAbs;
  const changePercent =
    quote.changePercent !== null
      ? Number(quote.changePercent.toFixed(2))
      : changeAbs !== null && previousClose !== null && previousClose > 0
        ? Number(((changeAbs / previousClose) * 100).toFixed(2))
        : rec.changePercent;

  // Never substitute backend receipt time as source trade time
  const sourceTs =
    incomingSourceMs !== null
      ? new Date(incomingSourceMs).toISOString()
      : rec.quoteUpdatedAt;

  return {
    ...rec,
    price,
    previousClose,
    changeAbs,
    changePercent,
    quoteUpdatedAt: sourceTs,
    quoteStatus: mapFreshnessToFeedStatus(quote, summary.marketOpenIST),
  };
}

export function overlayLiveQuotesOnList(records: IndianEquitySummary[]): IndianEquitySummary[] {
  if (!activeProvider) return records;
  const summary = activeProvider.getFeedSummary();
  if (summary.cacheSize === 0) return records;
  return records.map(overlayLiveQuoteOnEquity);
}
