import type {
  ConnectionState,
  MarketDataProviderAdapter,
  MarketQuoteFreshness,
  NormalizedMarketQuote,
  ProviderHealthStatus,
  PublicProviderRegistryResponse,
} from '../../../src/types/marketData.ts';
import { securityMaster } from '../securityMaster.ts';
import { evaluateQuoteFreshness, getIndianMarketSessionIST } from './marketSession.ts';

/**
 * Adapter wrapping NorthMan's existing public delayed/snapshot Indian equity feed
 * (NSE/BSE official masters + Yahoo Finance batch quotes).
 * Strictly `visibility: 'public'`. Never consumes private Upstox quotes.
 */
export class YahooPublicDelayedAdapter implements MarketDataProviderAdapter {
  readonly providerId = 'public-yahoo-india';
  readonly providerName = 'Yahoo Finance Public Delayed Feed (NSE/BSE Masters)';
  readonly visibility = 'public' as const;

  private connectionState: ConnectionState = 'CONNECTED';
  private lastUpdatedAt: string | null = null;

  async initialize(): Promise<void> {
    await securityMaster.ensureInitialized();
    this.lastUpdatedAt = securityMaster.getTimestamps().quotesSyncedAt;
    this.connectionState = 'CONNECTED';
  }

  async subscribe(_instrumentKeys: string[]): Promise<{ subscribed: number; rejected: number }> {
    // Pull-based batch provider; subscription is handled per query page.
    return { subscribed: 0, rejected: 0 };
  }

  async unsubscribe(_instrumentKeys: string[]): Promise<void> {
    // No-op for HTTP batch provider
  }

  normalizeQuote(raw: unknown): NormalizedMarketQuote | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const symbol = typeof r.primarySymbol === 'string' ? r.primarySymbol : null;
    const isin = typeof r.isin === 'string' ? r.isin : null;
    if (!symbol) return null;

    const ltp = typeof r.price === 'number' && Number.isFinite(r.price) ? r.price : null;
    const previousClose =
      typeof r.previousClose === 'number' && Number.isFinite(r.previousClose) ? r.previousClose : null;
    const changeAbs =
      typeof r.changeAbs === 'number' && Number.isFinite(r.changeAbs)
        ? r.changeAbs
        : ltp !== null && previousClose !== null
          ? ltp - previousClose
          : null;
    const changePercent =
      typeof r.changePercent === 'number' && Number.isFinite(r.changePercent)
        ? r.changePercent
        : changeAbs !== null && previousClose !== null && previousClose > 0
          ? (changeAbs / previousClose) * 100
          : null;

    const quoteUpdatedAt = typeof r.quoteUpdatedAt === 'string' ? r.quoteUpdatedAt : null;
    const tsMs = quoteUpdatedAt ? Date.parse(quoteUpdatedAt) : null;
    const session = getIndianMarketSessionIST();

    return {
      instrumentKey: isin ? `PUBLIC:${isin}` : `PUBLIC:${symbol}`,
      northmanStockId: isin ?? symbol,
      symbol,
      companyName: typeof r.name === 'string' ? r.name : symbol,
      isin,
      exchange: typeof r.exchanges === 'string' ? r.exchanges : 'NSE',
      segment: typeof r.marketSegment === 'string' ? r.marketSegment : 'Mainboard',
      ltp,
      lastTradedTimeMs: Number.isFinite(tsMs ?? NaN) ? tsMs : null,
      lastTradedQuantity: null,
      previousClose,
      iep: null,
      ctsVwap: null,
      changeAbs,
      changePercent,
      feedTimestamp: quoteUpdatedAt,
      receiptTimestamp: new Date().toISOString(),
      sessionId: null,
      source: this.providerId,
      visibility: 'public',
      freshness: this.detectFreshness(
        Number.isFinite(tsMs ?? NaN) ? tsMs : null,
        session.isOpenRegular
      ),
      marketStatus: session.isOpenRegular ? 'NORMAL_OPEN' : 'NORMAL_CLOSE',
    };
  }

  getConnectionStatus(): ConnectionState {
    return this.connectionState;
  }

  getLastUpdateTimestamp(): string | null {
    return securityMaster.getTimestamps().yahooQuotesSyncedAt ?? this.lastUpdatedAt;
  }

  detectFreshness(sourceTimestampMs: number | null, isMarketOpen: boolean): MarketQuoteFreshness {
    return evaluateQuoteFreshness({
      sourceTimestampMs,
      isMarketOpen,
      isDelayedProvider: true,
      hasPrice: sourceTimestampMs !== null,
    });
  }

  async reconnect(): Promise<void> {
    await this.initialize();
  }

  getHealth(): ProviderHealthStatus {
    const timestamps = securityMaster.getTimestamps();
    const session = getIndianMarketSessionIST();
    return {
      providerId: this.providerId,
      providerName: this.providerName,
      visibility: 'public',
      configured: true,
      connectionState: this.connectionState,
      mode: 'batch-delayed-snapshot',
      feedFreshnessDefault: session.isOpenRegular ? 'DELAYED' : 'MARKET CLOSED',
      lastConnectedAt: timestamps.masterSyncedAt,
      lastMessageAt: timestamps.yahooQuotesSyncedAt,
      lastError: null,
      supportsStreaming: false,
      supportsBatchQuotes: true,
      notes:
        'Existing authorised public delayed/snapshot provider powering all public Terminal pages, search, indices, and heatmap.',
    };
  }

  async shutdown(): Promise<void> {
    this.connectionState = 'STOPPED';
  }
}

/**
 * Provider-independent registry maintaining strict separation between
 * public Terminal providers and private account-holder streams.
 */
export class MarketDataProviderRegistry {
  private adapters = new Map<string, MarketDataProviderAdapter>();

  register(adapter: MarketDataProviderAdapter): void {
    this.adapters.set(adapter.providerId, adapter);
  }

  getAdapter(providerId: string): MarketDataProviderAdapter | undefined {
    return this.adapters.get(providerId);
  }

  /**
   * Returns ONLY public providers. Private adapters (e.g. Upstox Analytics Token feed)
   * are intentionally excluded from public lookup paths.
   */
  getPublicAdapters(): MarketDataProviderAdapter[] {
    return Array.from(this.adapters.values()).filter((a) => a.visibility === 'public');
  }

  getPrivateAdapters(): MarketDataProviderAdapter[] {
    return Array.from(this.adapters.values()).filter((a) => a.visibility === 'private');
  }

  /**
   * Runtime guard proving a normalized quote belongs strictly to a public source.
   */
  assertPublicQuote(quote: NormalizedMarketQuote): NormalizedMarketQuote {
    if (quote.visibility !== 'public' || quote.source.toLowerCase().includes('upstox')) {
      throw new Error(
        `Public/private data isolation violation: attempted to expose private quote source "${quote.source}" through a public path.`
      );
    }
    return quote;
  }

  getPublicRegistrySummary(): PublicProviderRegistryResponse {
    return {
      generatedAt: new Date().toISOString(),
      publicProviders: this.getPublicAdapters().map((a) => a.getHealth()),
      futureAuthorisedProviderContract: {
        interfaceName: 'MarketDataProviderAdapter',
        requiredVisibility: 'public',
        requiredMethods: [
          'initialize()',
          'mapInstruments()',
          'subscribe(instrumentKeys)',
          'unsubscribe(instrumentKeys)',
          'normalizeQuote(raw)',
          'getConnectionStatus()',
          'getLastUpdateTimestamp()',
          'detectFreshness(sourceTimestampMs, isMarketOpen)',
          'reconnect()',
          'getHealth()',
          'shutdown()',
        ],
        freshnessStates: ['LIVE', 'DELAYED', 'STALE', 'MARKET CLOSED', 'UNAVAILABLE'],
        notes:
          'When an exchange-authorised real-time public vendor is licensed (e.g. NSE/BSE authorised data distributor), register an adapter implementing MarketDataProviderAdapter with visibility: "public" — no Terminal redesign required.',
      },
      isolationGuarantee:
        'Public Terminal endpoints overlay Upstox V3 LTPC quotes via liveQuoteOverlay for Indian equities (with Yahoo Finance fallback for uncovered symbols, charts, and fundamentals). Feed start/stop and manifest refresh controls remain strictly administrator-only.',
    };
  }
}

export const marketDataProviderRegistry = new MarketDataProviderRegistry();
marketDataProviderRegistry.register(new YahooPublicDelayedAdapter());
