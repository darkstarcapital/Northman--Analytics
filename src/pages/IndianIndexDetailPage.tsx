import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  createChart,
} from 'lightweight-charts';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Info,
  Layers,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { fetchIndianIndexDetail } from '../hooks/useEquityData';
import { useTerminalData } from '../hooks/useTerminalData';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import type { StockChartPeriod } from '../types/equity';
import type { IndianIndexDetailResponse } from '../types/global';
import {
  computeConstituentBreadth,
  computeSeriesRiskStats,
} from '../utils/indexAnalytics';
import {
  formatCrores,
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedNumber,
  formatSignedPercent,
  formatTimestampIST,
} from '../utils/formatters';
import { cn } from '../utils/cn';
import { normalizeSsrPath, useSsrData } from '../context/SsrDataContext';
import { ChangeIndicator, FeedStatusLabel } from '../components/ui/StatusText';
import { IndexComparePanel } from '../components/indices/IndexComparePanel';

const PERIODS: Array<StockChartPeriod | '10Y'> = [
  '1D',
  '1W',
  '1M',
  '3M',
  '6M',
  '1Y',
  '3Y',
  '5Y',
  '10Y',
  'ALL',
];

type ChartStyle = 'area' | 'line' | 'candles';

export function IndianIndexDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const ssrData = useSsrData();
  const decodedSlug = slug ? decodeURIComponent(slug) : '';
  const matchesSsrRoute =
    ssrData !== null &&
    Boolean(slug) &&
    (normalizeSsrPath(ssrData.path).toLowerCase() ===
      normalizeSsrPath(`/markets/indices/${encodeURIComponent(decodedSlug)}`).toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() ===
        normalizeSsrPath(`/markets/indices/${decodedSlug}`).toLowerCase());
  const ssrDetail = matchesSsrRoute ? (ssrData.indianIndexDetail ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace } = useTerminalData();
  const { isDark } = useResolvedTheme();
  const numFmt = workspace.settings.numberFormat;

  const [period, setPeriod] = useState<StockChartPeriod | '10Y'>('1Y');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('area');
  const [data, setData] = useState<IndianIndexDetailResponse | null>(ssrDetail);
  const [loading, setLoading] = useState(!ssrDetail && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? `Index '${slug ?? ''}' could not be loaded.` : null
  );
  const [constituentFilter, setConstituentFilter] = useState('');
  const [methodologyOpen, setMethodologyOpen] = useState(true);

  const chartWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!slug || ssrNotFound) return;
    const controller = new AbortController();
    if (
      !(
        ssrDetail &&
        period === '1Y' &&
        ssrDetail.summary.slug.toLowerCase() === decodedSlug.toLowerCase()
      )
    ) {
      setLoading(true);
    }
    setError(null);
    fetchIndianIndexDetail(slug, period, controller.signal)
      .then((res) => setData(res))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError(`Index '${slug}' could not be loaded.`);
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [slug, period, ssrNotFound]);

  const seriesStats = useMemo(
    () => computeSeriesRiskStats(data?.points ?? []),
    [data?.points]
  );

  const breadth = useMemo(
    () => computeConstituentBreadth(data?.constituents ?? []),
    [data?.constituents]
  );

  const activeChartStyle: ChartStyle =
    chartStyle === 'candles' && !seriesStats.hasOhlc ? 'area' : chartStyle;

  useEffect(() => {
    const el = chartWrapRef.current;
    const pts = data?.points ?? [];
    if (!el || pts.length === 0) return;

    const first = pts[0].close;
    const last = pts[pts.length - 1].close;
    const positive = last >= first;

    const bgColor = isDark ? '#0D0F11' : '#FFFFFF';
    const textColor = isDark ? '#6B7280' : '#64748B';
    const gridColor = isDark ? '#181A1E' : '#E2E8F0';
    const lineColor = positive
      ? isDark
        ? '#00D084'
        : '#059669'
      : isDark
        ? '#F04F6E'
        : '#DC2626';
    const topColor = positive
      ? isDark
        ? 'rgba(0, 208, 132, 0.2)'
        : 'rgba(5, 150, 105, 0.18)'
      : isDark
        ? 'rgba(240, 79, 110, 0.2)'
        : 'rgba(220, 38, 38, 0.18)';
    const bottomColor = positive
      ? isDark
        ? 'rgba(0, 208, 132, 0.01)'
        : 'rgba(5, 150, 105, 0.01)'
      : isDark
        ? 'rgba(240, 79, 110, 0.01)'
        : 'rgba(220, 38, 38, 0.01)';

    const chartHeight = window.innerWidth < 640 ? 250 : 330;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: chartHeight,
      layout: {
        background: { type: ColorType.Solid, color: bgColor },
        textColor,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: gridColor },
      timeScale: { borderColor: gridColor, timeVisible: period === '1D' || period === '1W' },
    });

    if (activeChartStyle === 'candles' && seriesStats.hasOhlc) {
      const series = chart.addSeries(CandlestickSeries, {
        upColor: isDark ? '#00D084' : '#059669',
        downColor: isDark ? '#F04F6E' : '#DC2626',
        borderVisible: false,
        wickUpColor: isDark ? '#00D084' : '#059669',
        wickDownColor: isDark ? '#F04F6E' : '#DC2626',
      });
      series.setData(
        pts.map((p) => ({
          time: (/^\d+$/.test(p.time) ? Number(p.time) : p.time) as never,
          open: p.open ?? p.close,
          high: p.high ?? p.close,
          low: p.low ?? p.close,
          close: p.close,
        }))
      );
    } else if (activeChartStyle === 'line') {
      const series = chart.addSeries(LineSeries, {
        color: lineColor,
        lineWidth: 2,
      });
      series.setData(
        pts.map((p) => ({
          time: (/^\d+$/.test(p.time) ? Number(p.time) : p.time) as never,
          value: p.close,
        }))
      );
    } else {
      const series = chart.addSeries(AreaSeries, {
        lineColor,
        topColor,
        bottomColor,
        lineWidth: 2,
      });
      series.setData(
        pts.map((p) => ({
          time: (/^\d+$/.test(p.time) ? Number(p.time) : p.time) as never,
          value: p.close,
        }))
      );
    }

    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          chart.applyOptions({ width: entry.contentRect.width });
          chart.timeScale().fitContent();
        }
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [data, period, isDark, activeChartStyle, seriesStats.hasOhlc]);

  const fmtNum = (v: number | null, d = 2) => {
    if (v === null || !Number.isFinite(v)) return 'Unavailable';
    return numFmt === 'indian' ? formatIndianNumber(v, d) : formatInternationalNumber(v, d);
  };

  const filteredConstituents = useMemo(() => {
    const list = data?.constituents ?? [];
    const q = constituentFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.symbol.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.industry.toLowerCase().includes(q)
    );
  }, [data, constituentFilter]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-36 rounded-lg border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-80 rounded-lg border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-52 rounded-lg border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-text-primary">Indian Index Not Found</div>
        <p className="text-xs text-nm-text-secondary">{error ?? 'Index unavailable.'}</p>
        <Link
          to="/markets?tab=indices"
          className="inline-flex items-center gap-1.5 text-xs text-nm-blue hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Indian Index Explorer</span>
        </Link>
      </div>
    );
  }

  const { summary, performance, constituents, constituentsNote, methodology } = data;

  const returnCells = [
    { label: '1D', kind: 'Abs', value: performance.return1D ?? summary.changePercent },
    { label: '1W', kind: 'Abs', value: performance.return1W },
    { label: '1M', kind: 'Abs', value: performance.return1M },
    { label: '3M', kind: 'Abs', value: performance.return3M },
    { label: '6M', kind: 'Abs', value: performance.return6M },
    { label: 'YTD', kind: 'Abs', value: seriesStats.ytdReturnPct },
    { label: '1Y', kind: 'Abs', value: performance.return1Y },
    { label: '3Y', kind: 'CAGR', value: performance.cagr3Y },
    { label: '5Y', kind: 'CAGR', value: performance.cagr5Y },
  ];

  const volVal = performance.volatilityAnnualizedPct ?? seriesStats.annualizedVolPct;
  const maxDdVal = performance.maxDrawdownPct ?? seriesStats.maxDrawdownPct;
  const curDdVal = seriesStats.currentDrawdownPct;
  const breadthKnownTotal = breadth.advances + breadth.declines + breadth.unchanged;

  return (
    <div className="space-y-5">
      {/* Section 1 — Compact Institutional Index Header */}
      <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
          <Link
            to="/markets?tab=indices"
            className="inline-flex items-center gap-1 text-nm-blue hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Index Explorer</span>
          </Link>
          <span>/</span>
          <span>{summary.exchange}</span>
          <span>/</span>
          <span className="text-nm-text-secondary">{summary.category}</span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-nm-border-subtle pb-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-nm-text-muted">
              <span className="font-semibold text-nm-green">{summary.symbol}</span>
              <span>·</span>
              <span>INR</span>
              <span>·</span>
              <span>{summary.returnType}</span>
            </div>
            <h1 className="text-xl md:text-2xl font-semibold text-nm-text-primary leading-tight">
              {summary.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
              <FeedStatusLabel
                status={summary.status === 'unavailable' ? 'unavailable' : summary.status}
                compact
              />
              {summary.lastUpdated && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {formatTimestampIST(summary.lastUpdated)}
                  </span>
                </>
              )}
              {summary.week52Low !== null && summary.week52High !== null && (
                <>
                  <span className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline font-mono tabular-nums">
                    52W {fmtNum(summary.week52Low, 0)} – {fmtNum(summary.week52High, 0)}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <div className="font-mono text-2xl md:text-[28px] font-semibold tabular-nums text-nm-text-primary leading-none">
              {fmtNum(summary.lastValue)}
            </div>
            <div className="mt-1.5">
              {summary.changePercent !== null ? (
                <ChangeIndicator
                  percent={summary.changePercent}
                  absText={
                    summary.changeAbs !== null
                      ? formatSignedNumber(summary.changeAbs, 2, numFmt)
                      : undefined
                  }
                  size="sm"
                />
              ) : (
                <span className="text-xs text-nm-text-muted">Intraday level unavailable</span>
              )}
            </div>
          </div>
        </div>

        {/* Section 2 — Performance Dashboard (Absolute vs CAGR explicitly labelled) */}
        <div>
          <div className="mb-2 flex items-center justify-between text-[11px] text-nm-text-muted">
            <span className="font-semibold text-nm-text-secondary">Performance Snapshot</span>
            <span className="font-mono">Basis: {summary.returnType}</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2 font-mono tabular-nums">
            {returnCells.map((t) => (
              <div
                key={t.label}
                className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2"
              >
                <div className="flex items-center justify-between font-sans text-[10px] text-nm-text-muted">
                  <span>{t.label}</span>
                  <span>{t.kind}</span>
                </div>
                <div
                  className={cn(
                    'mt-0.5 text-[13px] font-semibold',
                    t.value === null
                      ? 'text-nm-text-muted font-sans text-[11px] font-normal'
                      : t.value >= 0
                        ? 'text-nm-green'
                        : 'text-nm-red'
                  )}
                >
                  {t.value !== null ? formatSignedPercent(t.value) : 'N/A'}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3 — Interactive Historical Chart */}
      <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={cn(
                  'rounded px-2.5 min-h-[36px] sm:min-h-0 sm:h-7 font-mono text-xs font-medium cursor-pointer whitespace-nowrap transition-colors',
                  period === p
                    ? 'bg-nm-green/[0.1] text-nm-green border border-nm-green/40'
                    : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                )}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
              {(['area', 'line', 'candles'] as ChartStyle[]).map((style) => {
                const disabled = style === 'candles' && !seriesStats.hasOhlc;
                return (
                  <button
                    key={style}
                    type="button"
                    disabled={disabled}
                    onClick={() => setChartStyle(style)}
                    title={
                      disabled
                        ? 'OHLC bars unavailable for this timeframe'
                        : `Switch to ${style} chart`
                    }
                    className={cn(
                      'rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed',
                      activeChartStyle === style
                        ? 'bg-nm-bg-card text-nm-text-primary border border-nm-border-subtle'
                        : 'text-nm-text-muted hover:text-nm-text-primary border border-transparent'
                    )}
                  >
                    {style}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {data.points.length > 0 ? (
          <>
            <div
              ref={chartWrapRef}
              className="w-full overflow-hidden rounded-md border border-nm-border-subtle"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-nm-text-muted">
              <span>
                {seriesStats.startDate ?? '—'} → {seriesStats.endDate ?? '—'} ({seriesStats.observations} obs.)
              </span>
              {seriesStats.periodReturnPct !== null && (
                <span>
                  {period} Change:{' '}
                  <strong
                    className={
                      seriesStats.periodReturnPct >= 0 ? 'text-nm-green' : 'text-nm-red'
                    }
                  >
                    {formatSignedPercent(seriesStats.periodReturnPct)}
                  </strong>
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="h-56 flex items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted px-4 text-center">
            Historical series for {summary.name} is unavailable without a licensed {summary.exchange} Indices feed.
          </div>
        )}
      </section>

      {/* Section 4 & 5 — Risk/Volatility + Valuation Snapshot */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
              <Activity className="h-4 w-4 text-nm-blue" aria-hidden="true" />
              <span>Risk &amp; Volatility Analytics</span>
            </div>
            <span className="font-mono text-[10.5px] text-nm-text-muted">
              {period} Window ({seriesStats.observations} obs.)
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Annualised Vol</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {volVal !== null ? `${volVal.toFixed(1)}%` : 'N/A'}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Max Drawdown</div>
              <div className="mt-1 text-sm font-semibold text-nm-red">
                {maxDdVal !== null ? `${maxDdVal.toFixed(1)}%` : 'N/A'}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[10.5px] text-nm-text-muted">From Peak</div>
              <div
                className={cn(
                  'mt-1 text-sm font-semibold',
                  curDdVal === null
                    ? 'text-nm-text-muted'
                    : curDdVal >= -0.05
                      ? 'text-nm-green'
                      : 'text-nm-amber'
                )}
              >
                {curDdVal !== null ? `${curDdVal.toFixed(1)}%` : 'N/A'}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[10.5px] text-nm-text-muted">52W Range</div>
              <div className="mt-1 text-[12px] font-semibold text-nm-text-primary truncate">
                {summary.week52Low !== null && summary.week52High !== null
                  ? `${fmtNum(summary.week52Low, 0)}–${fmtNum(summary.week52High, 0)}`
                  : 'N/A'}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-nm-text-muted">
            Calculated directly from daily close observations (√252 annualisation when ≥ 20 observations exist). Sharpe ratio omitted until a verified risk-free yield series is bound.
          </p>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
              <ShieldCheck className="h-4 w-4 text-nm-green" aria-hidden="true" />
              <span>Valuation Snapshot</span>
            </div>
            <span className="text-[10.5px] font-mono text-nm-text-muted">
              {summary.valuationSource}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2.5 font-mono tabular-nums text-xs">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Index P/E</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {summary.pe !== null ? `${summary.pe.toFixed(2)}x` : 'N/A'}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Index P/B</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {summary.pb !== null ? `${summary.pb.toFixed(2)}x` : 'N/A'}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Div Yield</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {summary.dividendYield !== null ? `${summary.dividendYield.toFixed(2)}%` : 'N/A'}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-nm-text-muted flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>
              Official index-level multiples shown only when verified. Constituent ratios are never averaged.
            </span>
          </p>
        </div>
      </section>

      {/* Section 7 — Market Breadth & Concentration (only when constituent data exists) */}
      {constituents.length > 0 && (
        <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
            <h2 className="text-sm font-semibold text-nm-text-primary">
              Market Breadth &amp; Composition
            </h2>
            <span className="font-mono text-[11px] text-nm-text-muted">
              {constituents.length} Constituents Loaded
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-nm-green">Advancing: {breadth.advances}</span>
                <span className="text-nm-text-muted">Flat: {breadth.unchanged}</span>
                <span className="text-nm-red">Declining: {breadth.declines}</span>
              </div>
              {breadthKnownTotal > 0 ? (
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-nm-bg-secondary">
                  <div
                    className="bg-nm-green transition-[width]"
                    style={{ width: `${(breadth.advances / breadthKnownTotal) * 100}%` }}
                  />
                  <div
                    className="bg-nm-text-muted/40 transition-[width]"
                    style={{ width: `${(breadth.unchanged / breadthKnownTotal) * 100}%` }}
                  />
                  <div
                    className="bg-nm-red transition-[width]"
                    style={{ width: `${(breadth.declines / breadthKnownTotal) * 100}%` }}
                  />
                </div>
              ) : (
                <div className="text-xs text-nm-text-muted">
                  Daily constituent change quotes currently unavailable.
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-mono tabular-nums">
                <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2">
                  <div className="font-sans text-[10px] text-nm-text-muted">Top 5 Weight</div>
                  <div className="mt-0.5 text-nm-text-primary">
                    {breadth.top5WeightPct !== null
                      ? `${breadth.top5WeightPct.toFixed(1)}%`
                      : 'Licensed Feed'}
                  </div>
                </div>
                <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2">
                  <div className="font-sans text-[10px] text-nm-text-muted">Top 10 Weight</div>
                  <div className="mt-0.5 text-nm-text-primary">
                    {breadth.top10WeightPct !== null
                      ? `${breadth.top10WeightPct.toFixed(1)}%`
                      : 'Licensed Feed'}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-nm-text-secondary">
                Top Represented Industries (by count)
              </div>
              <div className="space-y-1.5">
                {breadth.industryCounts.map((ind) => (
                  <div key={ind.name} className="space-y-1">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="truncate text-nm-text-primary pr-2">{ind.name}</span>
                      <span className="font-mono tabular-nums text-nm-text-muted shrink-0">
                        {ind.count} ({ind.pct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-nm-bg-secondary overflow-hidden">
                      <div
                        className="h-full rounded-full bg-nm-blue/75"
                        style={{ width: `${ind.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Section 9 — Interactive Benchmark Comparison */}
      <IndexComparePanel
        primary={{
          id: `in:${summary.slug}`,
          label: summary.name,
          region: 'india',
          slug: summary.slug,
          currency: 'INR',
        }}
        primaryPoints={data.points}
        primaryReturn1Y={performance.return1Y}
        primaryCagr3Y={performance.cagr3Y}
        defaultPeerId={summary.slug === 'nifty-50' ? 'in:sensex' : 'in:nifty-50'}
      />

      {/* Section 6 — Searchable Constituents Table */}
      <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
              <Layers className="h-4 w-4 text-nm-green" aria-hidden="true" />
              <span>Index Constituents ({constituents.length})</span>
            </div>
            <p className="mt-0.5 text-[11px] text-nm-text-muted">{constituentsNote}</p>
          </div>
          {constituents.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nm-text-muted" />
              <input
                type="search"
                value={constituentFilter}
                onChange={(e) => setConstituentFilter(e.target.value)}
                placeholder="Filter by symbol, company, industry..."
                className="h-9 md:h-8 w-full rounded-md border border-nm-border-subtle bg-nm-bg-secondary pl-8 pr-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-green focus:outline-none"
              />
            </div>
          )}
        </div>

        {filteredConstituents.length === 0 ? (
          <div className="py-8 text-center text-xs text-nm-text-muted">
            {constituents.length === 0 ? constituentsNote : 'No constituents match the filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.03em] text-nm-text-muted">
                  <th className="py-2 pr-4 sticky left-0 bg-nm-bg-card">Symbol</th>
                  <th className="py-2 px-3">Company</th>
                  <th className="py-2 px-3">Industry</th>
                  <th className="py-2 px-3 text-right">Price</th>
                  <th className="py-2 px-3 text-right">1D %</th>
                  <th className="py-2 px-3 text-right">Market Cap</th>
                  <th className="py-2 pl-3 text-right">Weight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle text-xs">
                {filteredConstituents.map((c) => (
                  <tr key={c.symbol} className="hover:bg-nm-bg-elevated/60">
                    <td className="py-2.5 pr-4 font-mono font-semibold text-nm-green sticky left-0 bg-nm-bg-card whitespace-nowrap">
                      <Link
                        to={`/stocks/${encodeURIComponent(c.symbol)}`}
                        className="hover:underline"
                      >
                        {c.symbol}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 text-nm-text-primary whitespace-nowrap">
                      <Link
                        to={`/stocks/${encodeURIComponent(c.symbol)}`}
                        className="hover:text-nm-green"
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 text-nm-text-secondary whitespace-nowrap">
                      {c.industry}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary whitespace-nowrap">
                      {c.price !== null ? formatINR(c.price, 2, numFmt) : '—'}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap',
                        c.changePercent === null
                          ? 'text-nm-text-muted'
                          : c.changePercent >= 0
                            ? 'text-nm-green'
                            : 'text-nm-red'
                      )}
                    >
                      {c.changePercent !== null ? formatSignedPercent(c.changePercent) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary whitespace-nowrap">
                      {c.marketCapCr !== null ? formatCrores(c.marketCapCr, numFmt) : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-nm-text-muted whitespace-nowrap">
                      {c.weightPct !== null ? `${c.weightPct.toFixed(2)}%` : 'Licensed Feed'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 8 — Expandable Methodology & Construction */}
      <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5">
        <button
          type="button"
          onClick={() => setMethodologyOpen((v) => !v)}
          aria-expanded={methodologyOpen}
          className="flex w-full items-center justify-between text-left cursor-pointer"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
            <BookOpen className="h-4 w-4 text-nm-blue" aria-hidden="true" />
            <span>Methodology &amp; Construction</span>
          </span>
          {methodologyOpen ? (
            <ChevronUp className="h-4 w-4 text-nm-text-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 text-nm-text-muted" />
          )}
        </button>

        {methodologyOpen && (
          <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 border-t border-nm-border-subtle pt-4 text-xs">
            <div>
              <dt className="text-nm-text-muted">Index Family</dt>
              <dd className="mt-0.5 text-nm-text-primary">{methodology.indexFamily}</dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Calculation Basis</dt>
              <dd className="mt-0.5 text-nm-text-primary">{methodology.calculationBasis}</dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Weighting Methodology</dt>
              <dd className="mt-0.5 text-nm-text-primary">{methodology.weightingMethodology}</dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Rebalancing Frequency</dt>
              <dd className="mt-0.5 text-nm-text-primary">{methodology.rebalancingFrequency}</dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Base Date &amp; Value</dt>
              <dd className="mt-0.5 text-nm-text-primary">{methodology.baseDateAndValue}</dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Source Attribution</dt>
              <dd className="mt-0.5 text-nm-text-secondary">{methodology.sourceAttribution}</dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-3 text-[11px] text-nm-text-muted">
              {methodology.coverageNote}
            </div>
          </dl>
        )}
      </section>
    </div>
  );
}
