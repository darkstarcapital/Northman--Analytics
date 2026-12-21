export type IndexId = 'defense' | 'bank' | 'it';

export type Timeframe = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | '3Y' | 'ALL';

export type DataFeedStatus = 'live' | 'delayed' | 'closed' | 'snapshot' | 'unavailable';

export interface Constituent {
  symbol: string;
  apiTicker?: string;
  isin?: string;
  name: string;
  price: number;
  changePercent: number;
  changeAbs: number;
  weight: number;
  marketCapCr: number;
  category: string;
  pe?: number;
  sector: string;
  indexId: IndexId;
}

export interface CategorySlice {
  name: string;
  weight: number;
  color: string;
  count?: number;
}

export interface SeriesPoint {
  time: string;
  value: number;
  benchmark?: number;
}

export interface BenchmarkSeriesPoint {
  label: string;
  indexReturn: number;
  benchmarkReturn: number;
}

export interface IndexMethodology {
  eligibility: string[];
  construction: string;
  weighting: string;
  rebalancing: string;
  calculation: string;
  baseDate: string;
  baseValue: number;
}

export interface IndexIntelligenceMetric {
  label: string;
  value: string;
  subtext?: string;
  tone?: 'positive' | 'negative' | 'neutral';
}

export interface NorthManIndexData {
  id: IndexId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  accentColor: 'green' | 'blue';
  value: number;
  changeAbs: number;
  changePercent: number;
  intradayHigh: number;
  intradayLow: number;
  open: number;
  prevClose: number;
  constituentCount: number;
  loadedConstituentCount: number;
  totalMarketCapCr: number;
  indexPE: number;
  launchDate: string;
  weightingMethod: string;
  marketStatus: DataFeedStatus;
  lastUpdated: string;
  breakdown: CategorySlice[];
  benchmarkName: string;
  benchmarkAlpha1Y: number;
  indexReturn1Y: number;
  benchmarkReturn1Y: number;
  benchmarkSeries: BenchmarkSeriesPoint[];
  intelligenceMetrics: IndexIntelligenceMetric[];
  historyByTimeframe: Record<Timeframe, SeriesPoint[]>;
  constituents: Constituent[];
  methodology: IndexMethodology;
}

export interface MarketTickerItem {
  id: string;
  symbol: string;
  name: string;
  region: 'India' | 'Global';
  value: number;
  changeAbs: number;
  changePercent: number;
  status: DataFeedStatus;
  currency?: string;
}

export type NewsCategory =
  | 'All'
  | 'Indian Markets'
  | 'Global Markets'
  | 'Company News'
  | 'Sector News'
  | 'Economy'
  | 'Policy & Regulation'
  | 'Defense & Banking';

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  timestampMs: number;
  category: Exclude<NewsCategory, 'All'>;
  tags: string[];
  url: string;
  imageUrl?: string;
  featured?: boolean;
}

export interface PortfolioHoldingInput {
  id: string;
  symbol: string;
  name: string;
  quantity: number;
  avgPrice: number;
  addedAt: string;
}

export interface PortfolioHoldingValuation extends PortfolioHoldingInput {
  currentPrice: number;
  dayChangePercent: number;
  investedValue: number;
  currentValue: number;
  pnlAbs: number;
  pnlPercent: number;
  allocationPercent: number;
  sector: string;
}

export interface PortfolioSummary {
  totalInvested: number;
  currentValue: number;
  totalPnlAbs: number;
  totalPnlPercent: number;
  dayPnlAbs: number;
  holdingsCount: number;
  valuations: PortfolioHoldingValuation[];
  sectorAllocation: { sector: string; value: number; weight: number }[];
}

export interface WatchlistGroup {
  id: string;
  name: string;
  symbols: string[];
}

import type { ThemePreference } from '../utils/theme';

export interface TerminalSettings {
  theme: ThemePreference;
  numberFormat: 'indian' | 'international';
  currencyDisplay: 'both' | 'original' | 'inr';
  sidebarCollapsedDefault: boolean;
  defaultTimeframe: Timeframe;
  autoRefreshNews: boolean;
  compactTables: boolean;
  reducedMotion?: boolean;
  textScale?: 'standard' | 'large';
}

export interface RiskFactorNode {
  id: string;
  name: string;
  layer: 'Universal' | 'Conditional' | 'Industry-Specific';
  category: string;
  description: string;
  applicableSectors: string[];
  evidenceSources: string[];
}
