import type {
  IndianMarketOverviewData,
  IndustryDetailResponse,
  IndustryExplorerResponse,
  StockChartPeriod,
  StockChartResponse,
  StockResearchProfile,
  StockUniverseQuery,
  StockUniverseResponse,
} from '../types/equity';
import type {
  FxRatesSnapshot,
  GlobalBenchmarkIndex,
  GlobalIndexDetailResponse,
  GlobalMarketsOverviewResponse,
  GlobalRegionId,
  GlobalStockChartResponse,
  GlobalStockResearchProfile,
  GlobalUniverseQuery,
  GlobalUniverseResponse,
  IndianIndexDetailResponse,
  IndianIndexDirectoryResponse,
} from '../types/global';
import type { HeatmapApiResponse, HeatmapMarket, HeatmapPeriod } from '../types/heatmap';

export async function fetchIndianMarketOverview(): Promise<IndianMarketOverviewData> {
  const res = await fetch('/api/indian-market-overview');
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading Indian market overview`);
  }
  return (await res.json()) as IndianMarketOverviewData;
}

export async function fetchStockUniverse(
  query: StockUniverseQuery,
  signal?: AbortSignal
): Promise<StockUniverseResponse> {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'All') {
      params.set(k, String(v));
    }
  });
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortDir) params.set('sortDir', query.sortDir);
  if (query.status) params.set('status', query.status);

  const res = await fetch(`/api/stocks?${params.toString()}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while querying Indian equity universe`);
  }
  return (await res.json()) as StockUniverseResponse;
}

export async function fetchIndustryExplorer(): Promise<IndustryExplorerResponse> {
  const res = await fetch('/api/industries');
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading industry hierarchy`);
  }
  return (await res.json()) as IndustryExplorerResponse;
}

export async function fetchIndustryDetail(slug: string): Promise<IndustryDetailResponse> {
  const res = await fetch(`/api/industries/${encodeURIComponent(slug)}`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading industry '${slug}'`);
  }
  return (await res.json()) as IndustryDetailResponse;
}

export async function fetchStockResearchProfile(
  symbolOrIsin: string,
  signal?: AbortSignal
): Promise<StockResearchProfile> {
  const res = await fetch(`/api/stocks/${encodeURIComponent(symbolOrIsin)}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading fundamental profile for '${symbolOrIsin}'`);
  }
  return (await res.json()) as StockResearchProfile;
}

export async function fetchStockChart(
  symbolOrIsin: string,
  period: StockChartPeriod,
  signal?: AbortSignal
): Promise<StockChartResponse> {
  const res = await fetch(
    `/api/stocks/${encodeURIComponent(symbolOrIsin)}/chart?period=${encodeURIComponent(period)}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading price history for '${symbolOrIsin}'`);
  }
  return (await res.json()) as StockChartResponse;
}

// ---- FX, Indian Index Explorer & Global Equity Endpoints ----

export async function fetchFxRates(): Promise<FxRatesSnapshot> {
  const res = await fetch('/api/fx/rates');
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading FX rates`);
  }
  return (await res.json()) as FxRatesSnapshot;
}

export async function fetchIndianIndexDirectory(
  signal?: AbortSignal
): Promise<IndianIndexDirectoryResponse> {
  const res = await fetch('/api/india/indices', { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading Indian index explorer`);
  }
  return (await res.json()) as IndianIndexDirectoryResponse;
}

export async function fetchIndianIndexDetail(
  slug: string,
  period: StockChartPeriod | '10Y' = '1Y',
  signal?: AbortSignal
): Promise<IndianIndexDetailResponse> {
  const res = await fetch(
    `/api/india/indices/${encodeURIComponent(slug)}?period=${encodeURIComponent(period)}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading index '${slug}'`);
  }
  return (await res.json()) as IndianIndexDetailResponse;
}

export async function fetchGlobalMarketsOverview(
  region: GlobalRegionId | 'all' = 'all',
  signal?: AbortSignal
): Promise<GlobalMarketsOverviewResponse> {
  const res = await fetch(`/api/global/overview?region=${encodeURIComponent(region)}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading global markets overview`);
  }
  return (await res.json()) as GlobalMarketsOverviewResponse;
}

export async function fetchGlobalStockUniverse(
  query: GlobalUniverseQuery,
  signal?: AbortSignal
): Promise<GlobalUniverseResponse> {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'All' && v !== 'all') {
      params.set(k, String(v));
    }
  });
  if (query.region) params.set('region', query.region);
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortDir) params.set('sortDir', query.sortDir);

  const res = await fetch(`/api/global/stocks?${params.toString()}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while querying global equity universe`);
  }
  return (await res.json()) as GlobalUniverseResponse;
}

export async function fetchGlobalStockResearchProfile(
  symbol: string,
  signal?: AbortSignal
): Promise<GlobalStockResearchProfile> {
  const res = await fetch(`/api/global/stocks/${encodeURIComponent(symbol)}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading global profile for '${symbol}'`);
  }
  return (await res.json()) as GlobalStockResearchProfile;
}

export async function fetchGlobalStockChart(
  symbol: string,
  period: StockChartPeriod | '10Y' = '1Y',
  signal?: AbortSignal
): Promise<GlobalStockChartResponse> {
  const res = await fetch(
    `/api/global/stocks/${encodeURIComponent(symbol)}/chart?period=${encodeURIComponent(period)}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading global chart for '${symbol}'`);
  }
  return (await res.json()) as GlobalStockChartResponse;
}

export async function fetchGlobalIndexDirectory(
  signal?: AbortSignal
): Promise<{ items: GlobalBenchmarkIndex[]; lastUpdated: string }> {
  const res = await fetch('/api/global/indices', { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading global benchmarks`);
  }
  return (await res.json()) as { items: GlobalBenchmarkIndex[]; lastUpdated: string };
}

export async function fetchGlobalIndexDetail(
  slug: string,
  period: StockChartPeriod | '10Y' = '1Y',
  signal?: AbortSignal
): Promise<GlobalIndexDetailResponse> {
  const res = await fetch(
    `/api/global/indices/${encodeURIComponent(slug)}?period=${encodeURIComponent(period)}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading global index '${slug}'`);
  }
  return (await res.json()) as GlobalIndexDetailResponse;
}

export interface UnifiedResearchSearchItem {
  id: string;
  market: 'india' | 'global';
  regionLabel: string;
  country: string;
  symbol: string;
  routeSymbol: string;
  name: string;
  exchange: string;
  identifierTag: string;
  sector: string;
  industry: string;
  currency: string;
  price: number | null;
  priceInr: number | null;
  changePercent: number | null;
}

export interface UnifiedResearchSearchResponse {
  market: 'all' | 'india' | 'us' | 'other-intl';
  totalMatching: number;
  items: UnifiedResearchSearchItem[];
  facets: {
    exchanges: string[];
    industries: string[];
  };
}

export async function fetchUnifiedResearchSearch(
  params: {
    q?: string;
    market?: 'all' | 'india' | 'us' | 'other-intl';
    exchange?: string;
    industry?: string;
    limit?: number;
  },
  signal?: AbortSignal
): Promise<UnifiedResearchSearchResponse> {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.market) sp.set('market', params.market);
  if (params.exchange && params.exchange !== 'All') sp.set('exchange', params.exchange);
  if (params.industry && params.industry !== 'All') sp.set('industry', params.industry);
  if (params.limit) sp.set('limit', String(params.limit));
  const res = await fetch(`/api/research/search?${sp.toString()}`, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while searching unified company universe`);
  }
  return (await res.json()) as UnifiedResearchSearchResponse;
}

export async function fetchHeatmapData(
  market: HeatmapMarket,
  period: HeatmapPeriod,
  signal?: AbortSignal
): Promise<HeatmapApiResponse> {
  const res = await fetch(
    `/api/heatmap?market=${encodeURIComponent(market)}&period=${encodeURIComponent(period)}`,
    { signal }
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading heatmap data`);
  }
  return (await res.json()) as HeatmapApiResponse;
}
