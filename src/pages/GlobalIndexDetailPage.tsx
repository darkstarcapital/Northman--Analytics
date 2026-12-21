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
  Globe,
  Info,
} from 'lucide-react';
import { fetchGlobalIndexDetail } from '../hooks/useEquityData';
import { useTerminalData } from '../hooks/useTerminalData';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import type { StockChartPeriod } from '../types/equity';
import type { GlobalIndexDetailResponse } from '../types/global';
import { computeSeriesRiskStats } from '../utils/indexAnalytics';
import {
  formatIndianNumber,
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

export function GlobalIndexDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const target = slug ? decodeURIComponent(slug) : 'sp500';
  const ssrData = useSsrData();
  const matchesSsrRoute =
    ssrData !== null &&
    (normalizeSsrPath(ssrData.path).toLowerCase() ===
      normalizeSsrPath(`/global/indices/${encodeURIComponent(target)}`).toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() ===
        normalizeSsrPath(`/global/indices/${target}`).toLowerCase());
  const ssrDetail = matchesSsrRoute ? (ssrData.globalIndexDetail ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace } = useTerminalData();
  const { isDark } = useResolvedTheme();
  const numFmt = workspace.settings.numberFormat;

  const [period, setPeriod] = useState<StockChartPeriod | '10Y'>('1Y');
  const [chartStyle, setChartStyle] = useState<ChartStyle>('area');
  const [data, setData] = useState<GlobalIndexDetailResponse | null>(ssrDetail);
  const [loading, setLoading] = useState(!ssrDetail && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? `Global benchmark '${target}' could not be loaded.` : null
  );
  const [methodologyOpen, setMethodologyOpen] = useState(true);

  const chartWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!target || ssrNotFound) return;
    const controller = new AbortController();
    if (
      !(
        ssrDetail &&
        period === '1Y' &&
        ssrDetail.summary.id.toLowerCase() === target.toLowerCase()
      )
    ) {
      setLoading(true);
    }
    setError(null);
    fetchGlobalIndexDetail(target, period, controller.signal)
      .then((res) => setData(res))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError(`Global benchmark '${target}' could not be loaded.`);
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [target, period, ssrNotFound]);

  const seriesStats = useMemo(
    () => computeSeriesRiskStats(data?.points ?? []),
    [data?.points]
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
      const series = chart.addSeries(LineSeries, { color: lineColor, lineWidth: 2 });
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

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-36 rounded-lg border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-80 rounded-lg border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-text-primary">Global Benchmark Not Found</div>
        <p className="text-xs text-nm-text-secondary">{error ?? 'Index unavailable.'}</p>
        <Link
          to="/markets?region=global"
          className="inline-flex items-center gap-1.5 text-xs text-nm-blue hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to International Markets</span>
        </Link>
      </div>
    );
  }

  const { summary, performance, constituentsNote, valuationNote } = data;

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

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
          <Link
            to="/markets?region=global"
            className="inline-flex items-center gap-1 text-nm-blue hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>International Markets</span>
          </Link>
          <span>/</span>
          <span>{summary.country}</span>
          <span>/</span>
          <span className="text-nm-text-secondary">{summary.provider ?? 'Global Benchmark'}</span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-nm-border-subtle pb-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-nm-text-muted">
              <span className="font-semibold text-nm-blue">{summary.symbol}</span>
              <span>·</span>
              <span>{summary.currency}</span>
              <span>·</span>
              <span className={summary.marketOpen ? 'text-nm-green' : 'text-nm-text-muted'}>
                {summary.sessionLabel}
              </span>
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
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <div className="font-mono text-2xl md:text-[28px] font-semibold tabular-nums text-nm-text-primary leading-none">
              {fmtNum(summary.value)}
            </div>
            <div className="mt-1.5">
              {summary.changePercent !== null ? (
                <ChangeIndicator
                  percent={summary.changePercent}
                  absText={
                    summary.changeAbs !== null
                      ? formatSignedNumber(summary.changeAbs, 2, 'international')
                      : undefined
                  }
                  size="sm"
                />
              ) : (
                <span className="text-xs text-nm-text-muted">Daily level reference</span>
              )}
            </div>
          </div>
        </div>

        {/* Performance Dashboard */}
        <div>
          <div className="mb-2 flex items-center justify-between text-[11px] text-nm-text-muted">
            <span className="font-semibold text-nm-text-secondary">
              Performance Snapshot ({summary.currency} Local)
            </span>
            <span className="font-mono">FX-Neutral</span>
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

      {/* Historical Index Chart */}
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
                    ? 'bg-nm-blue/[0.12] text-nm-blue border border-nm-blue/40'
                    : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                )}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center self-start rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
            {(['area', 'line', 'candles'] as ChartStyle[]).map((style) => {
              const disabled = style === 'candles' && !seriesStats.hasOhlc;
              return (
                <button
                  key={style}
                  type="button"
                  disabled={disabled}
                  onClick={() => setChartStyle(style)}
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

        {data.points.length > 0 ? (
          <>
            <div
              ref={chartWrapRef}
              className="w-full overflow-hidden rounded-md border border-nm-border-subtle"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-nm-text-muted">
              <span>
                {seriesStats.startDate ?? '—'} → {seriesStats.endDate ?? '—'} ({seriesStats.observations} obs.) · {summary.currency}
              </span>
              {seriesStats.periodReturnPct !== null && (
                <span>
                  {period} Change:{' '}
                  <strong
                    className={seriesStats.periodReturnPct >= 0 ? 'text-nm-green' : 'text-nm-red'}
                  >
                    {formatSignedPercent(seriesStats.periodReturnPct)}
                  </strong>
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="h-56 flex items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted px-4 text-center">
            Historical index series for {summary.name} is temporarily unavailable.
          </div>
        )}
      </section>

      {/* Risk & Data Scope */}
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
                {summary.week52Low !== null && summary.week52High !== null && summary.week52Low !== undefined && summary.week52High !== undefined
                  ? `${fmtNum(summary.week52Low, 0)}–${fmtNum(summary.week52High, 0)}`
                  : 'N/A'}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-nm-text-muted">
            Metrics reflect local-currency ({summary.currency}) daily closes. INR-converted historical series requires historical FX observations and is not fabricated from spot FX.
          </p>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2.5">
            <Globe className="h-4 w-4 text-nm-green" aria-hidden="true" />
            <span>Constituents &amp; Data Scope</span>
          </div>
          <p className="text-xs leading-relaxed text-nm-text-secondary">{constituentsNote}</p>
          <p className="text-[11px] text-nm-text-muted flex items-start gap-1.5 border-t border-nm-border-subtle pt-2.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{valuationNote}</span>
          </p>
        </div>
      </section>

      {/* Benchmark Comparison */}
      <IndexComparePanel
        primary={{
          id: `gl:${summary.id}`,
          label: summary.name,
          region: 'global',
          slug: summary.id,
          currency: summary.currency,
        }}
        primaryPoints={data.points}
        primaryReturn1Y={performance.return1Y}
        primaryCagr3Y={performance.cagr3Y}
        defaultPeerId={summary.id === 'sp500' ? 'in:nifty-50' : 'gl:sp500'}
      />

      {/* Expandable Methodology */}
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
          <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-nm-border-subtle pt-4 text-xs">
            <div>
              <dt className="text-nm-text-muted">Index Provider</dt>
              <dd className="mt-0.5 text-nm-text-primary">
                {summary.provider ?? 'Exchange Reference'}
              </dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Constituent Scope</dt>
              <dd className="mt-0.5 text-nm-text-primary">{summary.constituentCountLabel}</dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Weighting Methodology</dt>
              <dd className="mt-0.5 text-nm-text-primary">{summary.weightingMethod}</dd>
            </div>
            <div>
              <dt className="text-nm-text-muted">Rebalancing</dt>
              <dd className="mt-0.5 text-nm-text-primary">{summary.rebalancingFrequency}</dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 text-[11px] font-mono text-nm-text-muted">
              Reference Symbol: {summary.yahooSymbol} · Inception: {summary.inceptionDate ?? 'Historic'} · Currency: {summary.currency}
            </div>
          </dl>
        )}
      </section>
    </div>
  );
}
