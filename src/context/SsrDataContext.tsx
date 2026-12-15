import React, { createContext, useContext } from 'react';
import type {
  IndustryDetailResponse,
  IndianMarketOverviewData,
  StockResearchProfile,
} from '../types/equity';
import type {
  GlobalIndexDetailResponse,
  GlobalMarketsOverviewResponse,
  GlobalStockResearchProfile,
  IndianIndexDetailResponse,
} from '../types/global';
import type { HeatmapApiResponse } from '../types/heatmap';
import type {
  DebtSecurityDetailResponse,
  DebtSecuritySummary,
  EtfDetailResponse,
  EtfSummary,
  FixedIncomeAnalyticsResponse,
  MutualFundDetailResponse,
  MutualFundSummary,
} from '../types/multiAsset';
import type { InstitutionSummary, SharkLensOverviewResponse } from '../types/sharkLens';
import type {
  DataFeedStatus,
  IndexId,
  MarketTickerItem,
  NewsArticle,
  NorthManIndexData,
} from '../types/terminal';

export interface SsrMutualFundDirectoryData {
  totalSchemes: number;
  totalAmcs: number;
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: MutualFundSummary[];
  facets: {
    broadCategories: string[];
    sebiCategories: string[];
    amcs: string[];
  };
  latestNavDate: string | null;
}

export interface SsrEtfDirectoryData {
  totalEtfs: number;
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: EtfSummary[];
  facets: { categories: string[] };
}

export interface SsrDebtDirectoryData {
  counts: {
    totalIsinsIndexed: number;
    gsecCount: number;
    sdlCount: number;
    tbillCount: number;
    corporateBondCount: number;
    sgbCount: number;
  };
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: DebtSecuritySummary[];
  facets: { categories: string[] };
}

export interface SsrMultiAssetOverviewCounts {
  mutualFundsTotal: number;
  mutualFundsAmcs: number;
  latestNavDate: string | null;
  etfsTotal: number;
  debtTotal: number;
  gsecCount: number;
  corporateBondCount: number;
}

export interface SsrInitialData {
  path: string;
  generatedAt: string;
  notFound?: boolean;
  terminal?: {
    indices: Record<IndexId, NorthManIndexData>;
    tickers: MarketTickerItem[];
    feedStatus: DataFeedStatus;
    marketOpenIndia: boolean;
    lastUpdated: string;
    news: NewsArticle[];
    newsStatus: 'loading' | 'ok' | 'unavailable';
    newsFetchedAt: string | null;
  };
  heatmapIndia1D?: HeatmapApiResponse | null;
  indianMarketOverview?: IndianMarketOverviewData | null;
  globalOverview?: GlobalMarketsOverviewResponse | null;
  stockProfile?: StockResearchProfile | null;
  globalStockProfile?: GlobalStockResearchProfile | null;
  indianIndexDetail?: IndianIndexDetailResponse | null;
  globalIndexDetail?: GlobalIndexDetailResponse | null;
  industryDetail?: IndustryDetailResponse | null;
  sharkOverview?: SharkLensOverviewResponse | null;
  sharkInstitution?: InstitutionSummary | null;
  multiAssetOverview?: SsrMultiAssetOverviewCounts | null;
  fixedIncome?: FixedIncomeAnalyticsResponse | null;
  mutualFundDirectory?: SsrMutualFundDirectoryData | null;
  mutualFundDetail?: MutualFundDetailResponse | null;
  etfDirectory?: SsrEtfDirectoryData | null;
  etfDetail?: EtfDetailResponse | null;
  debtDirectory?: SsrDebtDirectoryData | null;
  debtDetail?: DebtSecurityDetailResponse | null;
}

const SsrDataContext = createContext<SsrInitialData | null>(null);

export function SsrDataProvider({
  value,
  children,
}: {
  value: SsrInitialData | null;
  children: React.ReactNode;
}) {
  return <SsrDataContext.Provider value={value}>{children}</SsrDataContext.Provider>;
}

export function useSsrData(): SsrInitialData | null {
  return useContext(SsrDataContext);
}

export function normalizeSsrPath(rawPath: string): string {
  const withoutHash = rawPath.split('#')[0] ?? '/';
  const pathname = withoutHash.split('?')[0] ?? '/';
  if (pathname === '/' || pathname === '') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

export function readClientSsrInitialData(): SsrInitialData | null {
  if (typeof document === 'undefined') return null;
  try {
    const el = document.getElementById('northman-ssr-data');
    if (!el || !el.textContent) return null;
    const parsed = JSON.parse(el.textContent) as SsrInitialData;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}
