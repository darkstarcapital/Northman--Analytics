import type {
  Constituent,
  NewsArticle,
  NewsCategory,
  NorthManIndexData,
  PortfolioHoldingInput,
  PortfolioHoldingValuation,
  PortfolioSummary,
} from '../types/terminal.ts';

export interface TopMoversResult {
  gainers: Constituent[];
  losers: Constituent[];
}

/**
 * Separates constituents into strict gainers (> 0%) sorted descending
 * and strict losers (< 0%) sorted ascending (most negative first),
 * preventing positive movers from appearing in Top Losers.
 */
export function computeTopMovers(
  constituents: Constituent[],
  limit = 3
): TopMoversResult {
  const gainers = constituents
    .filter((c) => c.changePercent > 0)
    .sort((a, b) => b.changePercent - a.changePercent)
    .slice(0, limit);

  const losers = constituents
    .filter((c) => c.changePercent < 0)
    .sort((a, b) => a.changePercent - b.changePercent)
    .slice(0, limit);

  return { gainers, losers };
}

export interface MarketBreadth {
  advances: number;
  declines: number;
  unchanged: number;
  advanceRatio: number;
}

export function computeMarketBreadth(constituents: Constituent[]): MarketBreadth {
  let advances = 0;
  let declines = 0;
  let unchanged = 0;

  for (const item of constituents) {
    if (item.changePercent > 0) advances += 1;
    else if (item.changePercent < 0) declines += 1;
    else unchanged += 1;
  }

  const total = constituents.length;
  return {
    advances,
    declines,
    unchanged,
    advanceRatio: total > 0 ? (advances / total) * 100 : 0,
  };
}

export function filterConstituents(
  constituents: Constituent[],
  query: string,
  category = 'All'
): Constituent[] {
  const q = query.trim().toLowerCase();
  return constituents.filter((c) => {
    const matchesCategory = category === 'All' || c.category === category;
    if (!matchesCategory) return false;
    if (!q) return true;
    return (
      c.symbol.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      (c.isin?.toLowerCase().includes(q) ?? false)
    );
  });
}

export function calculatePortfolioMetrics(
  holdings: PortfolioHoldingInput[],
  marketCatalog: Record<string, { price: number; changePercent: number; sector: string }>
): PortfolioSummary {
  if (holdings.length === 0) {
    return {
      totalInvested: 0,
      currentValue: 0,
      totalPnlAbs: 0,
      totalPnlPercent: 0,
      dayPnlAbs: 0,
      holdingsCount: 0,
      valuations: [],
      sectorAllocation: [],
    };
  }

  let totalInvested = 0;
  let currentValue = 0;
  let dayPnlAbs = 0;

  const rawRows = holdings.map((h) => {
    const quote = marketCatalog[h.symbol];
    const currentPrice = quote ? quote.price : h.avgPrice;
    const dayChangePercent = quote ? quote.changePercent : 0;
    const sector = quote ? quote.sector : 'Unclassified';
    const investedValue = h.quantity * h.avgPrice;
    const value = h.quantity * currentPrice;
    const pnlAbs = value - investedValue;
    const pnlPercent = investedValue > 0 ? (pnlAbs / investedValue) * 100 : 0;

    const prevPrice =
      dayChangePercent !== -100
        ? currentPrice / (1 + dayChangePercent / 100)
        : currentPrice;
    const rowDayPnl = (currentPrice - prevPrice) * h.quantity;

    totalInvested += investedValue;
    currentValue += value;
    dayPnlAbs += rowDayPnl;

    return {
      ...h,
      currentPrice,
      dayChangePercent,
      investedValue,
      currentValue: value,
      pnlAbs,
      pnlPercent,
      allocationPercent: 0,
      sector,
    };
  });

  const valuations: PortfolioHoldingValuation[] = rawRows.map((row) => ({
    ...row,
    allocationPercent: currentValue > 0 ? (row.currentValue / currentValue) * 100 : 0,
  }));

  const sectorTotals = new Map<string, number>();
  for (const row of valuations) {
    sectorTotals.set(
      row.sector,
      (sectorTotals.get(row.sector) ?? 0) + row.currentValue
    );
  }

  const sectorAllocation = Array.from(sectorTotals.entries())
    .map(([sector, value]) => ({
      sector,
      value,
      weight: currentValue > 0 ? (value / currentValue) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  const totalPnlAbs = currentValue - totalInvested;
  const totalPnlPercent =
    totalInvested > 0 ? (totalPnlAbs / totalInvested) * 100 : 0;

  return {
    totalInvested,
    currentValue,
    totalPnlAbs,
    totalPnlPercent,
    dayPnlAbs,
    holdingsCount: holdings.length,
    valuations,
    sectorAllocation,
  };
}

export function filterNewsArticles(
  articles: NewsArticle[],
  category: NewsCategory,
  query: string,
  sortBy: 'latest' | 'source' = 'latest'
): NewsArticle[] {
  const q = query.trim().toLowerCase();
  const filtered = articles.filter((a) => {
    const matchesCat = category === 'All' || a.category === category;
    if (!matchesCat) return false;
    if (!q) return true;
    return (
      a.title.toLowerCase().includes(q) ||
      a.summary.toLowerCase().includes(q) ||
      a.source.toLowerCase().includes(q) ||
      a.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'source') {
      return a.source.localeCompare(b.source) || b.timestampMs - a.timestampMs;
    }
    return b.timestampMs - a.timestampMs;
  });
}

export interface IndexComparisonRow {
  id: string;
  name: string;
  value: number;
  changePercent: number;
  return1Y: number;
  benchmarkAlpha1Y: number;
  pe: number;
  marketCapCr: number;
  constituentCount: number;
  topCategory: string;
  topCategoryWeight: number;
}

export function buildIndexComparisonRows(
  indices: NorthManIndexData[]
): IndexComparisonRow[] {
  return indices.map((idx) => {
    const sortedBreakdown = [...idx.breakdown].sort((a, b) => b.weight - a.weight);
    return {
      id: idx.id,
      name: idx.name,
      value: idx.value,
      changePercent: idx.changePercent,
      return1Y: idx.indexReturn1Y,
      benchmarkAlpha1Y: idx.benchmarkAlpha1Y,
      pe: idx.indexPE,
      marketCapCr: idx.totalMarketCapCr,
      constituentCount: idx.constituentCount,
      topCategory: sortedBreakdown[0]?.name ?? '—',
      topCategoryWeight: sortedBreakdown[0]?.weight ?? 0,
    };
  });
}

export type SectorHeatmapMode = 'sectors' | 'segments';

export interface SectorHeatmapTile {
  id: string;
  name: string;
  shortName: string;
  indexId: 'defense' | 'bank' | 'it';
  indexCode: string;
  route: string;
  changePercent: number;
  advances: number;
  declines: number;
  unchanged: number;
  constituentCount: number;
  marketCapCr: number;
  pe?: number;
  topMover?: {
    symbol: string;
    name: string;
    changePercent: number;
  };
}

export interface SectorHeatmapSummary {
  tiles: SectorHeatmapTile[];
  positiveCount: number;
  totalTiles: number;
  totalAdvances: number;
  totalDeclines: number;
  totalUnchanged: number;
  advancePercent: number;
}

const INDEX_META: Record<
  'defense' | 'bank' | 'it',
  { name: string; shortName: string; code: string }
> = {
  defense: { name: 'Defense', shortName: 'Defense', code: 'NM-DEF' },
  bank: { name: 'Banking', shortName: 'Banking', code: 'NM-BNK' },
  it: { name: 'Information Technology', shortName: 'Info Tech', code: 'NM-IT' },
};

function computeWeightedChange(items: Constituent[]): number {
  if (items.length === 0) return 0;
  let weightedSum = 0;
  let weightTotal = 0;
  for (const item of items) {
    const w = item.weight > 0 ? item.weight : 1;
    weightedSum += w * item.changePercent;
    weightTotal += w;
  }
  return weightTotal > 0 ? Number((weightedSum / weightTotal).toFixed(2)) : 0;
}

function findStrongestMover(items: Constituent[]): SectorHeatmapTile['topMover'] {
  if (items.length === 0) return undefined;
  const sorted = [...items].sort(
    (a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent)
  );
  const top = sorted[0];
  return {
    symbol: top.symbol,
    name: top.name,
    changePercent: top.changePercent,
  };
}

export function computeSectorHeatmap(
  indices: NorthManIndexData[],
  mode: SectorHeatmapMode = 'sectors'
): SectorHeatmapSummary {
  let tiles: SectorHeatmapTile[] = [];

  if (mode === 'sectors') {
    tiles = indices.map((idx) => {
      const meta = INDEX_META[idx.id];
      const breadth = computeMarketBreadth(idx.constituents);
      return {
        id: idx.id,
        name: meta.name,
        shortName: meta.shortName,
        indexId: idx.id,
        indexCode: meta.code,
        route: `/index/${idx.id}`,
        changePercent: idx.changePercent,
        advances: breadth.advances,
        declines: breadth.declines,
        unchanged: breadth.unchanged,
        constituentCount: idx.constituentCount,
        marketCapCr: idx.totalMarketCapCr,
        pe: idx.indexPE,
        topMover: findStrongestMover(idx.constituents),
      };
    });
  } else {
    const byId = new Map(indices.map((i) => [i.id, i]));
    const def = byId.get('defense');
    const bnk = byId.get('bank');
    const it = byId.get('it');

    const segmentSpecs: {
      id: string;
      name: string;
      shortName: string;
      indexId: 'defense' | 'bank' | 'it';
      items: Constituent[];
    }[] = [
      {
        id: 'seg-core-defence',
        name: 'Core Defence',
        shortName: 'Core Defence',
        indexId: 'defense',
        items: (def?.constituents ?? []).filter((c) => c.category === 'Core Defence'),
      },
      {
        id: 'seg-strategic-defence',
        name: 'Strategic Defence',
        shortName: 'Strategic Def',
        indexId: 'defense',
        items: (def?.constituents ?? []).filter((c) => c.category === 'Strategic Defence'),
      },
      {
        id: 'seg-naval',
        name: 'Naval Shipbuilding',
        shortName: 'Naval Ships',
        indexId: 'defense',
        items: (def?.constituents ?? []).filter((c) => c.sector === 'Naval Shipbuilding'),
      },
      {
        id: 'seg-private-banks',
        name: 'Private Banks',
        shortName: 'Private Banks',
        indexId: 'bank',
        items: (bnk?.constituents ?? []).filter((c) => c.category === 'Private Banks'),
      },
      {
        id: 'seg-psu-banks',
        name: 'PSU Banks',
        shortName: 'PSU Banks',
        indexId: 'bank',
        items: (bnk?.constituents ?? []).filter((c) => c.category === 'PSU Banks'),
      },
      {
        id: 'seg-nbfcs',
        name: 'NBFCs',
        shortName: 'NBFCs',
        indexId: 'bank',
        items: (bnk?.constituents ?? []).filter((c) => c.category === 'NBFCs'),
      },
      {
        id: 'seg-it-consulting',
        name: 'IT Software & Consulting',
        shortName: 'IT Consulting',
        indexId: 'it',
        items: (it?.constituents ?? []).filter((c) => c.category === 'IT Software & Consulting'),
      },
      {
        id: 'seg-erd',
        name: 'Engineering R&D',
        shortName: 'Engg R&D',
        indexId: 'it',
        items: (it?.constituents ?? []).filter((c) => c.category === 'Engineering R&D'),
      },
    ];

    tiles = segmentSpecs
      .filter((spec) => spec.items.length > 0)
      .map((spec) => {
        const breadth = computeMarketBreadth(spec.items);
        const totalCap = spec.items.reduce((sum, item) => sum + item.marketCapCr, 0);
        return {
          id: spec.id,
          name: spec.name,
          shortName: spec.shortName,
          indexId: spec.indexId,
          indexCode: INDEX_META[spec.indexId].code,
          route: `/index/${spec.indexId}`,
          changePercent: computeWeightedChange(spec.items),
          advances: breadth.advances,
          declines: breadth.declines,
          unchanged: breadth.unchanged,
          constituentCount: spec.items.length,
          marketCapCr: totalCap,
          topMover: findStrongestMover(spec.items),
        };
      });
  }

  const allConstituents = indices.flatMap((idx) => idx.constituents);
  const overallBreadth = computeMarketBreadth(allConstituents);
  const positiveCount = tiles.filter((t) => t.changePercent > 0).length;

  return {
    tiles,
    positiveCount,
    totalTiles: tiles.length,
    totalAdvances: overallBreadth.advances,
    totalDeclines: overallBreadth.declines,
    totalUnchanged: overallBreadth.unchanged,
    advancePercent: Number(overallBreadth.advanceRatio.toFixed(0)),
  };
}

/**
 * Interleaves top-weighted equities across Defense, Banking, and IT benchmarks
 * cleanly without duplicating symbols for the continuous live market ticker.
 */
export function selectTickerEquities(
  constituents: Constituent[],
  limit = 15
): Constituent[] {
  const byIndex: Record<'defense' | 'bank' | 'it', Constituent[]> = {
    defense: [],
    bank: [],
    it: [],
  };

  for (const item of constituents) {
    byIndex[item.indexId]?.push(item);
  }

  for (const key of ['defense', 'bank', 'it'] as const) {
    byIndex[key].sort((a, b) => b.weight - a.weight);
  }

  const result: Constituent[] = [];
  const seen = new Set<string>();
  const maxDepth = Math.max(
    byIndex.defense.length,
    byIndex.bank.length,
    byIndex.it.length
  );

  for (let i = 0; i < maxDepth && result.length < limit; i++) {
    for (const key of ['defense', 'bank', 'it'] as const) {
      const candidate = byIndex[key][i];
      if (candidate && !seen.has(candidate.symbol)) {
        seen.add(candidate.symbol);
        result.push(candidate);
        if (result.length >= limit) break;
      }
    }
  }

  return result;
}

/**
 * Returns a wrap-around circular slice of news articles of length `Math.min(count, articles.length)`
 * starting from `startIndex`, preventing duplication when feeds are shorter than the window.
 */
export function getRollingNewsWindow<T>(
  items: T[],
  startIndex: number,
  count: number
): T[] {
  if (items.length === 0 || count <= 0) return [];
  const total = items.length;
  const safeCount = Math.min(count, total);
  const base = ((startIndex % total) + total) % total;
  const windowItems: T[] = [];

  for (let i = 0; i < safeCount; i++) {
    windowItems.push(items[(base + i) % total]);
  }

  return windowItems;
}
