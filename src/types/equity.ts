import type { DataFeedStatus, IndexId, SeriesPoint } from './terminal.ts';

export type DataQualityStatus =
  | 'Available'
  | 'Estimated'
  | 'Not applicable'
  | 'Insufficient data'
  | 'Stale data';

export interface DataQualityEnvelope {
  source: string;
  reportingPeriod: string;
  lastUpdated: string;
  frequency: 'Real-Time / Intraday' | 'Daily' | 'Quarterly' | 'Annual' | 'Event-Driven' | 'Periodic Master Sync';
  unit: string;
  status: DataQualityStatus;
  note?: string;
}

export type MarketSegment = 'Mainboard' | 'SME';
export type ExchangeCoverage = 'NSE' | 'BSE' | 'Both';
export type ListingStatus = 'Active' | 'Surveillance' | 'Suspended' | 'Delisted';
export type MarketCapCategory = 'Large Cap' | 'Mid Cap' | 'Small Cap' | 'Micro Cap' | 'Unclassified';

export interface IndustryClassification {
  macroSector: string;
  sector: string;
  industry: string;
  basicIndustry: string;
  slug: string;
}

export interface IndianEquitySummary {
  isin: string;
  name: string;
  primarySymbol: string;
  nseSymbol?: string;
  nseSeries?: string;
  bseCode?: string;
  bseSymbol?: string;
  bseGroup?: string;
  exchanges: ExchangeCoverage;
  marketSegment: MarketSegment;
  securityType: 'Ordinary Equity';
  listingStatus: ListingStatus;
  listingDate?: string;
  faceValue?: number | null;
  yahooTicker: string;
  northmanIndexId?: IndexId;

  // Classification
  macroSector: string;
  sector: string;
  industry: string;
  basicIndustry: string;
  industrySlug: string;
  marketCapCategory: MarketCapCategory;

  // Live / Enriched Market Fields (null when not yet quoted — NEVER zero-filled)
  price: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  previousClose: number | null;
  marketCapCr: number | null;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  roce: number | null;
  debtToEquity: number | null;
  dividendYield: number | null;
  revenueGrowth: number | null;
  profitGrowth: number | null;
  week52High: number | null;
  week52Low: number | null;
  volume: number | null;
  quoteStatus: DataFeedStatus | 'unquoted';
  quoteUpdatedAt: string | null;
}

export type StockSortField =
  | 'name'
  | 'primarySymbol'
  | 'exchange'
  | 'industry'
  | 'price'
  | 'changePercent'
  | 'marketCapCr'
  | 'pe'
  | 'pb'
  | 'volume';

export interface StockUniverseQuery {
  q?: string;
  exchange?: 'All' | 'NSE' | 'BSE' | 'Both';
  segment?: 'All' | 'Mainboard' | 'SME';
  macroSector?: string;
  sector?: string;
  industry?: string;
  mcapCategory?: 'All' | 'Large Cap' | 'Mid Cap' | 'Small Cap' | 'Micro Cap';
  movement?: 'All' | 'Gainers' | 'Losers';
  minPrice?: number;
  maxPrice?: number;
  maxPe?: number;
  maxPb?: number;
  minRoe?: number;
  maxDebtToEquity?: number;
  minDivYield?: number;
  minRevGrowth?: number;
  status?: 'ActiveOnly' | 'All';
  sortBy?: StockSortField;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface StockUniverseResponse {
  totalInUniverse: number;
  totalMatching: number;
  nseCount: number;
  bseCount: number;
  bothCount: number;
  smeCount: number;
  enrichedCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: IndianEquitySummary[];
  facets: {
    macroSectors: string[];
    sectors: string[];
    industries: string[];
  };
  masterSyncedAt: string;
  quotesSyncedAt: string | null;
  quality: DataQualityEnvelope;
}

export interface IndianBenchmarkQuote {
  id: string;
  symbol: string;
  name: string;
  category: 'Headline' | 'Broader' | 'Sector';
  price: number;
  changeAbs: number;
  changePercent: number;
  dayHigh: number | null;
  dayLow: number | null;
  week52High: number | null;
  week52Low: number | null;
  status: DataFeedStatus;
}

export interface SectorPerformanceEntry {
  macroSector: string;
  sector: string;
  slug: string;
  benchmarkSymbol?: string;
  benchmarkName?: string;
  changePercent: number | null;
  totalListedCount: number;
  quotedCount: number;
  aggregateMarketCapCr: number | null;
  topPerformer: { symbol: string; name: string; changePercent: number } | null;
  worstPerformer: { symbol: string; name: string; changePercent: number } | null;
}

export interface IndianMarketOverviewData {
  marketOpenIndia: boolean;
  feedStatus: DataFeedStatus;
  lastUpdated: string;
  masterSyncedAt: string;
  universeStats: {
    totalListedCompanies: number;
    nseListedCount: number;
    bseListedCount: number;
    dualListedCount: number;
    mainboardCount: number;
    smeCount: number;
    surveillanceCount: number;
    quotedSampleCount: number;
    trackedMarketCapCr: number | null;
  };
  headlineIndices: IndianBenchmarkQuote[];
  broaderIndices: IndianBenchmarkQuote[];
  sectorIndices: IndianBenchmarkQuote[];
  breadth: {
    advances: number;
    declines: number;
    unchanged: number;
    evaluatedCount: number;
    advanceRatio: number;
  };
  topGainers: IndianEquitySummary[];
  topLosers: IndianEquitySummary[];
  mostActive: IndianEquitySummary[];
  sectorPerformance: SectorPerformanceEntry[];
  quality: DataQualityEnvelope;
}

export interface IndustryHierarchyNode {
  macroSector: string;
  sector: string;
  industry: string;
  basicIndustries: string[];
  slug: string;
  listedCount: number;
  quotedCount: number;
  aggregateMarketCapCr: number | null;
  changePercent: number | null;
  topPerformer: { symbol: string; name: string; changePercent: number } | null;
  worstPerformer: { symbol: string; name: string; changePercent: number } | null;
}

export interface IndustryExplorerResponse {
  totalMacroSectors: number;
  totalSectors: number;
  totalIndustries: number;
  totalListedCompanies: number;
  macroSectors: {
    name: string;
    listedCount: number;
    sectorCount: number;
    industryCount: number;
    aggregateMarketCapCr: number | null;
    changePercent: number | null;
  }[];
  industries: IndustryHierarchyNode[];
  quality: DataQualityEnvelope;
}

export interface IndustryDetailResponse {
  industry: IndustryHierarchyNode;
  benchmarkSymbol?: string;
  benchmarkName?: string;
  performanceSeries: SeriesPoint[];
  gainers: IndianEquitySummary[];
  losers: IndianEquitySummary[];
  constituents: IndianEquitySummary[];
  fundamentalAggregates: {
    medianPe: number | null;
    medianPb: number | null;
    medianRoe: number | null;
    totalMarketCapCr: number | null;
    listedCompanies: number;
    quotedCompanies: number;
  };
  sectorMetricsNote: string;
  quality: DataQualityEnvelope;
}

// ---- Individual Stock Fundamental Research Profile ----

export type StockChartPeriod = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | '3Y' | '5Y' | 'ALL';

export interface StockChartPoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  benchmarkClose?: number;
}

export interface StockChartResponse {
  symbol: string;
  period: StockChartPeriod;
  benchmarkSymbol: string;
  benchmarkName: string;
  points: StockChartPoint[];
  status: DataFeedStatus | 'unavailable';
  lastUpdated: string;
}

export interface FinancialLineItem {
  key: string;
  label: string;
  unit: 'INR Cr' | 'INR' | '%';
  valuesByPeriod: Record<string, number | null>;
  isHighlighted?: boolean;
}

export interface FinancialStatementBlock {
  statementType: 'income' | 'balance' | 'cashflow';
  title: string;
  frequency: 'Annual' | 'Quarterly';
  basis: 'Consolidated' | 'Standalone';
  periods: string[]; // e.g. ['2026-03-31', '2025-03-31', ...]
  rows: FinancialLineItem[];
  quality: DataQualityEnvelope;
}

export interface RatioItem {
  key: string;
  label: string;
  value: number | null;
  formatted: string;
  unit: string;
  status: DataQualityStatus;
  methodology: string;
}

export interface RatioCategoryBlock {
  category:
    | 'Profitability'
    | 'Valuation'
    | 'Leverage & Solvency'
    | 'Liquidity'
    | 'Efficiency';
  items: RatioItem[];
}

export interface InstitutionalHolderRow {
  organization: string;
  pctHeld: number | null;
  shares: number | null;
  reportDate: string | null;
  pctChange: number | null;
}

export interface ShareholdingProfile {
  promoterPct: number | null;
  institutionsPct: number | null;
  institutionsFloatPct: number | null;
  institutionsCount: number | null;
  publicAndOtherPct: number | null;
  topInstitutions: InstitutionalHolderRow[];
  topMutualFunds: InstitutionalHolderRow[];
  historicalAvailabilityNote: string;
  pledgeAvailabilityNote: string;
  quality: DataQualityEnvelope;
}

export interface PeerComparisonRow {
  symbol: string;
  isin: string;
  name: string;
  industry: string;
  marketCapCr: number | null;
  revenueCr: number | null;
  revenueGrowthPct: number | null;
  ebitdaMarginPct: number | null;
  netMarginPct: number | null;
  roePct: number | null;
  rocePct: number | null;
  debtToEquity: number | null;
  pe: number | null;
  pb: number | null;
}

export interface CorporateActionItem {
  id: string;
  type: 'Dividend' | 'Stock Split' | 'Bonus' | 'Rights' | 'Buyback' | 'Results / Filing';
  exDate: string;
  description: string;
  valueText: string;
  source: string;
}

export interface IndustryOperatingMetric {
  label: string;
  value: string;
  classification: 'Reported' | 'Derived' | 'Unavailable';
  period?: string;
  note: string;
}

export interface StockResearchProfile {
  security: IndianEquitySummary;
  companyProfile: {
    description: string | null;
    activities: string[];
    segments: string[];
    headquarters: string | null;
    website: string | null;
    fullTimeEmployees: number | null;
    incorporationOrListing: string | null;
    isBankOrFinancial: boolean;
    quality: DataQualityEnvelope;
  };
  marketMetrics: {
    price: number | null;
    changeAbs: number | null;
    changePercent: number | null;
    previousClose: number | null;
    open: number | null;
    dayHigh: number | null;
    dayLow: number | null;
    marketCapCr: number | null;
    enterpriseValueCr: number | null;
    week52High: number | null;
    week52Low: number | null;
    volume: number | null;
    avgVolume: number | null;
    beta: number | null;
    epsTtm: number | null;
    bookValuePerShare: number | null;
    feedStatus: DataFeedStatus | 'unavailable';
    lastUpdated: string;
  };
  statements: {
    consolidatedAnnualIncome: FinancialStatementBlock;
    consolidatedQuarterlyIncome: FinancialStatementBlock;
    consolidatedAnnualBalance: FinancialStatementBlock;
    consolidatedQuarterlyBalance: FinancialStatementBlock;
    consolidatedAnnualCashflow: FinancialStatementBlock;
    consolidatedQuarterlyCashflow: FinancialStatementBlock;
    standaloneAvailabilityNote: string;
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
      industryName: string;
    };
    historicalRangeNote: string;
    quality: DataQualityEnvelope;
  };
  shareholding: ShareholdingProfile;
  peers: {
    industryName: string;
    rows: PeerComparisonRow[];
    quality: DataQualityEnvelope;
  };
  corporateActions: {
    events: CorporateActionItem[];
    upcomingExDividendDate: string | null;
    upcomingDividendRate: number | null;
    bonusRightsBuybackNote: string;
    quality: DataQualityEnvelope;
  };
  operatingMetrics: {
    sectorTemplate:
      | 'Banking & Financial Services'
      | 'Information Technology'
      | 'Pharmaceuticals & Healthcare'
      | 'Automobiles & Components'
      | 'Infrastructure, Defence & Capital Goods'
      | 'Energy & Utilities'
      | 'General Corporates';
    metrics: IndustryOperatingMetric[];
    quality: DataQualityEnvelope;
  };
  riskRay: {
    status: 'In Development';
    applicableLayerCount: number;
    note: string;
  };
}
