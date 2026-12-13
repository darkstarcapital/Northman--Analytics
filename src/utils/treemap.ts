import type {
  HeatmapPeriod,
  HeatmapSectorNode,
  HeatmapStockNode,
} from '../types/heatmap.ts';

export interface LayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TreemapRect<T> extends LayoutBox {
  item: T;
  areaRatio: number;
}

export interface CombinedSectorGroup {
  sector: HeatmapSectorNode;
  box: LayoutBox;
  headerHeight: number;
  children: TreemapRect<HeatmapStockNode>[];
}

export type TileLabelTier = 'full' | 'compact' | 'ticker' | 'micro';

/**
 * Bruls–Huizing–van Wijk squarified treemap layout.
 * Strictly partitions `bounds` proportionally to each item's positive `weight`.
 */
export function computeSquarifiedTreemap<T>(
  items: Array<{ item: T; weight: number }>,
  bounds: LayoutBox
): TreemapRect<T>[] {
  if (bounds.width <= 0 || bounds.height <= 0) return [];
  const valid = items
    .filter((entry) => Number.isFinite(entry.weight) && entry.weight > 0)
    .sort((a, b) => b.weight - a.weight);

  if (valid.length === 0) return [];

  const totalWeight = valid.reduce((sum, entry) => sum + entry.weight, 0);
  if (totalWeight <= 0) return [];

  const totalArea = bounds.width * bounds.height;
  const scaled = valid.map((entry) => ({
    ...entry,
    area: (entry.weight / totalWeight) * totalArea,
  }));

  const results: TreemapRect<T>[] = [];
  let cursor = { ...bounds };
  let remaining = scaled.slice();

  const worstAspect = (row: typeof scaled, shortSide: number): number => {
    if (row.length === 0 || shortSide <= 0) return Infinity;
    const sum = row.reduce((s, r) => s + r.area, 0);
    if (sum <= 0) return Infinity;
    const maxA = row[0].area;
    const minA = row[row.length - 1].area;
    const s2 = shortSide * shortSide;
    return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * minA));
  };

  const commitRow = (row: typeof scaled) => {
    const rowSum = row.reduce((s, r) => s + r.area, 0);
    if (rowSum <= 0) return;

    if (cursor.width >= cursor.height) {
      // Lay row vertically along left strip of cursor
      const stripWidth = cursor.height > 0 ? rowSum / cursor.height : 0;
      let yOffset = cursor.y;
      for (const node of row) {
        const h = stripWidth > 0 ? node.area / stripWidth : 0;
        results.push({
          item: node.item,
          x: cursor.x,
          y: yOffset,
          width: stripWidth,
          height: h,
          areaRatio: node.weight / totalWeight,
        });
        yOffset += h;
      }
      cursor = {
        x: cursor.x + stripWidth,
        y: cursor.y,
        width: Math.max(0, cursor.width - stripWidth),
        height: cursor.height,
      };
    } else {
      // Lay row horizontally along top strip of cursor
      const stripHeight = cursor.width > 0 ? rowSum / cursor.width : 0;
      let xOffset = cursor.x;
      for (const node of row) {
        const w = stripHeight > 0 ? node.area / stripHeight : 0;
        results.push({
          item: node.item,
          x: xOffset,
          y: cursor.y,
          width: w,
          height: stripHeight,
          areaRatio: node.weight / totalWeight,
        });
        xOffset += w;
      }
      cursor = {
        x: cursor.x,
        y: cursor.y + stripHeight,
        width: cursor.width,
        height: Math.max(0, cursor.height - stripHeight),
      };
    }
  };

  let currentRow: typeof scaled = [];
  while (remaining.length > 0) {
    const next = remaining[0];
    const shortSide = Math.min(cursor.width, cursor.height);
    if (shortSide <= 0) break;

    if (currentRow.length === 0) {
      currentRow.push(next);
      remaining = remaining.slice(1);
    } else {
      const withNext = [...currentRow, next];
      if (worstAspect(withNext, shortSide) <= worstAspect(currentRow, shortSide)) {
        currentRow = withNext;
        remaining = remaining.slice(1);
      } else {
        commitRow(currentRow);
        currentRow = [];
      }
    }
  }
  if (currentRow.length > 0) {
    commitRow(currentRow);
  }

  return results;
}

/**
 * Builds nested Sector -> Stock treemap hierarchy where outer sector boxes
 * are proportional to aggregate sector market cap and inner stock boxes fill
 * each sector proportionally to constituent market cap.
 */
export function buildCombinedHeatmapLayout(
  stocks: HeatmapStockNode[],
  bounds: LayoutBox
): CombinedSectorGroup[] {
  if (stocks.length === 0 || bounds.width <= 0 || bounds.height <= 0) return [];

  const bySector = new Map<string, HeatmapStockNode[]>();
  for (const s of stocks) {
    const list = bySector.get(s.sector) ?? [];
    list.push(s);
    bySector.set(s.sector, list);
  }

  const sectorNodes: HeatmapSectorNode[] = Array.from(bySector.entries()).map(([sectorName, list]) => {
    const totalWeight = list.reduce((sum, s) => sum + s.marketCapWeight, 0);
    const weightedRet =
      totalWeight > 0
        ? list.reduce((sum, s) => sum + s.changePercent * s.marketCapWeight, 0) / totalWeight
        : 0;
    const totalInrCr = list.reduce((sum, s) => sum + (s.marketCapInrCr ?? 0), 0);
    const sorted = [...list].sort((a, b) => b.changePercent - a.changePercent);
    const advances = list.filter((s) => s.changePercent > 0).length;
    const declines = list.filter((s) => s.changePercent < 0).length;
    const slug = sectorName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    return {
      id: `sec-${slug}`,
      name: sectorName,
      slug,
      stockCount: list.length,
      advances,
      declines,
      totalMarketCapWeight: totalWeight,
      totalMarketCapInrCr: totalInrCr > 0 ? Number(totalInrCr.toFixed(2)) : null,
      changePercent: Number(weightedRet.toFixed(2)),
      topStock: sorted[0] ? { symbol: sorted[0].symbol, changePercent: sorted[0].changePercent } : null,
      worstStock: sorted[sorted.length - 1]
        ? { symbol: sorted[sorted.length - 1].symbol, changePercent: sorted[sorted.length - 1].changePercent }
        : null,
      route: list[0]?.market === 'india' ? `/markets/industries/${encodeURIComponent(slug)}` : `/research?sector=${encodeURIComponent(sectorName)}`,
    };
  });

  const sectorRects = computeSquarifiedTreemap(
    sectorNodes.map((sec) => ({ item: sec, weight: sec.totalMarketCapWeight })),
    bounds
  );

  return sectorRects.map((sRect) => {
    const showHeader = sRect.width >= 96 && sRect.height >= 48;
    const headerHeight = showHeader ? 22 : 0;
    const pad = 2;
    const innerBounds: LayoutBox = {
      x: sRect.x + pad,
      y: sRect.y + headerHeight + pad,
      width: Math.max(0, sRect.width - pad * 2),
      height: Math.max(0, sRect.height - headerHeight - pad * 2),
    };
    const groupStocks = bySector.get(sRect.item.name) ?? [];
    const children = computeSquarifiedTreemap(
      groupStocks.map((st) => ({ item: st, weight: st.marketCapWeight })),
      innerBounds
    );
    return {
      sector: sRect.item,
      box: { x: sRect.x, y: sRect.y, width: sRect.width, height: sRect.height },
      headerHeight,
      children,
    };
  });
}

export function getHeatmapScaleBounds(period: HeatmapPeriod): {
  maxAbsPct: number;
  stops: number[];
} {
  switch (period) {
    case '1W':
      return { maxAbsPct: 6, stops: [-6, -3, -1.5, 0, 1.5, 3, 6] };
    case '1M':
      return { maxAbsPct: 10, stops: [-10, -5, -2.5, 0, 2.5, 5, 10] };
    case '3M':
      return { maxAbsPct: 15, stops: [-15, -8, -3, 0, 3, 8, 15] };
    case '6M':
      return { maxAbsPct: 25, stops: [-25, -12, -5, 0, 5, 12, 25] };
    case '1Y':
      return { maxAbsPct: 40, stops: [-40, -20, -8, 0, 8, 20, 40] };
    case '1D':
    default:
      return { maxAbsPct: 4, stops: [-4, -2, -1, 0, 1, 2, 4] };
  }
}

export function getHeatmapTileColors(
  changePercent: number,
  period: HeatmapPeriod,
  isDark = true
): {
  bg: string;
  hoverBg: string;
  border: string;
  primaryText: string;
  pctText: string;
} {
  const { maxAbsPct } = getHeatmapScaleBounds(period);
  const abs = Math.abs(changePercent);
  const ratio = Math.min(1, abs / maxAbsPct);

  if (!isDark) {
    if (abs < 0.08) {
      return {
        bg: '#E2E8F0',
        hoverBg: '#CBD5E1',
        border: '#94A3B8',
        primaryText: '#0F172A',
        pctText: '#475569',
      };
    }

    if (changePercent > 0) {
      if (ratio >= 0.72) {
        return {
          bg: '#047857',
          hoverBg: '#065F46',
          border: '#059669',
          primaryText: '#FFFFFF',
          pctText: '#ECFDF5',
        };
      }
      if (ratio >= 0.4) {
        return {
          bg: '#10B981',
          hoverBg: '#059669',
          border: '#047857',
          primaryText: '#062C22',
          pctText: '#022C22',
        };
      }
      return {
        bg: '#D1FAE5',
        hoverBg: '#A7F3D0',
        border: '#6EE7B7',
        primaryText: '#064E3B',
        pctText: '#047857',
      };
    }

    if (ratio >= 0.72) {
      return {
        bg: '#B91C1C',
        hoverBg: '#991B1B',
        border: '#DC2626',
        primaryText: '#FFFFFF',
        pctText: '#FEF2F2',
      };
    }
    if (ratio >= 0.4) {
      return {
        bg: '#EF4444',
        hoverBg: '#DC2626',
        border: '#B91C1C',
        primaryText: '#FFFFFF',
        pctText: '#FEF2F2',
      };
    }
    return {
      bg: '#FEE2E2',
      hoverBg: '#FECACA',
      border: '#FCA5A5',
      primaryText: '#7F1D1D',
      pctText: '#B91C1C',
    };
  }

  if (abs < 0.08) {
    return {
      bg: '#161A1E',
      hoverBg: '#1E2329',
      border: '#272D35',
      primaryText: '#F2F4F5',
      pctText: '#A0A5AC',
    };
  }

  if (changePercent > 0) {
    if (ratio >= 0.72) {
      return {
        bg: '#006B44',
        hoverBg: '#007D50',
        border: '#00D084',
        primaryText: '#FFFFFF',
        pctText: '#C8FFE7',
      };
    }
    if (ratio >= 0.4) {
      return {
        bg: '#054F35',
        hoverBg: '#076141',
        border: '#00B372',
        primaryText: '#F2F4F5',
        pctText: '#7FF2C3',
      };
    }
    return {
      bg: '#083626',
      hoverBg: '#0B4632',
      border: '#0C6A49',
      primaryText: '#F2F4F5',
      pctText: '#00D084',
    };
  }

  // Negative return spectrum
  if (ratio >= 0.72) {
    return {
      bg: '#7D172B',
      hoverBg: '#921D34',
      border: '#FF4567',
      primaryText: '#FFFFFF',
      pctText: '#FFD1DA',
    };
  }
  if (ratio >= 0.4) {
    return {
      bg: '#5B1423',
      hoverBg: '#6E182A',
      border: '#D93454',
      primaryText: '#F2F4F5',
      pctText: '#FF9BAE',
    };
  }
  return {
    bg: '#3B111B',
    hoverBg: '#4A1522',
    border: '#7A2236',
    primaryText: '#F2F4F5',
    pctText: '#FF4567',
  };
}

export function getHeatmapTileVisibility(width: number, height: number): TileLabelTier {
  if (width >= 118 && height >= 72) return 'full';
  if (width >= 66 && height >= 42) return 'compact';
  if (width >= 38 && height >= 22) return 'ticker';
  return 'micro';
}
