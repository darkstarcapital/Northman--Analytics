import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { NM_MOTION_EASE, NM_MOTION_SPRING, backdropVariants, sheetVariants, useNmReducedMotion } from '../../motion';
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
import { useTerminalData } from '../../hooks/useTerminalData';
import { isQuoteNewerOrEqual } from '../../lib/liveQuotePipeline';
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
  const { liveQuotesBySymbol } = useTerminalData();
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: compact ? 358 : 960,
    height: compact ? 236 : 520,
  });

  // Escape dismissal & body scroll lock when mobile filter sheet is open
  useEffect(() => {
    if (!filtersOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltersOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [filtersOpen]);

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
  }, [compact, expanded]);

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

  const activeStocksBase = useMemo(() => {
    const raw = data?.stocks ?? fallbackStocks;
    if (market !== 'india' || period !== '1D') return raw;
    let changed = false;
    const next = raw.map((s) => {
      const sym = s.symbol.toUpperCase();
      const tick = liveQuotesBySymbol[sym];
      if (!tick || !isQuoteNewerOrEqual(s.lastUpdated, tick)) return s;
      if (
        tick.price === s.price &&
        (tick.changePercent ?? s.changePercent) === s.changePercent
      ) {
        return s;
      }
      changed = true;
      return {
        ...s,
        price: tick.price,
        priceInr: tick.price,
        changePercent: tick.changePercent ?? s.changePercent,
        changeAbs: tick.changeAbs ?? s.changeAbs,
        lastUpdated: tick.sourceTimestamp ?? s.lastUpdated,
      };
    });
    return changed ? next : raw;
  }, [data?.stocks, fallbackStocks, market, period, liveQuotesBySymbol]);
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

  const reducedMotion = useNmReducedMotion();

  const isCompactTopSubset = compact && !expanded && filteredStocks.length > 18;
  const visibleHeatmapStocks = useMemo(() => {
    if (!isCompactTopSubset) return filteredStocks;
    return [...filteredStocks]
      .sort((a, b) => b.marketCapWeight - a.marketCapWeight)
      .slice(0, 18);
  }, [filteredStocks, isCompactTopSubset]);

  const formatDisplaySymbol = (symbol: string): string => {
    const clean = symbol.trim().toUpperCase();
    if (clean === 'HINDUNILVR') return 'HUL';
    if (clean === 'KOTAKBANK') return 'KOTAK';
    if (clean === 'HINDALCO') return 'HINDALCO';
    if (clean === 'BHARTIARTL' || clean === 'BHARTIAIRTEL') return 'AIRTEL';
    if (clean === 'ICICIBANK') return 'ICICI';
    if (clean === 'BAJFINANCE') return 'BAJFIN';
    if (clean === 'SUNPHARMA') return 'SUN';
    return symbol;
  };

  // Squarified treemap layouts
  const stockRects = useMemo(() => {
    if (mode !== 'stock') return [];
    return computeSquarifiedTreemap(
      visibleHeatmapStocks.map((s) => ({ item: s, weight: s.marketCapWeight })),
      { x: 0, y: 0, width: canvasSize.width, height: canvasSize.height }
    );
  }, [mode, visibleHeatmapStocks, canvasSize.width, canvasSize.height]);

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
    const displaySymbol = formatDisplaySymbol(stock.symbol);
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
                  {displaySymbol}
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
              {displaySymbol}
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
              {displaySymbol}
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
          className="absolute overflow-hidden border text-left transition-[opacity,transform,filter] duration-150 active:brightness-115 active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3185FF]"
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
        className="absolute overflow-hidden border transition-[opacity,transform,filter] duration-150 active:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#3185FF]"
      >
        {tileContent}
      </Link>
    );
  };

  const activeAdvancedFilterCount =
    (mode !== 'stock' ? 1 : 0) +
    (capBucket !== 'All' ? 1 : 0) +
    (sectorFilter !== 'All' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const hasActiveAdvancedFilters = activeAdvancedFilterCount > 0;

  const resetAdvancedFilters = () => {
    setMode('stock');
    setCapBucket('All');
    setSectorFilter('All');
    setSearchQuery('');
    setHovered(null);
  };

  return (
    <section
      aria-labelledby="sector-heatmap-heading"
      className={cn(
        'rounded-lg md:rounded-md border border-nm-border-subtle bg-nm-bg-card',
        compact ? 'p-2.5 space-y-2' : 'p-5 space-y-3'
      )}
      data-testid="sector-performance-heatmap"
    >
      {compact ? (
        /* ===== COMPACT MOBILE HEADER + SINGLE-LINE CONTROL STRIP (~76-84px total) ===== */
        <div className="space-y-2 border-b border-nm-border-subtle pb-2" data-testid="heatmap-compact-controls">
          {/* Row 1: Icon + Title + concise summary + Expand toggle */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-nm-green" aria-hidden="true" />
              <h2
                id="sector-heatmap-heading"
                className="text-[12.5px] font-semibold tracking-tight text-nm-text-primary whitespace-nowrap"
              >
                Market Heatmap
              </h2>
              <span className="text-nm-text-muted/60 text-[11px]" aria-hidden="true">·</span>
              <span className="text-[10.5px] font-mono tabular-nums text-nm-text-muted dark:text-slate-400 truncate">
                {isCompactTopSubset ? `Top 18 of ${filteredStocks.length}` : filteredStocks.length} · {activeMcapUnit === 'INR Cr' ? 'INR' : 'USD'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-label={expanded ? 'Collapse heatmap height' : 'Expand heatmap height'}
              data-testid="heatmap-expand-toggle"
              className="nm-interactive-subtle inline-flex h-7 shrink-0 items-center gap-1 rounded border border-transparent px-2 text-[11px] font-medium text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary cursor-pointer"
            >
              {expanded ? (
                <>
                  <Minimize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Compact</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Expand</span>
                </>
              )}
            </button>
          </div>

          {/* Row 2: Single-line Market selector + Period selector + Filters button */}
          <div className="flex items-center justify-between gap-1.5">
            <div
              className="inline-flex min-w-0 items-center rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5"
              role="group"
              aria-label="Heatmap market universe"
            >
              {HEATMAP_MARKETS.map((m) => {
                const isActive = market === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleMarketChange(m.id)}
                    className={cn(
                      'relative rounded-xs px-2 min-[380px]:px-2.5 h-7 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors',
                      isActive ? 'text-nm-green' : 'text-nm-text-muted dark:text-slate-400 hover:text-nm-text-secondary'
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="heatmap-market-pill-mobile"
                        transition={NM_MOTION_SPRING.nav}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xs border border-nm-green/35 bg-nm-bg-card"
                      />
                    )}
                    <span className="relative z-10">{m.id === 'us' ? 'US' : m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <label className="sr-only" htmlFor="heatmap-period-mobile">
                Return period
              </label>
              <select
                id="heatmap-period-mobile"
                value={period}
                onChange={(e) => setPeriod(e.target.value as HeatmapPeriod)}
                aria-label="Heatmap return period"
                data-testid="heatmap-mobile-period-select"
                className="nm-interactive h-8 rounded border border-nm-border-subtle bg-nm-bg-secondary px-1.5 font-mono text-[11px] font-medium text-nm-text-primary focus:border-nm-green focus:outline-none cursor-pointer"
              >
                {HEATMAP_PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={filtersOpen}
                data-testid="heatmap-filters-btn"
                className={cn(
                  'nm-interactive inline-flex h-8 items-center gap-1 rounded border px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0',
                  hasActiveAdvancedFilters
                    ? 'border-nm-green/45 bg-nm-green/10 text-nm-green'
                    : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="hidden min-[350px]:inline">Filters</span>
                {hasActiveAdvancedFilters && (
                  <span className="font-mono text-[10px] tabular-nums">
                    {activeAdvancedFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {matchingIds !== null && (
            <div className="flex items-center justify-between text-[10.5px] font-mono text-nm-text-secondary">
              <span className="truncate">
                Match: <span className="text-nm-blue font-semibold">{matchingIds.size}</span> for &ldquo;{searchQuery.trim()}&rdquo;
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="shrink-0 text-nm-text-muted hover:text-nm-text-primary underline ml-2"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      ) : (
        /* ===== DESKTOP FULL HEADER & DIRECT CONTROLS ===== */
        <div className="flex flex-col gap-3 border-b border-nm-border-subtle pb-3.5">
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

            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {/* Market Selector */}
              <div
                className="inline-flex items-center rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 max-w-full overflow-x-auto no-scrollbar"
                role="group"
                aria-label="Heatmap market universe"
              >
                {HEATMAP_MARKETS.map((m) => {
                  const isActive = market === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleMarketChange(m.id)}
                      className={cn(
                        'relative rounded-xs px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors',
                        isActive ? 'text-nm-green' : 'text-nm-text-muted dark:text-slate-400 hover:text-nm-text-secondary'
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="heatmap-market-pill-desktop"
                          transition={NM_MOTION_SPRING.nav}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-xs border border-nm-green/40 bg-nm-bg-card"
                        />
                      )}
                      <span className="relative z-10">{m.label}</span>
                    </button>
                  );
                })}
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
                      'nm-interactive-subtle rounded-xs px-2 py-1 font-mono text-[11px] font-medium tabular-nums cursor-pointer whitespace-nowrap shrink-0',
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
                {HEATMAP_MODES.map((m) => {
                  const isActive = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setMode(m.id);
                        setHovered(null);
                      }}
                      className={cn(
                        'relative rounded-xs px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors',
                        isActive ? 'text-nm-text-primary' : 'text-nm-text-muted dark:text-slate-400 hover:text-nm-text-secondary'
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="heatmap-mode-pill-desktop"
                          transition={NM_MOTION_SPRING.nav}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-xs border border-nm-border bg-nm-bg-card"
                        />
                      )}
                      <span className="relative z-10">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Market Cap Filter */}
              <div
                className="inline-flex items-center rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 overflow-x-auto no-scrollbar max-w-full"
                role="group"
                aria-label="Market capitalization bucket"
              >
                {CAP_BUCKETS.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setCapBucket(cap)}
                    className={cn(
                      'nm-interactive-subtle rounded-xs px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap',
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
              <label className="sr-only" htmlFor="heatmap-sector-desktop">
                Filter by sector
              </label>
              <select
                id="heatmap-sector-desktop"
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-1.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none min-h-[32px]"
              >
                <option value="All">All Sectors ({availableSectors.length})</option>
                {availableSectors.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>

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
                  className="w-full rounded border border-nm-border-subtle bg-nm-bg-secondary pl-8 pr-7 py-1.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none min-h-[32px]"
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
      )}

      {/* Treemap Canvas Area */}
      <div
        ref={canvasRef}
        onMouseLeave={() => {
          if (!compact) setHovered(null);
        }}
        className={cn(
          'relative w-full overflow-hidden rounded border border-nm-border-subtle bg-nm-bg-secondary transition-[height] duration-200 ease-out',
          compact ? (expanded ? 'h-[440px]' : 'h-[236px]') : 'h-[520px]'
        )}
      >
        {loading && !data && fallbackStocks.length === 0 ? (
          <div className="relative grid h-full w-full grid-cols-4 grid-rows-3 gap-1 p-1">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((cell) => (
              <div
                key={cell}
                className={cn(
                  'rounded-xs bg-nm-bg-elevated nm-shimmer',
                  cell === 0 && 'col-span-2 row-span-2',
                  cell === 1 && 'col-span-2'
                )}
              />
            ))}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="inline-flex items-center gap-2 rounded-md border border-nm-border bg-nm-bg-card/90 px-3 py-1.5 text-xs text-nm-text-secondary backdrop-blur-xs">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-nm-green" />
                <span>Loading {market.toUpperCase()} ({period})...</span>
              </div>
            </div>
          </div>
        ) : error && !data && fallbackStocks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-xs text-nm-text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => setReloadSeq((n) => n + 1)}
              className="nm-interactive rounded border border-nm-border bg-nm-bg-elevated px-3 py-1.5 text-xs font-medium text-nm-text-primary cursor-pointer"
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
              className="nm-interactive rounded border border-nm-border bg-nm-bg-elevated px-3 py-1.5 text-xs font-medium text-nm-text-primary cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            <motion.div
              key={`${market}-${mode}-${isCompactTopSubset ? 'top18' : 'all'}`}
              initial={reducedMotion ? false : { opacity: 0.35, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.22, ease: NM_MOTION_EASE.out }}
              className="relative h-full w-full"
            >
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
            </motion.div>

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
      <AnimatePresence initial={false}>
        {compact && hovered && (
          <motion.div
            key="heatmap-inspect-strip"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: NM_MOTION_EASE.settle } }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.12, ease: NM_MOTION_EASE.exit } }}
            className="rounded border border-nm-border bg-nm-bg-secondary p-3 flex items-center justify-between gap-3"
          >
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Dynamic Return Scale Legend + Market Breadth */}
      <div
        className={cn(
          'flex flex-col border-t border-nm-border-subtle lg:flex-row lg:items-center lg:justify-between',
          compact ? 'gap-2 pt-2' : 'gap-3 pt-3'
        )}
      >
        {/* Market Breadth Bar */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-mono tabular-nums whitespace-nowrap">
            <span className="text-nm-text-secondary dark:text-slate-400">
              Heatmap Breadth · {filteredStocks.length} stocks
            </span>
            <span className="text-nm-text-muted/60" aria-hidden="true">·</span>
            <span className="text-nm-green font-medium">{breadth.advances}A</span>
            <span className="text-nm-text-muted">/</span>
            <span className="text-nm-red font-medium">{breadth.declines}D</span>
            {breadth.flat > 0 && (
              <>
                <span className="text-nm-text-muted">/</span>
                <span className="text-slate-400 font-medium">{breadth.flat}U</span>
              </>
            )}
          </div>
          <div className="flex h-1.5 flex-1 min-w-[72px] sm:flex-none sm:w-36 max-w-[160px] overflow-hidden rounded-full bg-nm-bg-elevated">
            <motion.div
              className="bg-nm-green h-full origin-left"
              style={{ width: `${breadth.advPct}%` }}
              initial={reducedMotion ? false : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.55, ease: NM_MOTION_EASE.out }}
            />
            <motion.div
              className="bg-nm-red h-full origin-left"
              style={{ width: `${100 - breadth.advPct}%` }}
              initial={reducedMotion ? false : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.55, delay: 0.08, ease: NM_MOTION_EASE.out }}
            />
          </div>
          <span className="font-mono text-[10.5px] sm:text-[11px] tabular-nums text-nm-text-secondary dark:text-slate-300">
            {breadth.advPct}%
          </span>
        </div>

        {/* Dynamic Color Scale Legend Matching Active Timeframe */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar sm:flex-wrap sm:gap-1.5">
          <span className="mr-0.5 text-[10px] font-mono text-nm-text-muted shrink-0">
            {period}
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
                className="inline-flex shrink-0 items-center justify-center rounded-xs border px-1.5 py-0.5 font-mono text-[9.5px] sm:text-[10px] tabular-nums"
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>

      {compact && (
        <div className="text-[10px] font-mono tabular-nums text-nm-text-muted dark:text-slate-400 truncate">
          {activeFeedLabel}
          {data?.lastUpdated ? ` · ${formatTimestampIST(data.lastUpdated)}` : ''}
        </div>
      )}

      {!compact && data?.coverageNote && (
        <div className="text-[10px] text-nm-text-muted leading-relaxed">
          {data.coverageNote}
        </div>
      )}

      {/* Mobile Advanced Filters Bottom Sheet */}
      <AnimatePresence>
        {compact && filtersOpen && (
          <motion.div
            key="heatmap-filters-backdrop"
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px]"
            onClick={() => setFiltersOpen(false)}
          >
            <motion.div
              key="heatmap-filters-sheet"
              variants={sheetVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              role="dialog"
              aria-modal="true"
              aria-label="Heatmap filters"
              data-testid="heatmap-filters-sheet"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-t-xl border-t border-nm-border bg-nm-bg-card px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4 max-h-[85dvh] overflow-y-auto"
            >
            <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-nm-text-primary">Heatmap Filters</h3>
                <p className="text-[11px] text-nm-text-muted">
                  {filteredStocks.length} equities · {activeFeedLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="Close heatmap filters"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-nm-text-secondary hover:bg-nm-bg-elevated hover:text-nm-text-primary cursor-pointer"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            {/* View Mode */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-nm-text-secondary">View mode</div>
              <div
                className="grid grid-cols-3 gap-1.5 rounded-lg border border-nm-border-subtle bg-nm-bg-secondary p-1"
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
                      'min-h-[38px] rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                      mode === m.id
                        ? 'bg-nm-bg-card text-nm-text-primary border border-nm-border'
                        : 'text-nm-text-muted hover:text-nm-text-secondary border border-transparent'
                    )}
                  >
                    {m.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Period */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-nm-text-secondary">Return period</div>
              <div className="grid grid-cols-6 gap-1 rounded-lg border border-nm-border-subtle bg-nm-bg-secondary p-1">
                {HEATMAP_PERIODS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={cn(
                      'min-h-[36px] rounded-md font-mono text-xs font-medium tabular-nums transition-colors cursor-pointer',
                      period === p
                        ? 'bg-nm-bg-card text-nm-green border border-nm-green/35'
                        : 'text-nm-text-muted hover:text-nm-text-secondary border border-transparent'
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {/* Market Cap */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-nm-text-secondary">Market capitalization</div>
              <div className="grid grid-cols-4 gap-1 rounded-lg border border-nm-border-subtle bg-nm-bg-secondary p-1">
                {CAP_BUCKETS.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setCapBucket(cap)}
                    className={cn(
                      'min-h-[36px] rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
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

            {/* Sector Selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="heatmap-sector-mobile"
                className="block text-[11px] font-medium text-nm-text-secondary"
              >
                Sector
              </label>
              <select
                id="heatmap-sector-mobile"
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-nm-border bg-nm-bg-secondary px-3 text-sm text-nm-text-primary focus:border-nm-green focus:outline-none"
              >
                <option value="All">All Sectors ({availableSectors.length})</option>
                {availableSectors.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>

            {/* Ticker / Company Search */}
            <div className="space-y-1.5">
              <label
                htmlFor="heatmap-search-mobile"
                className="block text-[11px] font-medium text-nm-text-secondary"
              >
                Highlight ticker or company
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-nm-text-muted"
                  aria-hidden="true"
                />
                <input
                  id="heatmap-search-mobile"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search symbol or company..."
                  className="w-full min-h-[42px] rounded-lg border border-nm-border bg-nm-bg-secondary pl-9 pr-9 text-sm text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear heatmap search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded text-nm-text-muted hover:text-nm-text-primary"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Sheet Actions */}
            <div className="flex items-center gap-2 border-t border-nm-border-subtle pt-3">
              <button
                type="button"
                onClick={resetAdvancedFilters}
                disabled={!hasActiveAdvancedFilters}
                className="min-h-[42px] flex-1 rounded-lg border border-nm-border bg-nm-bg-secondary text-xs font-medium text-nm-text-secondary hover:text-nm-text-primary disabled:opacity-45 transition-colors cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="min-h-[42px] flex-1 rounded-lg border border-nm-green/50 bg-nm-green/12 text-xs font-semibold text-nm-green hover:bg-nm-green/18 transition-colors cursor-pointer"
              >
                Apply &amp; Close
              </button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
