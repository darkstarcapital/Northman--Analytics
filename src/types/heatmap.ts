import type { DataFeedStatus } from './terminal.ts';

export type HeatmapMode = 'stock' | 'sector' | 'combined';
export type HeatmapMarket = 'india' | 'us' | 'global';
export type HeatmapPeriod = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y';
export type HeatmapCapBucket = 'All' | 'Large Cap' | 'Mid Cap' | 'Small Cap';

export interface HeatmapStockNode {
  id: string;
  market: 'india' | 'global';
  symbol: string;
  routeSymbol: string;
  name: string;
  exchange: string;
  country: string;
  sector: string;
  industry: string;
  currency: string;
  price: number;
  priceInr: number | null;
  changePercent: number;
  changeAbs: number | null;
  marketCapWeight: number; // Consistent positive weight in active basis (INR Cr for India; USD for US/Global)
  marketCapNative: number;
  marketCapInrCr: number | null;
  capBucket: Exclude<HeatmapCapBucket, 'All'>;
  volume: number | null;
  lastUpdated: string;
  route: string;
}

export interface HeatmapSectorNode {
  id: string;
  name: string;
  slug: string;
  stockCount: number;
  advances: number;
  declines: number;
  totalMarketCapWeight: number;
  totalMarketCapInrCr: number | null;
  changePercent: number;
  topStock: { symbol: string; changePercent: number } | null;
  worstStock: { symbol: string; changePercent: number } | null;
  route: string;
}

export interface HeatmapApiResponse {
  market: HeatmapMarket;
  period: HeatmapPeriod;
  mcapBasisLabel: string;
  mcapUnit: 'INR Cr' | 'USD';
  coverageNote: string;
  evaluatedUniverseCount: number;
  includedCount: number;
  feedStatus: DataFeedStatus | 'unavailable';
  lastUpdated: string;
  fxUsdInr: number | null;
  sectors: string[];
  stocks: HeatmapStockNode[];
  sectorNodes: HeatmapSectorNode[];
}
