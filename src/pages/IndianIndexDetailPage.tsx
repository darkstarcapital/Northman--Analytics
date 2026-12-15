import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AreaSeries, ColorType, CrosshairMode, createChart } from 'lightweight-charts';
import { ArrowLeft, BookOpen, Info, Layers, Search } from 'lucide-react';
import { fetchIndianIndexDetail } from '../hooks/useEquityData';
import { useTerminalData } from '../hooks/useTerminalData';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import type { StockChartPeriod } from '../types/equity';
import type { IndianIndexDetailResponse } from '../types/global';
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

const PERIODS: Array<StockChartPeriod | '10Y'> = ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', '10Y', 'ALL'];

export function IndianIndexDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const ssrData = useSsrData();
  const decodedSlug = slug ? decodeURIComponent(slug) : '';
  const matchesSsrRoute =
    ssrData !== null &&
    Boolean(slug) &&
    (normalizeSsrPath(ssrData.path).toLowerCase() === normalizeSsrPath(`/markets/indices/${encodeURIComponent(decodedSlug)}`).toLowerCase() ||
      normalizeSsrPath(ssrData.path).toLowerCase() === normalizeSsrPath(`/markets/indices/${decodedSlug}`).toLowerCase());
  const ssrDetail = matchesSsrRoute ? (ssrData.indianIndexDetail ?? null) : null;
  const ssrNotFound = matchesSsrRoute && Boolean(ssrData?.notFound);

  const { workspace } = useTerminalData();
  const { isDark } = useResolvedTheme();
  const numFmt = workspace.settings.numberFormat;

  const [period, setPeriod] = useState<StockChartPeriod | '10Y'>('1Y');
  const [data, setData] = useState<IndianIndexDetailResponse | null>(ssrDetail);
  const [loading, setLoading] = useState(!ssrDetail && !ssrNotFound);
  const [error, setError] = useState<string | null>(
    ssrNotFound ? `Index '${slug ?? ''}' could not be loaded.` : null
  );
  const [constituentFilter, setConstituentFilter] = useState('');

  const chartWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!slug || ssrNotFound) return;
    const controller = new AbortController();
    if (!(ssrDetail && period === '1Y' && ssrDetail.summary.slug.toLowerCase() === decodedSlug.toLowerCase())) {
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
        <div className="h-32 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-80 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-text-primary">Indian Index Not Found</div>
        <p className="text-xs text-nm-text-secondary">{error ?? 'Index unavailable.'}</p>
        <Link to="/markets?tab=indices" className="inline-flex items-center gap-1.5 text-xs text-nm-blue hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Indian Index Explorer</span>
        </Link>
      </div>
    );
  }

  const { summary, performance, constituents, constituentsNote, methodology } = data;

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
          <Link to="/markets?tab=indices" className="inline-flex items-center gap-1 text-nm-blue hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Indian Index Explorer</span>
          </Link>
          <span>/</span>
          <span>{summary.exchange}</span>
          <span>/</span>
          <span className="text-nm-text-secondary">{summary.category}</span>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between border-b border-nm-border-subtle pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-nm-text-secondary">
              <span className="font-semibold text-nm-green">{summary.symbol}</span>
              <span>·</span>
              <span>{summary.returnType}</span>
              <span>·</span>
              <span>{summary.isEquityIndex ? 'Equity / Vol' : 'Fixed Income'}</span>
            </div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              {summary.name}
            </h1>
            <p className="text-xs text-nm-text-secondary max-w-3xl">{summary.description}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
              <FeedStatusLabel status={summary.status === 'unavailable' ? 'unavailable' : summary.status} compact />
              {summary.lastUpdated && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{formatTimestampIST(summary.lastUpdated)}</span>
                </>
              )}
            </div>
          </div>

          <div className="lg:text-right shrink-0">
            <div className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
              {fmtNum(summary.lastValue)}
            </div>
            {summary.changePercent !== null ? (
              <ChangeIndicator
                percent={summary.changePercent}
                absText={summary.changeAbs !== null ? formatSignedNumber(summary.changeAbs, 2, numFmt) : undefined}
                size="sm"
              />
            ) : (
              <span className="text-xs text-nm-text-muted">Intraday level unavailable</span>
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
                  t.value === null ? 'text-nm-text-muted' : t.value >= 0 ? 'text-nm-green' : 'text-nm-red'
                )}
              >
                {t.value !== null ? formatSignedPercent(t.value) : 'Unavailable'}
              </div>
            </div>
          ))}
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] font-sans text-nm-text-muted">1Y Volatility</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
              {performance.volatilityAnnualizedPct !== null ? `${performance.volatilityAnnualizedPct.toFixed(1)}%` : 'Unavailable'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] font-sans text-nm-text-muted">1Y Max Drawdown</div>
            <div className="mt-0.5 text-sm font-semibold text-nm-red">
              {performance.maxDrawdownPct !== null ? `${performance.maxDrawdownPct.toFixed(1)}%` : 'Unavailable'}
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
                  'rounded px-2.5 h-8 md:h-7 font-mono text-xs font-medium cursor-pointer whitespace-nowrap',
                  period === p
                    ? 'bg-nm-bg-elevated text-nm-green border border-nm-green/40'
                    : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                )}
              >
                {p}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-nm-text-muted">
            Basis: {summary.returnType} · 52W {fmtNum(summary.week52Low, 0)} – {fmtNum(summary.week52High, 0)}
          </span>
        </div>

        {data.points.length > 0 ? (
          <div ref={chartWrapRef} className="w-full overflow-hidden rounded border border-nm-border-subtle" style={{ height: 320 }} />
        ) : (
          <div className="h-56 flex items-center justify-center rounded border border-nm-border-subtle bg-nm-bg-secondary text-xs text-nm-text-muted px-4 text-center">
            Historical series for {summary.name} is unavailable without a licensed {summary.exchange} Indices feed.
          </div>
        )}
      </section>

      {/* Methodology & Valuation */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2">
            <BookOpen className="h-4 w-4 text-nm-blue" />
            <span>Methodology &amp; Construction</span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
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
            <div className="sm:col-span-2">
              <dt className="text-nm-text-muted">Base Date &amp; Attribution</dt>
              <dd className="mt-0.5 text-nm-text-secondary">
                {methodology.baseDateAndValue} · {methodology.sourceAttribution}
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center justify-between text-sm font-semibold text-nm-text-primary border-b border-nm-border-subtle pb-2">
            <span>Index Valuation Snapshot</span>
            <span className="text-[11px] font-mono text-nm-text-muted">{summary.valuationSource}</span>
          </div>
          <div className="grid grid-cols-3 gap-3 font-mono tabular-nums text-xs">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[11px] text-nm-text-muted">Index P/E</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {summary.pe !== null ? `${summary.pe.toFixed(2)}x` : 'Unavailable'}
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[11px] text-nm-text-muted">Index P/B</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {summary.pb !== null ? `${summary.pb.toFixed(2)}x` : 'Unavailable'}
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
              <div className="font-sans text-[11px] text-nm-text-muted">Div Yield</div>
              <div className="mt-1 text-sm font-semibold text-nm-text-primary">
                {summary.dividendYield !== null ? `${summary.dividendYield.toFixed(2)}%` : 'Unavailable'}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-nm-text-muted flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{methodology.coverageNote}</span>
          </p>
        </div>
      </section>

      {/* Constituents Table */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
              <Layers className="h-4 w-4 text-nm-green" />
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
                placeholder="Filter constituents..."
                className="h-9 md:h-8 w-full rounded border border-nm-border bg-nm-bg-secondary pl-8 pr-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-green focus:outline-none"
              />
            </div>
          )}
        </div>

        {filteredConstituents.length === 0 ? (
          <div className="py-8 text-center text-xs text-nm-text-muted">
            {constituents.length === 0 ? constituentsNote : 'No constituents match the filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                  <th className="py-2 pr-4">Symbol</th>
                  <th className="py-2 px-3">Company</th>
                  <th className="py-2 px-3">Industry</th>
                  <th className="py-2 px-3 text-right">Price</th>
                  <th className="py-2 px-3 text-right">1D %</th>
                  <th className="py-2 px-3 text-right">Market Cap</th>
                  <th className="py-2 pl-3 text-right">Index Weight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle text-xs">
                {filteredConstituents.map((c) => (
                  <tr key={c.symbol} className="hover:bg-nm-bg-elevated/60">
                    <td className="py-2.5 pr-4 font-mono font-semibold text-nm-green">
                      <Link to={`/stocks/${encodeURIComponent(c.symbol)}`} className="hover:underline">
                        {c.symbol}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 text-nm-text-primary">
                      <Link to={`/stocks/${encodeURIComponent(c.symbol)}`} className="hover:text-nm-green">
                        {c.name}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 text-nm-text-secondary">{c.industry}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {c.price !== null ? formatINR(c.price, 2, numFmt) : '—'}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 px-3 text-right font-mono tabular-nums',
                        c.changePercent === null
                          ? 'text-nm-text-muted'
                          : c.changePercent >= 0
                            ? 'text-nm-green'
                            : 'text-nm-red'
                      )}
                    >
                      {c.changePercent !== null ? formatSignedPercent(c.changePercent) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {c.marketCapCr !== null ? formatCrores(c.marketCapCr, numFmt) : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-nm-text-muted">
                      {c.weightPct !== null ? `${c.weightPct.toFixed(2)}%` : 'Licensed Feed'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
