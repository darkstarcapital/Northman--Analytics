export type USExchangeCode = 'NASDAQ' | 'NYSE' | 'NYSE AMERICAN' | 'NYSE ARCA' | 'CBOE' | 'US OTC / SEC';

export type USSecurityType = 'Common Stock' | 'Share Class' | 'ADR' | 'ETF';

export type USListingStatus = 'Active' | 'Delisted';

export interface USSecurityRecord {
  ticker: string;
  displayTicker: string;
  companyName: string;
  exchange: USExchangeCode;
  securityType: USSecurityType;
  cusip: string | null;
  cik: string | null;
  isin: string | null;
  industry: string;
  sector: string;
  listingStatus: USListingStatus;
  tradable: boolean;
  country: string;
  primaryListing: string;
  isAdr: boolean;
  shareClassLabel: string | null;
  fractionalEligible: boolean;
  shortEligible: boolean;
  lastUpdated: string;
  // Live/cached market summary fields (never fabricated)
  price: number | null;
  prevClose: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  marketCap: number | null;
  volume: number | null;
  avgVolume: number | null;
  week52High: number | null;
  week52Low: number | null;
}

export type FeedFreshness = 'LIVE' | 'DELAYED' | 'STALE' | 'MARKET CLOSED' | 'DATA UNAVAILABLE' | 'HISTORICAL REPLAY';

export type MarketSessionPhase = 'PRE_MARKET' | 'REGULAR' | 'AFTER_HOURS' | 'CLOSED';

export interface MarketSessionInfo {
  phase: MarketSessionPhase;
  label: string;
  isOpenRegular: boolean;
  isExtendedHours: boolean;
  etTimeFormatted: string;
  istTimeFormatted: string;
  etDateStr: string;
  nextTransitionLabel: string;
  isHoliday: boolean;
  holidayName: string | null;
}

export interface PaperQuoteSnapshot {
  ticker: string;
  price: number | null;
  prevClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  bid: number | null;
  ask: number | null;
  bidSize: number | null;
  askSize: number | null;
  spread: number | null;
  spreadBps: number | null;
  volume: number | null;
  avgVolume: number | null;
  week52High: number | null;
  week52Low: number | null;
  marketCap: number | null;
  providerTimestamp: string | null;
  exchangeTimestamp: string | null;
  receiptTimestamp: string;
  dataSource: string;
  feedType: 'IEX-ONLY' | 'MASSIVE-EOD' | 'DELAYED-PUBLIC' | 'HISTORICAL-REPLAY' | 'UNAVAILABLE';
  freshness: FeedFreshness;
  nbboIsSimulated: boolean;
  disclaimer: string;
  providerDisagreementNote: string | null;
}

export type ChartTimeframe = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1D' | '1W' | '1M';

export interface OhlcvBar {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type IndicatorType = 'SMA' | 'EMA' | 'VWAP' | 'RSI' | 'MACD' | 'BOLLINGER' | 'ATR' | 'VOLUME';

export interface IndicatorConfig {
  id: string;
  type: IndicatorType;
  enabled: boolean;
  period: number;
  fastPeriod?: number;
  slowPeriod?: number;
  signalPeriod?: number;
  stdDev?: number;
  color: string;
}

export type DrawingToolType = 'trendline' | 'horizontal' | 'annotation';

export interface ChartDrawing {
  id: string;
  symbol: string;
  type: DrawingToolType;
  p1Time: number;
  p1Price: number;
  p2Time?: number;
  p2Price?: number;
  label?: string;
  color: string;
}

export interface ChartPreferences {
  chartStyle: 'candlestick' | 'line' | 'area';
  timeframe: ChartTimeframe;
  indicators: IndicatorConfig[];
  drawings: ChartDrawing[];
}

export type OrderSide = 'BUY' | 'SELL' | 'SHORT' | 'COVER';
export type OrderType = 'MARKET' | 'LIMIT' | 'STOP' | 'STOP_LIMIT' | 'TRAILING_STOP' | 'BRACKET' | 'OCO';
export type TimeInForce = 'DAY' | 'GTC';
export type OrderStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'EXPIRED';

export type ExecutionMode = 'LIVE_FEED' | 'HISTORICAL_REPLAY';

export interface PaperOrderRequest {
  accountId: string;
  ticker: string;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  limitPrice?: number | null;
  stopPrice?: number | null;
  trailAmount?: number | null;
  trailPercent?: number | null;
  takeProfitPrice?: number | null;
  stopLossPrice?: number | null;
  ocoLimitPrice?: number | null;
  ocoStopPrice?: number | null;
  timeInForce: TimeInForce;
  extendedHours?: boolean;
  executionMode?: ExecutionMode;
  replayBar?: OhlcvBar | null;
}

export interface PaperOrder {
  id: string;
  accountId: string;
  ticker: string;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  filledQuantity: number;
  remainingQuantity: number;
  avgFillPrice: number | null;
  limitPrice: number | null;
  stopPrice: number | null;
  trailAmount: number | null;
  trailPercent: number | null;
  trailAnchorPrice: number | null;
  takeProfitPrice: number | null;
  stopLossPrice: number | null;
  parentOrderId: string | null;
  ocoGroupId: string | null;
  timeInForce: TimeInForce;
  extendedHours: boolean;
  status: OrderStatus;
  rejectReason: string | null;
  executionNotes: string | null;
  submittedAt: string;
  updatedAt: string;
  filledAt: string | null;
}

export interface PaperFill {
  id: string;
  orderId: string;
  accountId: string;
  ticker: string;
  side: OrderSide;
  quantity: number;
  price: number;
  referenceBid: number | null;
  referenceAsk: number | null;
  slippageBps: number;
  spreadCost: number;
  realisedPnl: number | null;
  feedSource: string;
  executionMode: ExecutionMode;
  notes: string;
  executedAt: string;
}

export interface PaperTaxLot {
  id: string;
  accountId: string;
  ticker: string;
  side: 'LONG' | 'SHORT';
  quantityOpen: number;
  entryPrice: number;
  stopLossPrice: number | null;
  takeProfitPrice: number | null;
  openedAt: string;
}

export interface PaperPosition {
  ticker: string;
  companyName: string;
  exchange: string;
  sector: string;
  side: 'LONG' | 'SHORT';
  quantity: number;
  avgEntryPrice: number;
  currentPrice: number | null;
  marketValue: number;
  costBasis: number;
  unrealisedPnl: number;
  returnPercent: number;
  stopLossPrice: number | null;
  takeProfitPrice: number | null;
  weightPercent: number;
}

export type AccountType = 'CASH' | 'MARGIN';

export interface PaperAccount {
  id: string;
  name: string;
  accountType: AccountType;
  initialCapital: number;
  cashBalance: number;
  shortProceeds: number;
  shortSellingEnabled: boolean;
  extendedHoursEnabled: boolean;
  fractionalEnabled: boolean;
  slippageBpsBase: number;
  borrowRateAnnual: number;
  initialMarginRatio: number;
  maintenanceMarginRatio: number;
  resetCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaperAccountMetrics {
  netLiquidationValue: number;
  virtualCash: number;
  buyingPower: number;
  longMarketValue: number;
  shortMarketValue: number;
  totalMarketValue: number;
  dailyPnl: number;
  totalPnl: number;
  realisedPnl: number;
  unrealisedPnl: number;
  totalReturnPercent: number;
  openPositionsCount: number;
  availableFunds: number;
  marginRequired: number;
  maintenanceMarginRequired: number;
  marginUtilizationPercent: number;
  marginCallWarning: boolean;
  liquidationWarning: boolean;
}

export type LedgerEntryType =
  | 'ACCOUNT_INIT'
  | 'ACCOUNT_RESET'
  | 'TRADE_BUY'
  | 'TRADE_SELL'
  | 'SHORT_SALE'
  | 'BUY_TO_COVER'
  | 'DIVIDEND'
  | 'SPLIT_ADJUSTMENT'
  | 'BORROW_FEE';

export interface LedgerEntry {
  id: string;
  accountId: string;
  type: LedgerEntryType;
  ticker: string | null;
  amountCash: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export interface CorporateActionEvent {
  id: string;
  accountId: string;
  ticker: string;
  actionType: 'SPLIT' | 'REVERSE_SPLIT' | 'CASH_DIVIDEND' | 'SPECIAL_DIVIDEND' | 'MERGER' | 'SYMBOL_CHANGE' | 'DELISTING';
  exDate: string;
  payDate: string | null;
  ratioOrAmount: number;
  cashCredit: number;
  sharesDelta: number;
  description: string;
  appliedAt: string;
}

export interface JournalEntry {
  id: string;
  accountId: string;
  fillId: string | null;
  ticker: string;
  side: OrderSide | null;
  strategy: string;
  rationale: string;
  entryStrategy: string;
  exitStrategy: string;
  intendedRiskUsd: number | null;
  actualOutcomeUsd: number | null;
  lessonsLearned: string;
  notes: string;
  orderType: OrderType | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaperWatchlist {
  id: string;
  accountId: string;
  name: string;
  isDefault: boolean;
  tickers: string[];
  favorites: string[];
}

export type AlertCondition = 'ABOVE' | 'BELOW' | 'PCT_CHANGE_UP' | 'PCT_CHANGE_DOWN' | 'DAY_HIGH' | 'DAY_LOW';

export interface PriceAlert {
  id: string;
  accountId: string;
  ticker: string;
  condition: AlertCondition;
  threshold: number;
  active: boolean;
  triggeredAt: string | null;
  triggeredPrice: number | null;
  message: string | null;
  createdAt: string;
}

export interface PaperPortfolioAnalytics {
  totalReturnPercent: number;
  dailyReturnPercent: number;
  cumulativeReturnUsd: number;
  realisedPnl: number;
  unrealisedPnl: number;
  bestTradePnl: number | null;
  worstTradePnl: number | null;
  maxDrawdownPercent: number;
  annualizedVolatilityPercent: number | null;
  concentrationHhi: number;
  largestHolding: { ticker: string; weightPercent: number; marketValue: number } | null;
  largestLossTrade: { ticker: string; pnl: number; executedAt: string } | null;
  riskRewardRatio: number | null;
  sectorExposure: Array<{ sector: string; marketValue: number; weightPercent: number }>;
  positionExposure: Array<{ ticker: string; side: 'LONG' | 'SHORT'; marketValue: number; weightPercent: number }>;
  equityCurve: Array<{ time: string; equity: number; cash: number }>;
  tradingStats: {
    totalTrades: number;
    closingTrades: number;
    winningTrades: number;
    losingTrades: number;
    winRatePercent: number | null;
    avgProfit: number | null;
    avgLoss: number | null;
    profitFactor: number | null;
    avgHoldingHours: number | null;
    consecutiveWins: number;
    consecutiveLosses: number;
  };
}

export interface PaperWorkspaceSnapshot {
  account: PaperAccount;
  accounts: PaperAccount[];
  metrics: PaperAccountMetrics;
  orders: PaperOrder[];
  fills: PaperFill[];
  positions: PaperPosition[];
  lots: PaperTaxLot[];
  ledger: LedgerEntry[];
  corporateActions: CorporateActionEvent[];
  journal: JournalEntry[];
  watchlists: PaperWatchlist[];
  alerts: PriceAlert[];
  analytics: PaperPortfolioAnalytics;
  session: MarketSessionInfo;
  providerStatus: {
    alpacaConfigured: boolean;
    alpacaFeed: 'IEX-ONLY' | 'NOT_CONFIGURED';
    massiveConfigured: boolean;
    massiveFeed: 'MASSIVE-BASIC-EOD' | 'NOT_CONFIGURED';
    secEdgarStatus: 'ACTIVE';
    publicDelayedStatus: 'ACTIVE';
    budgetMode: 'STRICT_ZERO_PAID';
  };
}
