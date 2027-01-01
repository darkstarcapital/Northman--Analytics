/**
 * Shared Market Data Provider Abstraction & Private Upstox Feed V3 Types.
 *
 * Isolation guarantee:
 * - Public Terminal routes must ONLY read from providers with `visibility === 'public'`.
 * - Upstox private LTPC feed uses `visibility === 'private'` and `source === 'upstox-v3-ltpc'`.
 * - Never blend or substitute a private quote into a public response.
 */

export type MarketQuoteFreshness =
  | 'LIVE'
  | 'DELAYED'
  | 'STALE'
  | 'MARKET CLOSED'
  | 'UNAVAILABLE';

export type ProviderVisibility = 'public' | 'private';

export type ConnectionState =
  | 'NOT_CONFIGURED'
  | 'DISCONNECTED'
  | 'AUTHENTICATING'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'AUTH_FAILED'
  | 'ERROR'
  | 'STOPPED';

export type MappingConfidence =
  | 'exact_isin'
  | 'verified_symbol'
  | 'name_fallback'
  | 'manual_review'
  | 'unmapped';

export type InstrumentDiffKind = 'new' | 'renamed' | 'suspended' | 'removed';

export type AllocationTier =
  | 'NIFTY_50'
  | 'NIFTY_NEXT_50'
  | 'NIFTY_100'
  | 'NIFTY_200'
  | 'NIFTY_500'
  | 'LIQUIDITY_RANKED'
  | 'UNIVERSE_FALLBACK';

/**
 * Canonical normalized market quote contract preserving full numeric precision.
 * Absent optional fields MUST remain `null` (never coerced to `0`).
 */
export interface NormalizedMarketQuote {
  instrumentKey: string;
  northmanStockId: string;
  symbol: string;
  companyName: string;
  isin: string | null;
  exchange: string;
  segment: string;
  /** Exact unrounded last traded price */
  ltp: number | null;
  /** Last traded time epoch ms (from exchange/feed when available) */
  lastTradedTimeMs: number | null;
  /** Last traded quantity */
  lastTradedQuantity: number | null;
  /** Previous session closing price (exact, unrounded) */
  previousClose: number | null;
  /** Indicative Equilibrium Price during pre-open / closing auction sessions only */
  iep: number | null;
  /** Continuous Trading Session VWAP (last 30 min, EQ/INDEX expiry settlement only) */
  ctsVwap: number | null;
  /** Computed change (ltp - previousClose) when both are present */
  changeAbs: number | null;
  /** Computed percentage change when previousClose > 0 */
  changePercent: number | null;
  /** ISO timestamp from upstream feed message (currentTs) */
  feedTimestamp: string | null;
  /** ISO timestamp when backend received the frame */
  receiptTimestamp: string;
  /** Session identifier of the upstream feed connection */
  sessionId: string | null;
  /** Provider source identifier */
  source: string;
  /** Strict visibility scope */
  visibility: ProviderVisibility;
  /** Computed freshness state based on real timestamps + market session */
  freshness: MarketQuoteFreshness;
  /** Optional provider market status code (e.g. NORMAL_OPEN, NORMAL_CLOSE) */
  marketStatus?: string | null;
}

export interface UpstoxInstrumentRaw {
  segment?: string;
  name?: string;
  exchange?: string;
  isin?: string;
  instrument_type?: string;
  instrument_key?: string;
  exchange_token?: string;
  trading_symbol?: string;
  lot_size?: number;
  security_type?: string;
  tick_size?: number;
  short_name?: string;
}

export interface UpstoxInstrumentMapping {
  northmanStockId: string;
  isin: string;
  tradingSymbol: string;
  companyName: string;
  instrumentKey: string;
  exchange: string;
  segment: string;
  instrumentStatus: 'active' | 'suspended' | 'excluded';
  mappingConfidence: MappingConfidence;
  lastVerifiedAt: string;
  reviewReason?: string;
  avgDailyTradedValue?: number | null;
}

export interface MappingDiffEntry {
  kind: InstrumentDiffKind;
  isin: string;
  instrumentKey?: string;
  tradingSymbol: string;
  previousValue?: string;
  currentValue?: string;
  detectedAt: string;
}

export interface SubscriptionManifestEntry {
  northmanStockId: string;
  instrumentKey: string;
  isin: string;
  tradingSymbol: string;
  companyName: string;
  exchange: string;
  segment: string;
  tier: AllocationTier;
  tierRank: number;
  liquidityValue: number | null;
  selectionReason: string;
  mappingConfidence: MappingConfidence;
}

export interface AllocationReport {
  manifestVersion: string;
  generatedAt: string;
  feedMode: 'ltpc';
  maxAllowedSubscriptions: number;
  totalNorthManStocks: number;
  eligibleUpstoxInstruments: number;
  mappedInstruments: number;
  selectedSubscriptions: number;
  remainingInstruments: number;
  mappingFailures: number;
  suspendedInstruments: number;
  duplicateInstruments: number;
  manualReviewInstruments: number;
  tierCounts: Record<AllocationTier, number>;
  fallbackSelectionCount: number;
  fallbackDisclosure: string;
  sourceUrl: string;
}

export interface MappingAuditSummary {
  generatedAt: string;
  sourceUrl: string;
  totalRawInstruments: number;
  eligibleEquityInstruments: number;
  excludedNonEquityInstruments: number;
  mappedByExactIsin: number;
  mappedByVerifiedSymbol: number;
  mappedByNameFallback: number;
  manualReviewCount: number;
  unmappedCount: number;
  suspendedCount: number;
  duplicateCount: number;
  diffs: {
    newCount: number;
    renamedCount: number;
    suspendedCount: number;
    removedCount: number;
    sample: MappingDiffEntry[];
  };
  manualReviewSample: Array<{
    northmanStockId: string;
    isin: string;
    tradingSymbol: string;
    companyName: string;
    reason: string;
  }>;
}

export interface FeedDiagnosticEvent {
  id: number;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  code: string;
  message: string;
}

export interface UpstoxMarketStatusSummary {
  segmentStatus: Record<string, string>;
  casMarketStatus: Record<string, { status: string; updatedTime: number | null }>;
  preOpenSessionStatus: Record<string, { status: string; updatedTime: number | null }>;
  expiringIndexStatus: Record<string, { status: string; updatedTime: number | null }>;
  updatedAt: string | null;
}

export interface ProviderHealthStatus {
  providerId: string;
  providerName: string;
  visibility: ProviderVisibility;
  configured: boolean;
  connectionState: ConnectionState;
  mode: string;
  feedFreshnessDefault: MarketQuoteFreshness;
  lastConnectedAt: string | null;
  lastMessageAt: string | null;
  lastError: string | null;
  supportsStreaming: boolean;
  supportsBatchQuotes: boolean;
  notes: string;
}

/**
 * Provider-independent market-data adapter contract.
 * Implemented by existing public providers (Yahoo delayed/snapshot) and
 * private Upstox V3 LTPC, and serves as the blueprint for a future
 * exchange-authorised real-time public provider.
 */
export interface MarketDataProviderAdapter {
  readonly providerId: string;
  readonly providerName: string;
  readonly visibility: ProviderVisibility;
  initialize(): Promise<void>;
  mapInstruments?(): Promise<{ mapped: number; unmapped: number }>;
  subscribe(instrumentKeys: string[]): Promise<{ subscribed: number; rejected: number }>;
  unsubscribe(instrumentKeys: string[]): Promise<void>;
  normalizeQuote(raw: unknown): NormalizedMarketQuote | null;
  getConnectionStatus(): ConnectionState;
  getLastUpdateTimestamp(): string | null;
  detectFreshness(sourceTimestampMs: number | null, isMarketOpen: boolean): MarketQuoteFreshness;
  reconnect(): Promise<void>;
  getHealth(): ProviderHealthStatus;
  shutdown(): Promise<void>;
}

export interface UpstoxFeedDiagnosticsSnapshot {
  tokenConfigured: boolean;
  autoConnectEnabled: boolean;
  leaderLockHeld: boolean;
  leaderInstanceId: string;
  sessionId: string | null;
  connectionState: ConnectionState;
  feedMode: 'ltpc';
  maxSubscriptions: number;
  lastConnectedAt: string | null;
  uptimeSeconds: number;
  subscriptionStats: {
    totalAvailableEquities: number;
    mappedInstruments: number;
    selectedSubscriptions: number;
    activeSubscriptions: number;
    unmappedInstruments: number;
    subscriptionFailures: number;
    manifestGeneratedAt: string | null;
  };
  metrics: {
    messagesReceived: number;
    initialSnapshotsReceived: number;
    liveUpdatesReceived: number;
    marketInfoMessagesReceived: number;
    instrumentsReceivingUpdates: number;
    latestMarketDataTimestamp: string | null;
    backendProcessingLatencyMsAvg: number | null;
    backendProcessingLatencyMsLast: number | null;
    lastMessageReceivedAt: string | null;
    reconnectAttempts: number;
    invalidMessages: number;
    droppedBackpressureFrames: number;
    feedErrors: number;
    lastErrorSafe: string | null;
    queueDepth: number;
    cacheSize: number;
    broadcastQuotesEmitted?: number;
    pendingBroadcastKeys?: number;
  };
  marketInfo: UpstoxMarketStatusSummary | null;
  indianMarketOpenIST: boolean;
  recentEvents: FeedDiagnosticEvent[];
  isolationNotice: string;
}

export interface UpstoxPrivateQuotesResponse {
  totalCached: number;
  totalMatching: number;
  indianMarketOpenIST: boolean;
  marketStatusLabel: MarketQuoteFreshness;
  generatedAt: string;
  items: NormalizedMarketQuote[];
}

export interface PublicProviderRegistryResponse {
  generatedAt: string;
  publicProviders: ProviderHealthStatus[];
  futureAuthorisedProviderContract: {
    interfaceName: string;
    requiredVisibility: 'public';
    requiredMethods: string[];
    freshnessStates: MarketQuoteFreshness[];
    notes: string;
  };
  isolationGuarantee: string;
}
