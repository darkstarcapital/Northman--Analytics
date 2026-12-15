import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AreaSeries, ColorType, CrosshairMode, createChart } from 'lightweight-charts';
import { ArrowLeft, BookOpen, Globe, Info } from 'lucide-react';
import { fetchGlobalIndexDetail } from '../hooks/useEquityData';
import { useTerminalData } from '../hooks/useTerminalData';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import type { StockChartPeriod } from '../types/equity';
import type { GlobalIndexDetailResponse } from '../types/global';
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

export function GlobalIndexDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const target = slug ? decodeURIComponent(slug) : 'sp500';
  const ssrData = useSsrData();
  const matchesSsrRoute =
    ssrData !== null &&
    (normalizeSsrPath(ssrData.path).toLowerCase() === normalizeSsrPath(`/global/indices/${encodeURIComponent(target)}`).toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() === normalizeSsrPath(`/global/indices/${target}`).toLowerCase());
  const ssrDetail = matchesSsrRoute ? (ssrData.globalIndexDetail ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace } = useTerminalData();
  const { isDark } = useResolvedTheme();
  const numFmt = workspace.settings.numberFormat;

  const [period, setPeriod] = useState<StockChartPeriod | '10Y'>('1Y');
  const [data, setData] = useState<GlobalIndexDetailResponse | null>(ssrDetail);
  const [loading, setLoading] = useState(!ssrDetail && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? `Global benchmark '${target}' could not be loaded.` : null
  );

  const chartWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!target || ssrNotFound) return;
    const controller = new AbortController();
    if (!(ssrDetail && period === '1Y' && ssrDetail.summary.id.toLowerCase() === target.toLowerCase())) {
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

  useEffect(() => {
    const el = chartWrapRef.current;
    const pts = data?.points ?? [];
    if (!el || pts.length === 0) return;

    const first = pts[0].close;
    const last = pts[pts.length - 1].close;
    const positive = last >= first;

    const bgColor = isDark ? '#0D0F10' : '#FFFFFF';
    const textColor = isDark ? '#686E76' : '#64748B';
    const gridColor = isDark ? '#191919' : '#E2E8F0';
    const lineColor = positive
      ? (isDark ? '#00D084' : '#059669')
      : (isDark ? '#FF4567' : '#DC2626');
    const topColor = positive
      ? (isDark ? 'rgba(0, 208, 132, 0.22)' : 'rgba(5, 150, 105, 0.22)')
      : (isDark ? 'rgba(255, 69, 103, 0.22)' : 'rgba(220, 38, 38, 0.22)');
    const bottomColor = positive
      ? (isDark ? 'rgba(0, 208, 132, 0.01)' : 'rgba(5, 150, 105, 0.01)')
      : (isDark ? 'rgba(255, 69, 103, 0.01)' : 'rgba(220, 38, 38, 0.01)');

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 320,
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
  }, [data, period, isDark]);

  const fmtNum = (v: number | null, d = 2) => {
    if (v === null || !Number.isFinite(v)) return 'Unavailable';
    return numFmt === 'indian' ? formatIndianNumber(v, d) : formatInternationalNumber(v, d);
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-80 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 space-y-3">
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

  const statTiles = [
    { label: '1M Return', value: performance.return1M },
    { label: '3M Return', value: performance.return3M },
    { label: '6M Return', value: performance.return6M },
    { label: '1Y Return', value: performance.return1Y },
    { label: '3Y CAGR', value: performance.cagr3Y },
    { label: '5Y CAGR', value: performance.cagr5Y },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-6 space-y-4">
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

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between border-b border-nm-border-subtle pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-nm-text-secondary">
              <span className="font-semibold text-nm-blue">{summary.symbol}</span>
              <span>·</span>
              <span>{summary.currency}</span>
              <span>·</span>
              <span className={summary.marketOpen ? 'text-nm-green' : 'text-nm-text-muted'}>
                {summary.sessionLabel}
              </span>
              {summary.inceptionDate && (
                <>
                  <span>·</span>
                  <span>Inception {summary.inceptionDate}</span>
                </>
              )}
            </div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              {summary.name}
            </h1>
            {summary.description && (
              <p className="text-xs text-nm-text-secondary max-w-3xl">{summary.description}</p>
            )}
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

          <div className="lg:text-right shrink-0">
            <div className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
              {fmtNum(summary.value)}
            </div>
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

        {/* Performance & Risk Analytics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 font-mono tabular-nums">
          {statTiles.map((t) => (
            <div key={t.label} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="text-[10px] font-sans text-nm-text-muted">{t.label}</div>
              <div
                className={cn(
                  'mt-0.5 text-sm font-semibold',
                  t.value === null
                    ? 'text-nm-text-muted'
                    : t.value >= 0
                      ? 'text-nm-green'
                      : 'text-nm-red'
                )}
              >
                {t.value !== null ? formatSignedPercent(t.value) : 'Unavailable'}
              </div>
            </div>
          ))}
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] font-sans text-nm-text-muted">1Y Volatility</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {performance.volatilityAnnualizedPct !== null
                ? `${performance.volatilityAnnualizedPct.toFixed(1)}%`
                : 'Unavailable'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] font-sans text-nm-text-muted">1Y Max Drawdown</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-red">
              {performance.maxDrawdownPct !== null
                ? `${performance.maxDrawdownPct.toFixed(1)}%`
                : 'Unavailable'}
            </div>
          </div>
        </div>
      </section>

      {/* Historical Index Chart */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={cn(
                  'rounded px-2.5 min-h-[38px] md:min-h-0 md:h-7 font-mono text-xs font-medium cursor-pointer whitespace-nowrap',
                  period === p
                    ? 'bg-nm-bg-elevated text-nm-blue border border-nm-blue/40'
                    : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                )}
              >
                {p}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-nm-text-muted">
            {summary.currency} · 52W {fmtNum(summary.week52Low ?? null, 0)} –{' '}
            {fmtNum(summary.week52High ?? null, 0)}
          </span>
        </div>

        {data.points.length > 0 ? (
          <div
            ref={chartWrapRef}
            className="w-full overflow-hidden rounded border border-nm-border-subtle"
            style={{ height: 320 }}
          />
        ) : (
          <div className="h-56 flex items-center justify-center rounded border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted px-4 text-center">
            Historical index series for {summary.name} is temporarily unavailable.
          </div>
        )}
      </section>

      {/* Methodology & Licensing Transparency */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2">
            <BookOpen className="h-4 w-4 text-nm-blue" />
            <span>Methodology &amp; Construction</span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-nm-text-muted">Index Provider</dt>
              <dd className="mt-0.5 text-nm-text-primary">{summary.provider ?? 'Exchange Reference'}</dd>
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
              <dt className="text-nm-text-muted">Rebalancing Frequency</dt>
              <dd className="mt-0.5 text-nm-text-primary">{summary.rebalancingFrequency}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-nm-text-muted">Reference Symbol &amp; Inception</dt>
              <dd className="mt-0.5 text-nm-text-secondary font-mono">
                {summary.yahooSymbol} · Inception {summary.inceptionDate ?? 'Historic'} · Currency {summary.currency}
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2">
            <Globe className="h-4 w-4 text-nm-green" />
            <span>Constituents &amp; Data Scope</span>
          </div>
          <p className="text-xs leading-relaxed text-nm-text-secondary">{constituentsNote}</p>
          <p className="text-[11px] text-nm-text-muted flex items-start gap-1.5 border-t border-nm-border-subtle pt-2.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{valuationNote}</span>
          </p>
        </div>
      </section>
    </div>
  );
}
