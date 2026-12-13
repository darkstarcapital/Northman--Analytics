import type { DataFeedStatus } from './terminal.ts';
import type {
  CorporateActionItem,
  DataQualityEnvelope,
  FinancialStatementBlock,
  PeerComparisonRow,
  RatioCategoryBlock,
  RatioItem,
  ShareholdingProfile,
  StockChartPeriod,
  StockChartPoint,
} from './equity.ts';

// ---- FX & Dual-Currency Types ----

export type CurrencyDisplayPreference = 'both' | 'original' | 'inr';

export interface FxRateQuote {
  pair: string; // e.g. 'USD/INR'
  baseCurrency: string; // e.g. 'USD'
  quoteCurrency: 'INR';
  rate: number;
  previousRate: number | null;
  changePercent: number | null;
  referenceDate: string; // ISO or YYYY-MM-DD
  fetchedAt: string;
  source: string;
  status: DataFeedStatus | 'stale';
  delayNote: string;
}

export interface FxRatesSnapshot {
  baseQuote: 'INR';
  usdInr: FxRateQuote | null;
  ratesByCurrency: Record<string, FxRateQuote>;
  lastUpdated: string;
  quality: DataQualityEnvelope;
}

export interface HistoricalFxPoint {
  date: string; // YYYY-MM-DD
  rate: number;
}

// ---- Indian Index Explorer Types ----

export type IndianIndexCategory =
  | 'Broad Market'
  | 'Sectoral'
  | 'Thematic'
  | 'Strategy & Factor'
  | 'Volatility'
  | 'NorthMan Proprietary'
  | 'Fixed Income & Debt';

export type IndianIndexReturnType = 'Price Return' | 'Total Return (TRI)' | 'Volatility Index' | 'Composite Strategy';

export interface IndianIndexSummary {
  slug: string;
  symbol: string;
  name: string;
  exchange: 'NSE' | 'BSE' | 'NorthMan';
  category: IndianIndexCategory;
  returnType: IndianIndexReturnType;
  isEquityIndex: boolean;
  isNorthManProprietary?: boolean;
  northmanId?: 'defense' | 'bank' | 'it';
  constituentCount: number | null;
  constituentCsvAvailable: boolean;
  lastValue: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  week52High: number | null;
  week52Low: number | null;
  return1M: number | null;
  return1Y: number | null;
  cagr3Y: number | null;
  pe: number | null;
  pb: number | null;
  dividendYield: number | null;
  valuationSource: 'Official' | 'Calculated' | 'Unavailable';
  status: DataFeedStatus | 'unavailable';
  lastUpdated: string | null;
  description: string;
}

export interface IndianIndexDirectoryResponse {
  totalTracked: number;
  equityCount: number;
  fixedIncomeCount: number;
  liveQuotedCount: number;
  categories: { category: IndianIndexCategory; count: number }[];
  items: IndianIndexSummary[];
  lastUpdated: string;
  quality: DataQualityEnvelope;
}

export interface IndianIndexConstituentItem {
  symbol: string;
  name: string;
  industry: string;
  isin?: string;
  series?: string;
  weightPct: number | null;
  price: number | null;
  changePercent: number | null;
  marketCapCr: number | null;
  pe: number | null;
  inMaster: boolean;
}

export interface IndianIndexPerformanceStats {
  return1D: number | null;
  return1W: number | null;
  return1M: number | null;
  return3M: number | null;
  return6M: number | null;
  return1Y: number | null;
  cagr3Y: number | null;
  cagr5Y: number | null;
  volatilityAnnualizedPct: number | null;
  maxDrawdownPct: number | null;
  high52W: number | null;
  low52W: number | null;
}

export interface IndianIndexDetailResponse {
  summary: IndianIndexSummary;
  performance: IndianIndexPerformanceStats;
  chartPeriod: StockChartPeriod | '10Y';
  points: { time: string; close: number; open?: number; high?: number; low?: number }[];
  constituents: IndianIndexConstituentItem[];
  constituentsNote: string;
  methodology: {
    indexFamily: string;
    calculationBasis: string;
    weightingMethodology: string;
    rebalancingFrequency: string;
    baseDateAndValue: string;
    coverageNote: string;
    sourceAttribution: string;
  };
  quality: DataQualityEnvelope;
}

// ---- Global Markets & Equity Research Types ----

export type GlobalRegionId = 'us' | 'europe' | 'asia' | 'other';

export interface GlobalBenchmarkIndex {
  id: string;
  symbol: string;
  name: string;
  country: string;
  region: GlobalRegionId;
  currency: string;
  value: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  valueInr: number | null;
  marketOpen: boolean;
  sessionLabel: string;
  status: DataFeedStatus | 'unavailable';
  provider?: string;
  inceptionDate?: string;
  dayHigh?: number | null;
  dayLow?: number | null;
  week52High?: number | null;
  week52Low?: number | null;
  lastUpdated?: string | null;
  description?: string;
}

export interface GlobalIndexDetailResponse {
  summary: GlobalBenchmarkIndex & {
    yahooSymbol: string;
    methodologySummary: string;
    weightingMethod: string;
    rebalancingFrequency: string;
    constituentCountLabel: string;
  };
  performance: IndianIndexPerformanceStats;
  chartPeriod: StockChartPeriod | '10Y';
  points: { time: string; close: number; open?: number; high?: number; low?: number }[];
  constituentsNote: string;
  valuationNote: string;
  quality: DataQualityEnvelope;
}

export interface GlobalSecuritySummary {
  id: string; // canonical symbol e.g. 'AAPL', 'MSFT', 'ASML.AS', '7203.T'
  symbol: string;
  displayTicker: string;
  name: string;
  exchange: string;
  country: string;
  region: GlobalRegionId;
  currency: string;
  sector: string;
  industry: string;
  securityType: 'Ordinary Equity' | 'ADR';
  cik?: string;
  isin?: string;

  // Dual-currency values (native + indicative INR equivalent)
  price: number | null;
  priceInr: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  marketCap: number | null; // Raw unit in native currency (e.g. USD)
  marketCapInrCr: number | null;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  dividendYield: number | null;
  revenueGrowth: number | null;
  week52High: number | null;
  week52Low: number | null;
  volume: number | null;
  fxRateToInr: number | null;
  quoteStatus: DataFeedStatus | 'unquoted';
  quoteUpdatedAt: string | null;
}

export interface GlobalMarketsOverviewResponse {
  region: GlobalRegionId | 'all';
  fxSnapshot: FxRatesSnapshot;
  benchmarks: GlobalBenchmarkIndex[];
  featuredStocks: GlobalSecuritySummary[];
  topGainers: GlobalSecuritySummary[];
  topLosers: GlobalSecuritySummary[];
  universeStats: {
    totalSecurities: number;
    usSecListedCount: number;
    europeCount: number;
    asiaCount: number;
    otherInternationalCount: number;
  };
  lastUpdated: string;
  quality: DataQualityEnvelope;
}

export type GlobalSortField =
  | 'marketCap'
  | 'price'
  | 'changePercent'
  | 'pe'
  | 'symbol'
  | 'name';

export interface GlobalUniverseQuery {
  q?: string;
  region?: GlobalRegionId | 'all';
  country?: string;
  exchange?: string;
  sector?: string;
  securityType?: 'All' | 'Ordinary Equity' | 'ADR';
  minMarketCapB?: number;
  maxPe?: number;
  minDivYield?: number;
  minRoe?: number;
  sortBy?: GlobalSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface GlobalUniverseResponse {
  totalInUniverse: number;
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: GlobalSecuritySummary[];
  facets: {
    countries: string[];
    exchanges: string[];
    sectors: string[];
  };
  fxSnapshot: FxRatesSnapshot;
  quality: DataQualityEnvelope;
}

export interface GlobalStockChartPoint extends StockChartPoint {
  closeInr: number | null;
  fxRateAtDate: number | null;
}

export interface GlobalStockChartResponse {
  symbol: string;
  currency: string;
  period: StockChartPeriod | '10Y';
  benchmarkSymbol: string;
  benchmarkName: string;
  points: GlobalStockChartPoint[];
  fxCoverage: {
    available: boolean;
    source: string;
    originalReturnPct: number | null;
    inrReturnPct: number | null;
    fxImpactPct: number | null;
    startFxRate: number | null;
    endFxRate: number | null;
    note: string;
  };
  status: DataFeedStatus | 'unavailable';
  lastUpdated: string;
}

export interface SecFilingItem {
  accessionNumber: string;
  form: string;
  filingDate: string;
  reportDate: string | null;
  description: string;
  documentUrl: string;
}

export interface GlobalStockResearchProfile {
  security: GlobalSecuritySummary;
  fxQuote: FxRateQuote | null;
  companyProfile: {
    description: string | null;
    headquarters: string | null;
    country: string | null;
    website: string | null;
    fullTimeEmployees: number | null;
    sicDescription: string | null;
    fiscalYearEnd: string | null;
    isBankOrFinancial: boolean;
    quality: DataQualityEnvelope;
  };
  marketMetrics: {
    price: number | null;
    priceInr: number | null;
    changeAbs: number | null;
    changePercent: number | null;
    previousClose: number | null;
    open: number | null;
    dayHigh: number | null;
    dayLow: number | null;
    marketCap: number | null;
    marketCapInrCr: number | null;
    enterpriseValue: number | null;
    enterpriseValueInrCr: number | null;
    week52High: number | null;
    week52Low: number | null;
    volume: number | null;
    avgVolume: number | null;
    beta: number | null;
    epsTtm: number | null;
    bookValuePerShare: number | null;
    reportingCurrency: string;
    feedStatus: DataFeedStatus | 'unavailable';
    lastUpdated: string;
  };
  statements: {
    reportingCurrency: string;
    annualIncome: FinancialStatementBlock;
    quarterlyIncome: FinancialStatementBlock;
    annualBalance: FinancialStatementBlock;
    quarterlyBalance: FinancialStatementBlock;
    annualCashflow: FinancialStatementBlock;
    quarterlyCashflow: FinancialStatementBlock;
    dataSourceNote: string;
  };
  ratios: {
    isFinancialSector: boolean;
    groups: RatioCategoryBlock[];
    quality: DataQualityEnvelope;
  };
  valuation: {
    currentMultiples: RatioItem[];
    peerBenchmarks: {
      peerCount: number;
      medianPe: number | null;
      medianPb: number | null;
      medianDivYield: number | null;
      sectorName: string;
    };
    quality: DataQualityEnvelope;
  };
  ownership: ShareholdingProfile;
  corporateActions: {
    events: CorporateActionItem[];
    upcomingExDividendDate: string | null;
    upcomingDividendRate: number | null;
    quality: DataQualityEnvelope;
  };
  filings: {
    cik: string | null;
    items: SecFilingItem[];
    quality: DataQualityEnvelope;
  };
  peers: {
    sectorName: string;
    currency: string;
    rows: PeerComparisonRow[];
    quality: DataQualityEnvelope;
  };
}
