import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, LayoutGrid, RefreshCw, Search, X } from 'lucide-react';
import type { NorthManIndexData } from '../../types/terminal';
import type {
  HeatmapApiResponse,
  HeatmapCapBucket,
  HeatmapMarket,
  HeatmapMode,
  HeatmapPeriod,
  HeatmapSectorNode,
  HeatmapStockNode,
} from '../../types/heatmap';
import { fetchHeatmapData } from '../../hooks/useEquityData';
import {
  formatCrores,
  formatINR,
  formatInternationalNumber,
  formatSignedPercent,
  formatTimestampIST,
} from '../../utils/formatters';
import {
  buildCombinedHeatmapLayout,
  computeSquarifiedTreemap,
  getHeatmapScaleBounds,
  getHeatmapTileColors,
  getHeatmapTileVisibility,
  type LayoutBox,
} from '../../utils/treemap';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { useSsrData } from '../../context/SsrDataContext';
import { cn } from '../../utils/cn';

interface SectorHeatmapProps {
  indices: NorthManIndexData[];
  numberFormat?: 'indian' | 'international';
  compact?: boolean;
}

const HEATMAP_MODES: Array<{ id: HeatmapMode; label: string; shortLabel: string }> = [
  { id: 'stock', label: 'Stock Heatmap', shortLabel: 'Stocks' },
  { id: 'sector', label: 'Sector Heatmap', shortLabel: 'Sectors' },
  { id: 'combined', label: 'Combined', shortLabel: 'Combined' },
];

const HEATMAP_MARKETS: Array<{ id: HeatmapMarket; label: string }> = [
  { id: 'india', label: 'India' },
  { id: 'us', label: 'United States' },
  { id: 'global', label: 'Global' },
];

const HEATMAP_PERIODS: HeatmapPeriod[] = ['1D', '1W', '1M', '3M', '6M', '1Y'];

const CAP_BUCKETS: HeatmapCapBucket[] = ['All', 'Large Cap', 'Mid Cap', 'Small Cap'];

function formatCurrencyPrice(value: number, currency: string): string {
  const code = currency.toUpperCase();
  if (code === 'INR') return formatINR(value, 2, 'indian');
  const symbol =
    code === 'USD'
      ? '$'
      : code === 'EUR'
        ? '€'
        : code === 'GBP'
          ? '£'
          : code === 'JPY'
            ? '¥'
            : `${code} `;
  return `${symbol}${formatInternationalNumber(value, code === 'JPY' ? 0 : 2)}`;
}

function formatCompactMarketCap(
  stock: { marketCapWeight: number; marketCapInrCr: number | null; marketCapNative: number; currency: string },
  mcapUnit: 'INR Cr' | 'USD',
  numberFormat: 'indian' | 'international'
): string {
  if (mcapUnit === 'INR Cr') {
    const cr = stock.marketCapInrCr ?? stock.marketCapWeight;
    if (cr >= 100000) {
      return `₹${(cr / 100000).toFixed(2)}L Cr`;
    }
    return formatCrores(cr, numberFormat);
  }
  const usd = stock.marketCapWeight;
  if (usd >= 1e12) return `$${(usd / 1e12).toFixed(2)}T`;
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(0)}M`;
  return `$${formatInternationalNumber(usd, 0)}`;
}

function formatSectorCap(
  sector: HeatmapSectorNode,
  mcapUnit: 'INR Cr' | 'USD',
  numberFormat: 'indian' | 'international'
): string {
  if (mcapUnit === 'INR Cr') {
    const cr = sector.totalMarketCapInrCr ?? sector.totalMarketCapWeight;
    if (cr >= 100000) return `₹${(cr / 100000).toFixed(2)}L Cr`;
    return formatCrores(cr, numberFormat);
  }
  const usd = sector.totalMarketCapWeight;
  if (usd >= 1e12) return `$${(usd / 1e12).toFixed(2)}T`;
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B`;
  return `$${(usd / 1e6).toFixed(0)}M`;
}

function formatVolume(vol: number | null): string {
  if (vol === null || !Number.isFinite(vol) || vol <= 0) return '—';
  if (vol >= 1e7) return `${(vol / 1e7).toFixed(2)} Cr`;
  if (vol >= 1e5) return `${(vol / 1e5).toFixed(2)} L`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(1)}K`;
  return String(Math.round(vol));
}

function buildFilteredSectorNodes(stocks: HeatmapStockNode[]): HeatmapSectorNode[] {
  const bySector = new Map<string, HeatmapStockNode[]>();
  for (const s of stocks) {
    const arr = bySector.get(s.sector) ?? [];
    arr.push(s);
    bySector.set(s.sector, arr);
  }

  return Array.from(bySector.entries())
    .map(([sectorName, list]) => {
      const totalWeight = list.reduce((sum, s) => sum + s.marketCapWeight, 0);
      const weightedRet =
        totalWeight > 0
          ? list.reduce((sum, s) => sum + s.changePercent * s.marketCapWeight, 0) / totalWeight
          : 0;
      const totalInrCr = list.reduce((sum, s) => sum + (s.marketCapInrCr ?? 0), 0);
      const sorted = [...list].sort((a, b) => b.changePercent - a.changePercent);
      const slug = sectorName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return {
        id: `sec-${slug}`,
        name: sectorName,
        slug,
        stockCount: list.length,
        advances: list.filter((s) => s.changePercent > 0).length,
        declines: list.filter((s) => s.changePercent < 0).length,
        totalMarketCapWeight: totalWeight,
        totalMarketCapInrCr: totalInrCr > 0 ? Number(totalInrCr.toFixed(2)) : null,
        changePercent: Number(weightedRet.toFixed(2)),
        topStock: sorted[0]
          ? { symbol: sorted[0].symbol, changePercent: sorted[0].changePercent }
          : null,
        worstStock: sorted[sorted.length - 1]
          ? {
              symbol: sorted[sorted.length - 1].symbol,
              changePercent: sorted[sorted.length - 1].changePercent,
            }
          : null,
        route:
          list[0]?.market === 'india'
            ? `/markets/industries/${encodeURIComponent(slug)}`
            : `/research?market=global&q=${encodeURIComponent(sorted[0]?.symbol ?? sectorName)}`,
      };
    })
    .sort((a, b) => b.totalMarketCapWeight - a.totalMarketCapWeight);
}

type HoveredTarget =
  | {
      kind: 'stock';
      stock: HeatmapStockNode;
      rect: LayoutBox;
    }
  | {
      kind: 'sector';
      sector: HeatmapSectorNode;
      rect: LayoutBox;
    };

export function SectorHeatmap({
  indices,
  numberFormat = 'indian',
  compact = false,
}: SectorHeatmapProps) {
  const ssrData = useSsrData();
  const ssrInitialHeatmap = ssrData?.path === '/' ? (ssrData.heatmapIndia1D ?? null) : null;
  const { isDark, chartPalette } = useResolvedTheme();
  const [mode, setMode] = useState<HeatmapMode>('stock');
  const [market, setMarket] = useState<HeatmapMarket>('india');
  const [period, setPeriod] = useState<HeatmapPeriod>('1D');
  const [capBucket, setCapBucket] = useState<HeatmapCapBucket>('All');
  const [sectorFilter, setSectorFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);

  const [data, setData] = useState<HeatmapApiResponse | null>(ssrInitialHeatmap);
  const [loading, setLoading] = useState(!ssrInitialHeatmap);
  const [error, setError] = useState<string | null>(null);
  const [hovered, setHovered] = useState<HoveredTarget | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: compact ? 358 : 960,
    height: compact ? 360 : 520,
  });

  // Measure treemap container dynamically via ResizeObserver
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact]);

  // Fetch market-cap-weighted treemap dataset from /api/heatmap
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchHeatmapData(market, period, controller.signal)
      .then((res) => {
        setData(res);
        setLoading(false);
        setHovered(null);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message || 'Unable to load market heatmap');
        setLoading(false);
      });

    return () => controller.abort();
  }, [market, period, reloadSeq]);

  // Reset sector filter when switching markets so stale sector names do not hide results
  const handleMarketChange = (nextMarket: HeatmapMarket) => {
    setMarket(nextMarket);
    setSectorFilter('All');
    setHovered(null);
  };

  // Fallback derived stock nodes from live NorthMan index constituents ONLY if API errors out before any data loads
  const fallbackStocks = useMemo<HeatmapStockNode[]>(() => {
    if (data || !indices.length) return [];
    const seen = new Set<string>();
    const rows: HeatmapStockNode[] = [];
    for (const idx of indices) {
      for (const c of idx.constituents) {
        if (seen.has(c.symbol) || !Number.isFinite(c.marketCapCr) || c.marketCapCr <= 0) continue;
        seen.add(c.symbol);
        rows.push({
          id: `fallback-${c.symbol}`,
          market: 'india',
          symbol: c.symbol,
          routeSymbol: c.symbol,
          name: c.name,
          exchange: 'NSE',
          country: 'India',
          sector: c.sector || idx.shortName,
          industry: c.sector || idx.name,
          currency: 'INR',
          price: c.price,
          priceInr: c.price,
          changePercent: c.changePercent,
          changeAbs: Number(((c.price * c.changePercent) / 100).toFixed(2)),
          marketCapWeight: c.marketCapCr,
          marketCapNative: c.marketCapCr,
          marketCapInrCr: c.marketCapCr,
          capBucket: c.marketCapCr >= 20000 ? 'Large Cap' : c.marketCapCr >= 5000 ? 'Mid Cap' : 'Small Cap',
          volume: null,
          lastUpdated: idx.lastUpdated,
          route: `/research?market=india&symbol=${encodeURIComponent(c.symbol)}`,
        });
      }
    }
    return rows.sort((a, b) => b.marketCapWeight - a.marketCapWeight);
  }, [data, indices]);

  const activeStocksBase = data?.stocks ?? fallbackStocks;
  const activeMcapUnit: 'INR Cr' | 'USD' = data?.mcapUnit ?? 'INR Cr';

  const availableSectors = useMemo(() => {
    if (data?.sectors?.length) return data.sectors;
    return Array.from(new Set(activeStocksBase.map((s) => s.sector))).sort();
  }, [data?.sectors, activeStocksBase]);

  // Apply Market Cap + Sector filters (note: Search highlights/dims rather than collapsing the market-cap layout unless user clears, OR let's filter cleanly when query >= 2? Highlighting + dimming keeps proportions accurate; showing exact match badge lets user see it right away!)
  const filteredStocks = useMemo(() => {
    return activeStocksBase.filter((s) => {
      if (capBucket !== 'All' && s.capBucket !== capBucket) return false;
      if (sectorFilter !== 'All' && s.sector !== sectorFilter) return false;
      return true;
    });
  }, [activeStocksBase, capBucket, sectorFilter]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const matchingIds = useMemo(() => {
    if (!normalizedQuery) return null;
    const set = new Set<string>();
    for (const s of filteredStocks) {
      if (
        s.symbol.toLowerCase().includes(normalizedQuery) ||
        s.name.toLowerCase().includes(normalizedQuery) ||
        s.sector.toLowerCase().includes(normalizedQuery) ||
        s.industry.toLowerCase().includes(normalizedQuery)
      ) {
        set.add(s.id);
      }
    }
    return set;
  }, [filteredStocks, normalizedQuery]);

  const filteredSectorNodes = useMemo(
    () => buildFilteredSectorNodes(filteredStocks),
    [filteredStocks]
  );

  // Squarified treemap layouts
  const stockRects = useMemo(() => {
    if (mode !== 'stock') return [];
    return computeSquarifiedTreemap(
      filteredStocks.map((s) => ({ item: s, weight: s.marketCapWeight })),
      { x: 0, y: 0, width: canvasSize.width, height: canvasSize.height }
    );
  }, [mode, filteredStocks, canvasSize.width, canvasSize.height]);

  const sectorRects = useMemo(() => {
    if (mode !== 'sector') return [];
    return computeSquarifiedTreemap(
      filteredSectorNodes.map((sec) => ({ item: sec, weight: sec.totalMarketCapWeight })),
      { x: 0, y: 0, width: canvasSize.width, height: canvasSize.height }
    );
  }, [mode, filteredSectorNodes, canvasSize.width, canvasSize.height]);

  const combinedGroups = useMemo(() => {
    if (mode !== 'combined') return [];
    return buildCombinedHeatmapLayout(filteredStocks, {
      x: 0,
      y: 0,
      width: canvasSize.width,
      height: canvasSize.height,
    });
  }, [mode, filteredStocks, canvasSize.width, canvasSize.height]);

  // Breadth stats for active filtered universe
  const breadth = useMemo(() => {
    const advances = filteredStocks.filter((s) => s.changePercent > 0).length;
    const declines = filteredStocks.filter((s) => s.changePercent < 0).length;
    const flat = filteredStocks.length - advances - declines;
    const total = Math.max(1, advances + declines);
    const advPct = Math.round((advances / total) * 100);
    return { advances, declines, flat, advPct };
  }, [filteredStocks]);

  const scaleBounds = useMemo(() => getHeatmapScaleBounds(period), [period]);

  // Tooltip quadrant positioning clamped inside container bounds
  const tooltipStyle = useMemo<React.CSSProperties | null>(() => {
    if (!hovered || compact) return null;
    const tipWidth = 286;
    const tipHeight = hovered.kind === 'stock' ? 186 : 164;
    const pad = 10;

    const targetRight = hovered.rect.x + hovered.rect.width;
    const placeRight = targetRight + tipWidth + pad <= canvasSize.width;
    const left = placeRight
      ? targetRight + 8
      : Math.max(pad, hovered.rect.x - tipWidth - 8);

    const top = Math.max(
      pad,
      Math.min(hovered.rect.y, canvasSize.height - tipHeight - pad)
    );

    return {
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
      width: `${tipWidth}px`,
    };
  }, [hovered, compact, canvasSize.width, canvasSize.height]);

  const activeFeedLabel =
    data?.feedStatus === 'live'
      ? 'Live Market Feed'
      : data?.feedStatus === 'delayed'
        ? 'Delayed Exchange Feed'
        : data?.feedStatus === 'closed' || data?.feedStatus === 'snapshot'
          ? 'Exchange Close Snapshot'
          : 'NorthMan Constituent Snapshot';

  const renderStockTile = (rect: (typeof stockRects)[number]) => {
    const stock = rect.item;
    const tier = getHeatmapTileVisibility(rect.width, rect.height);
    const colors = getHeatmapTileColors(stock.changePercent, period, isDark);
    const isMatched = matchingIds === null || matchingIds.has(stock.id);
    const isHovered = hovered?.kind === 'stock' && hovered.stock.id === stock.id;

    const tileContent = (
      <>
        {tier === 'full' && (
          <div className="flex h-full w-full flex-col justify-between overflow-hidden p-2">
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-1">
                <span
                  className="font-mono text-xs sm:text-[13px] font-bold tracking-tight truncate"
                  style={{ color: colors.primaryText }}
                >
                  {stock.symbol}
                </span>
                <span
                  className="font-mono text-[9px] uppercase shrink-0 opacity-80"
                  style={{ color: colors.primaryText }}
                >
                  {stock.exchange}
                </span>
              </div>
              <div
                className="mt-0.5 text-[10px] leading-tight truncate opacity-85"
                style={{ color: colors.primaryText }}
              >
                {stock.name}
              </div>
            </div>

            <div className="mt-1 flex items-baseline justify-between gap-1">
              <span
                className="font-mono text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap"
                style={{ color: colors.pctText }}
              >
                {formatSignedPercent(stock.changePercent)}
              </span>
              <span
                className="font-mono text-[9px] tabular-nums whitespace-nowrap opacity-75"
                style={{ color: colors.primaryText }}
              >
                {formatCompactMarketCap(stock, activeMcapUnit, numberFormat)}
              </span>
            </div>
          </div>
        )}

        {tier === 'compact' && (
          <div className="flex h-full w-full flex-col items-center justify-center overflow-hidden px-1 py-0.5 text-center">
            <span
              className="w-full truncate font-mono text-[11px] font-bold leading-tight"
              style={{ color: colors.primaryText }}
            >
              {stock.symbol}
            </span>
            <span
              className="mt-0.5 font-mono text-[10px] font-semibold tabular-nums leading-none whitespace-nowrap"
              style={{ color: colors.pctText }}
            >
              {formatSignedPercent(stock.changePercent, 1)}
            </span>
          </div>
        )}

        {tier === 'ticker' && (
          <div className="flex h-full w-full flex-col items-center justify-center overflow-hidden px-0.5 text-center">
            <span
              className="w-full truncate font-mono text-[9px] font-semibold leading-none"
              style={{ color: colors.primaryText }}
            >
              {stock.symbol}
            </span>
            {rect.height >= 32 && (
              <span
                className="mt-0.5 font-mono text-[8px] tabular-nums leading-none"
                style={{ color: colors.pctText }}
              >
                {formatSignedPercent(stock.changePercent, 1)}
              </span>
            )}
          </div>
        )}
      </>
    );

    const commonStyle: React.CSSProperties = {
      left: `${rect.x}px`,
      top: `${rect.y}px`,
      width: `${Math.max(1, rect.width - 1)}px`,
      height: `${Math.max(1, rect.height - 1)}px`,
      backgroundColor: isHovered ? colors.hoverBg : colors.bg,
      borderColor:
        matchingIds !== null && isMatched
          ? chartPalette.blue
          : isHovered
            ? chartPalette.text
            : colors.border,
      opacity: matchingIds !== null && !isMatched ? 0.22 : 1,
      zIndex: isHovered ? 20 : matchingIds !== null && isMatched ? 10 : 1,
    };

    const ariaLabel = `${stock.name} (${stock.symbol}), ${stock.sector}, ${period} return ${formatSignedPercent(stock.changePercent)}, market cap ${formatCompactMarketCap(stock, activeMcapUnit, numberFormat)}`;

    if (compact) {
      return (
        <button
          key={stock.id}
          type="button"
          onClick={() => setHovered({ kind: 'stock', stock, rect })}
          aria-label={ariaLabel}
          style={commonStyle}
          className="absolute overflow-hidden border text-left transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3185FF]"
        >
          {tileContent}
        </button>
      );
    }

    return (
      <Link
        key={stock.id}
        to={stock.route}
        onMouseEnter={() => setHovered({ kind: 'stock', stock, rect })}
        onFocus={() => setHovered({ kind: 'stock', stock, rect })}
        aria-label={ariaLabel}
        style={commonStyle}
        className="absolute overflow-hidden border transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3185FF]"
      >
        {tileContent}
      </Link>
    );
  };

  return (
    <section
      aria-labelledby="sector-heatmap-heading"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 sm:p-5 space-y-3"
      data-testid="sector-performance-heatmap"
    >
      {/* Top Header Row: Title + View Mode + Market + Period */}
      <div className="flex flex-col gap-2.5 sm:gap-3 border-b border-nm-border-subtle pb-3 sm:pb-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <LayoutGrid className="h-4 w-4 shrink-0 text-nm-green" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="sector-heatmap-heading"
                className="text-xs font-semibold uppercase tracking-[0.08em] text-nm-text-primary truncate"
              >
                Market Capitalisation Heatmap
              </h2>
              <p className="text-[11px] font-mono tabular-nums text-nm-text-muted truncate">
                Basis: Total Market Cap ({activeMcapUnit}) · {filteredStocks.length}
                {data?.evaluatedUniverseCount && data.evaluatedUniverseCount !== filteredStocks.length
                  ? ` / ${data.evaluatedUniverseCount}`
                  : ''}{' '}
                Equities · {activeFeedLabel}
                {data?.lastUpdated ? ` · ${formatTimestampIST(data.lastUpdated)}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
            {/* Market Selector */}
            <div
              className="inline-flex items-center rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 max-w-full overflow-x-auto no-scrollbar"
              role="group"
              aria-label="Heatmap market universe"
            >
              {HEATMAP_MARKETS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleMarketChange(m.id)}
                  className={cn(
                    'rounded-xs px-2 sm:px-2.5 py-1.5 sm:py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-0 shrink-0',
                    market === m.id
                      ? 'bg-nm-bg-card text-nm-green border border-nm-green/40'
                      : 'text-nm-text-muted hover:text-nm-text-secondary border border-transparent'
                  )}
                >
                  {compact && m.id === 'us' ? 'US' : m.label}
                </button>
              ))}
            </div>

            {/* Period Selector */}
            <div
              className="inline-flex items-center rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 max-w-full overflow-x-auto no-scrollbar"
              role="group"
              aria-label="Heatmap return period"
            >
              {HEATMAP_PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={cn(
                    'rounded-xs px-2 py-1.5 sm:py-1 font-mono text-[11px] font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-0 shrink-0',
                    period === p
                      ? 'bg-nm-bg-card text-nm-text-primary border border-nm-border'
                      : 'text-nm-text-muted hover:text-nm-text-secondary border border-transparent'
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Second Controls Row: View Mode Tabs + Cap Filter + Sector Select + Search */}
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5"
              role="tablist"
              aria-label="Heatmap view mode"
            >
              {HEATMAP_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  onClick={() => {
                    setMode(m.id);
                    setHovered(null);
                  }}
                  className={cn(
                    'rounded-xs px-2.5 py-1.5 sm:py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[36px] sm:min-h-0',
                    mode === m.id
                      ? 'bg-nm-bg-card text-nm-text-primary border border-nm-border'
                      : 'text-nm-text-muted hover:text-nm-text-secondary border border-transparent'
                  )}
                >
                  {compact ? m.shortLabel : m.label}
                </button>
              ))}
            </div>

            {/* Market Cap Filter */}
            <div
              className="inline-flex items-center rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 overflow-x-auto max-w-full"
              role="group"
              aria-label="Market capitalization bucket"
            >
              {CAP_BUCKETS.map((cap) => (
                <button
                  key={cap}
                  type="button"
                  onClick={() => setCapBucket(cap)}
                  className={cn(
                    'rounded-xs px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-0',
                    capBucket === cap
                      ? 'bg-nm-bg-card text-nm-blue border border-nm-blue/40'
                      : 'text-nm-text-muted hover:text-nm-text-secondary border border-transparent'
                  )}
                >
                  {cap === 'All' ? 'All Caps' : cap.replace(' Cap', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {/* Sector Filter */}
            <label className="sr-only" htmlFor={compact ? 'heatmap-sector-mobile' : 'heatmap-sector-desktop'}>
              Filter by sector
            </label>
            <select
              id={compact ? 'heatmap-sector-mobile' : 'heatmap-sector-desktop'}
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-1.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none min-h-[38px] sm:min-h-[32px]"
            >
              <option value="All">All Sectors ({availableSectors.length})</option>
              {availableSectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            {/* Company / Ticker Search */}
            <div className="relative flex-1 sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nm-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Highlight ticker or company..."
                aria-label="Highlight ticker or company in heatmap"
                className="w-full rounded border border-nm-border-subtle bg-nm-bg-secondary pl-8 pr-7 py-1.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none min-h-[38px] sm:min-h-[32px]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear heatmap search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-nm-text-muted hover:text-nm-text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {matchingIds !== null && (
          <div className="flex items-center justify-between text-[11px] font-mono text-nm-text-secondary">
            <span>
              Highlighting <span className="text-nm-blue font-semibold">{matchingIds.size}</span>{' '}
              matching {matchingIds.size === 1 ? 'equity' : 'equities'} for &ldquo;{searchQuery.trim()}&rdquo;
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-nm-text-muted hover:text-nm-text-primary underline"
            >
              Clear filter
            </button>
          </div>
        )}
      </div>

      {/* Treemap Canvas Area */}
      <div
        ref={canvasRef}
        onMouseLeave={() => {
          if (!compact) setHovered(null);
        }}
        className={cn(
          'relative w-full overflow-hidden rounded border border-nm-border-subtle bg-nm-bg-secondary',
          compact ? 'h-[300px] sm:h-[340px]' : 'h-[520px]'
        )}
      >
        {loading && !data && fallbackStocks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-nm-text-muted">
            <RefreshCw className="h-4 w-4 animate-spin text-nm-green" />
            <span>Computing market-cap-weighted treemap for {market.toUpperCase()} ({period})...</span>
          </div>
        ) : error && !data && fallbackStocks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-xs text-nm-text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => setReloadSeq((n) => n + 1)}
              className="rounded border border-nm-border bg-nm-bg-elevated px-3 py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-green"
            >
              Retry Heatmap Feed
            </button>
          </div>
        ) : filteredStocks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 px-4 text-center">
            <p className="text-xs text-nm-text-secondary">
              No listed equities matched the current cap &amp; sector filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setCapBucket('All');
                setSectorFilter('All');
                setSearchQuery('');
              }}
              className="rounded border border-nm-border bg-nm-bg-elevated px-3 py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-green"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            {mode === 'stock' && stockRects.map((rect) => renderStockTile(rect))}

            {mode === 'sector' &&
              sectorRects.map((rect) => {
                const sec = rect.item;
                const tier = getHeatmapTileVisibility(rect.width, rect.height);
                const colors = getHeatmapTileColors(sec.changePercent, period, isDark);
                const isHovered = hovered?.kind === 'sector' && hovered.sector.id === sec.id;
                const matchesSearch =
                  normalizedQuery === '' ||
                  sec.name.toLowerCase().includes(normalizedQuery) ||
                  (sec.topStock?.symbol.toLowerCase().includes(normalizedQuery) ?? false);

                const content = (
                  <>
                    {tier === 'full' && (
                      <div className="flex h-full w-full flex-col justify-between overflow-hidden p-2.5">
                        <div className="min-w-0">
                          <div
                            className="text-xs sm:text-sm font-semibold truncate"
                            style={{ color: colors.primaryText }}
                          >
                            {sec.name}
                          </div>
                          <div
                            className="mt-0.5 font-mono text-[10px] tabular-nums opacity-75"
                            style={{ color: colors.primaryText }}
                          >
                            {sec.stockCount} cos · {sec.advances}A/{sec.declines}D
                          </div>
                        </div>

                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <span
                            className="font-mono text-sm sm:text-base font-bold tabular-nums whitespace-nowrap"
                            style={{ color: colors.pctText }}
                          >
                            {formatSignedPercent(sec.changePercent)}
                          </span>
                          <span
                            className="font-mono text-[10px] tabular-nums truncate opacity-80"
                            style={{ color: colors.primaryText }}
                          >
                            {formatSectorCap(sec, activeMcapUnit, numberFormat)}
                          </span>
                        </div>
                      </div>
                    )}
                    {tier === 'compact' && (
                      <div className="flex h-full w-full flex-col items-center justify-center overflow-hidden p-1 text-center">
                        <span
                          className="w-full truncate text-[11px] font-semibold"
                          style={{ color: colors.primaryText }}
                        >
                          {sec.name}
                        </span>
                        <span
                          className="mt-0.5 font-mono text-[10px] font-semibold tabular-nums"
                          style={{ color: colors.pctText }}
                        >
                          {formatSignedPercent(sec.changePercent, 1)}
                        </span>
                      </div>
                    )}
                    {tier === 'ticker' && (
                      <div className="flex h-full w-full items-center justify-center overflow-hidden px-1 text-center">
                        <span
                          className="w-full truncate text-[9px] font-semibold"
                          style={{ color: colors.primaryText }}
                        >
                          {sec.name}
                        </span>
                      </div>
                    )}
                  </>
                );

                const style: React.CSSProperties = {
                  left: `${rect.x}px`,
                  top: `${rect.y}px`,
                  width: `${Math.max(1, rect.width - 1)}px`,
                  height: `${Math.max(1, rect.height - 1)}px`,
                  backgroundColor: isHovered ? colors.hoverBg : colors.bg,
                  borderColor:
                    normalizedQuery && matchesSearch
                      ? chartPalette.blue
                      : isHovered
                        ? chartPalette.text
                        : colors.border,
                  opacity: normalizedQuery && !matchesSearch ? 0.25 : 1,
                  zIndex: isHovered ? 20 : 1,
                };

                const ariaLabel = `${sec.name} sector, ${sec.stockCount} equities, weighted ${period} return ${formatSignedPercent(sec.changePercent)}`;

                if (compact) {
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setHovered({ kind: 'sector', sector: sec, rect })}
                      aria-label={ariaLabel}
                      style={style}
                      className="absolute overflow-hidden border text-left transition-opacity"
                    >
                      {content}
                    </button>
                  );
                }

                return (
                  <Link
                    key={sec.id}
                    to={sec.route}
                    onMouseEnter={() => setHovered({ kind: 'sector', sector: sec, rect })}
                    onFocus={() => setHovered({ kind: 'sector', sector: sec, rect })}
                    aria-label={ariaLabel}
                    style={style}
                    className="absolute overflow-hidden border transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-blue"
                  >
                    {content}
                  </Link>
                );
              })}

            {mode === 'combined' && (
              <>
                {combinedGroups.map((group) => {
                  const secColors = getHeatmapTileColors(group.sector.changePercent, period, isDark);
                  return (
                    <div
                      key={group.sector.id}
                      style={{
                        left: `${group.box.x}px`,
                        top: `${group.box.y}px`,
                        width: `${Math.max(2, group.box.width - 2)}px`,
                        height: `${Math.max(2, group.box.height - 2)}px`,
                      }}
                      className="absolute border border-nm-border bg-nm-bg-secondary overflow-hidden"
                    >
                      {group.headerHeight > 0 && (
                        <Link
                          to={group.sector.route}
                          onMouseEnter={() =>
                            setHovered({ kind: 'sector', sector: group.sector, rect: group.box })
                          }
                          className="flex h-[22px] items-center justify-between gap-1.5 border-b border-nm-border-subtle bg-nm-bg-card px-1.5 hover:bg-nm-bg-hover"
                        >
                          <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-nm-text-primary truncate">
                            {group.sector.name}
                          </span>
                          <span
                            className="font-mono text-[10px] font-semibold tabular-nums shrink-0"
                            style={{ color: secColors.pctText }}
                          >
                            {formatSignedPercent(group.sector.changePercent, 1)}
                          </span>
                        </Link>
                      )}
                    </div>
                  );
                })}

                {combinedGroups.flatMap((group) =>
                  group.children.map((rect) => renderStockTile(rect))
                )}
              </>
            )}

            {/* Loading Overlay during market/period switch while keeping previous treemap visible */}
            {loading && data && (
              <div className="pointer-events-none absolute right-2.5 top-2.5 z-30 flex items-center gap-1.5 rounded border border-nm-border bg-nm-bg-card/95 px-2.5 py-1 text-[11px] font-mono text-nm-text-secondary">
                <RefreshCw className="h-3 w-3 animate-spin text-nm-green" />
                <span>Updating {period}...</span>
              </div>
            )}

            {/* Rich Desktop Hover Tooltip (clamped inside treemap bounds) */}
            {hovered && tooltipStyle && !compact && (
              <div
                role="status"
                style={tooltipStyle}
                className="pointer-events-none absolute z-40 rounded-md border border-nm-border bg-nm-bg-card/96 p-3 shadow-2xl backdrop-blur-xs space-y-2"
              >
                {hovered.kind === 'stock' ? (
                  <>
                    <div className="flex items-start justify-between gap-2 border-b border-nm-border-subtle pb-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-nm-text-primary">
                            {hovered.stock.symbol}
                          </span>
                          <span className="text-[10px] font-mono text-nm-text-muted">
                            {hovered.stock.exchange} · {hovered.stock.country}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-nm-text-secondary truncate">
                          {hovered.stock.name}
                        </div>
                        <div className="text-[10px] text-nm-text-muted truncate">
                          {hovered.stock.sector} · {hovered.stock.industry}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'font-mono text-sm font-bold tabular-nums shrink-0',
                          hovered.stock.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                        )}
                      >
                        {formatSignedPercent(hovered.stock.changePercent)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                      <div>
                        <div className="text-[10px] text-nm-text-muted">Current Price</div>
                        <div className="font-mono tabular-nums text-nm-text-primary font-medium">
                          {formatCurrencyPrice(hovered.stock.price, hovered.stock.currency)}
                        </div>
                        {hovered.stock.currency !== 'INR' && hovered.stock.priceInr !== null && (
                          <div className="font-mono text-[10px] tabular-nums text-nm-text-secondary">
                            ≈ {formatINR(hovered.stock.priceInr, 2, numberFormat)}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-[10px] text-nm-text-muted">Total Market Cap</div>
                        <div className="font-mono tabular-nums text-nm-text-primary font-medium">
                          {formatCompactMarketCap(hovered.stock, activeMcapUnit, numberFormat)}
                        </div>
                        <div className="text-[10px] text-nm-text-muted">{hovered.stock.capBucket}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-nm-text-muted">{period} Change</div>
                        <div
                          className={cn(
                            'font-mono tabular-nums',
                            hovered.stock.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                          )}
                        >
                          {hovered.stock.changeAbs !== null
                            ? `${hovered.stock.changeAbs >= 0 ? '+' : ''}${hovered.stock.changeAbs.toFixed(2)} (${formatSignedPercent(hovered.stock.changePercent)})`
                            : formatSignedPercent(hovered.stock.changePercent)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-nm-text-muted">Session Volume</div>
                        <div className="font-mono tabular-nums text-nm-text-secondary">
                          {formatVolume(hovered.stock.volume)}
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-nm-border-subtle pt-1.5 text-[10px] font-mono text-nm-green">
                      Click tile to open fundamental research →
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2 border-b border-nm-border-subtle pb-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-nm-text-primary truncate">
                          {hovered.sector.name}
                        </div>
                        <div className="text-[10px] font-mono text-nm-text-muted">
                          {hovered.sector.stockCount} Constituents · {hovered.sector.advances} Adv /{' '}
                          {hovered.sector.declines} Dec
                        </div>
                      </div>
                      <span
                        className={cn(
                          'font-mono text-sm font-bold tabular-nums shrink-0',
                          hovered.sector.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                        )}
                      >
                        {formatSignedPercent(hovered.sector.changePercent)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                      <div>
                        <div className="text-[10px] text-nm-text-muted">Sector Market Cap</div>
                        <div className="font-mono tabular-nums text-nm-text-primary font-medium">
                          {formatSectorCap(hovered.sector, activeMcapUnit, numberFormat)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-nm-text-muted">Top Leader ({period})</div>
                        <div className="font-mono tabular-nums text-nm-green">
                          {hovered.sector.topStock
                            ? `${hovered.sector.topStock.symbol} ${formatSignedPercent(hovered.sector.topStock.changePercent, 1)}`
                            : '—'}
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-nm-border-subtle pt-1.5 text-[10px] font-mono text-nm-blue">
                      Click sector tile to explore constituents →
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Mobile Tap-to-Inspect Drawer Strip (renders when a tile is tapped on compact screens) */}
      {compact && hovered && (
        <div className="rounded border border-nm-border bg-nm-bg-secondary p-3 flex items-center justify-between gap-3">
          {hovered.kind === 'stock' ? (
            <>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-nm-text-primary">
                    {hovered.stock.symbol}
                  </span>
                  <span
                    className={cn(
                      'font-mono text-xs font-semibold tabular-nums',
                      hovered.stock.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                    )}
                  >
                    {formatSignedPercent(hovered.stock.changePercent)} ({period})
                  </span>
                </div>
                <div className="text-[11px] text-nm-text-secondary truncate">
                  {hovered.stock.name} · {formatCurrencyPrice(hovered.stock.price, hovered.stock.currency)} ·{' '}
                  {formatCompactMarketCap(hovered.stock, activeMcapUnit, numberFormat)}
                </div>
              </div>
              <Link
                to={hovered.stock.route}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded border border-nm-green/40 bg-nm-green/10 px-3 text-xs font-semibold text-nm-green"
              >
                <span>Research</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </>
          ) : (
            <>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-nm-text-primary truncate">
                    {hovered.sector.name}
                  </span>
                  <span
                    className={cn(
                      'font-mono text-xs font-semibold tabular-nums shrink-0',
                      hovered.sector.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                    )}
                  >
                    {formatSignedPercent(hovered.sector.changePercent)}
                  </span>
                </div>
                <div className="text-[11px] text-nm-text-secondary truncate">
                  {hovered.sector.stockCount} equities ·{' '}
                  {formatSectorCap(hovered.sector, activeMcapUnit, numberFormat)}
                </div>
              </div>
              <Link
                to={hovered.sector.route}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded border border-nm-blue/40 bg-nm-blue/10 px-3 text-xs font-semibold text-nm-blue"
              >
                <span>Explore</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}
        </div>
      )}

      {/* Bottom Dynamic Return Scale Legend + Market Breadth */}
      <div className="flex flex-col gap-3 border-t border-nm-border-subtle pt-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Market Breadth Bar */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums whitespace-nowrap">
            <span className="text-nm-text-muted">Breadth:</span>
            <span className="text-nm-green font-medium">{breadth.advances} Adv</span>
            <span className="text-nm-text-muted">/</span>
            <span className="text-nm-red font-medium">{breadth.declines} Dec</span>
          </div>
          <div className="flex h-1.5 w-28 sm:w-40 overflow-hidden rounded-full bg-nm-bg-elevated">
            <div
              className="bg-nm-green transition-all"
              style={{ width: `${breadth.advPct}%` }}
            />
            <div
              className="bg-nm-red transition-all"
              style={{ width: `${100 - breadth.advPct}%` }}
            />
          </div>
          <span className="font-mono text-[11px] tabular-nums text-nm-text-secondary">
            {breadth.advPct}%
          </span>
        </div>

        {/* Dynamic Color Scale Legend Matching Active Timeframe */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-mono uppercase tracking-[0.06em] text-nm-text-muted">
            {period} Scale:
          </span>
          {scaleBounds.stops.map((stop, idx) => {
            const swatch = getHeatmapTileColors(stop, period, isDark);
            const label =
              idx === 0
                ? `≤${stop}%`
                : idx === scaleBounds.stops.length - 1
                  ? `≥+${stop}%`
                  : stop > 0
                    ? `+${stop}%`
                    : `${stop}%`;
            return (
              <span
                key={stop}
                style={{
                  backgroundColor: swatch.bg,
                  borderColor: swatch.border,
                  color: swatch.pctText,
                }}
                className="inline-flex items-center justify-center rounded-xs border px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>

      {data?.coverageNote && (
        <div className="text-[10px] text-nm-text-muted leading-relaxed">
          {data.coverageNote}
        </div>
      )}
    </section>
  );
}
