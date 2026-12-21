import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ColorType, CrosshairMode, LineSeries, createChart } from 'lightweight-charts';
import { GitCompareArrows, Plus, X } from 'lucide-react';
import {
  fetchGlobalIndexDetail,
  fetchIndianIndexDetail,
} from '../../hooks/useEquityData';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import type { StockChartPeriod } from '../../types/equity';
import {
  computePairwiseCorrelation,
  computeSeriesRiskStats,
  normalizeToBase100,
  type OhlcSeriesPoint,
} from '../../utils/indexAnalytics';
import { formatSignedPercent } from '../../utils/formatters';
import { cn } from '../../utils/cn';

export interface CompareCandidate {
  id: string;
  label: string;
  region: 'india' | 'global';
  slug: string;
  currency: string;
}

const COMPARE_CANDIDATES: CompareCandidate[] = [
  { id: 'in:nifty-50', label: 'NIFTY 50', region: 'india', slug: 'nifty-50', currency: 'INR' },
  { id: 'in:sensex', label: 'SENSEX', region: 'india', slug: 'sensex', currency: 'INR' },
  { id: 'in:nifty-bank', label: 'NIFTY Bank', region: 'india', slug: 'nifty-bank', currency: 'INR' },
  { id: 'in:nifty-it', label: 'NIFTY IT', region: 'india', slug: 'nifty-it', currency: 'INR' },
  { id: 'in:nifty-midcap-100', label: 'NIFTY Midcap 100', region: 'india', slug: 'nifty-midcap-100', currency: 'INR' },
  { id: 'gl:sp500', label: 'S&P 500', region: 'global', slug: 'sp500', currency: 'USD' },
  { id: 'gl:nasdaq', label: 'NASDAQ Composite', region: 'global', slug: 'nasdaq', currency: 'USD' },
  { id: 'gl:ftse100', label: 'FTSE 100', region: 'global', slug: 'ftse100', currency: 'GBP' },
  { id: 'gl:dax', label: 'DAX', region: 'global', slug: 'dax', currency: 'EUR' },
  { id: 'gl:nikkei225', label: 'Nikkei 225', region: 'global', slug: 'nikkei225', currency: 'JPY' },
];

const COMPARE_PERIODS: Array<StockChartPeriod | '10Y'> = ['1M', '3M', '6M', '1Y', '3Y', '5Y'];

const SERIES_COLORS_DARK = ['#00D084', '#3B82F6', '#EAB348'];
const SERIES_COLORS_LIGHT = ['#059669', '#2563EB', '#D97706'];

interface LoadedSeries {
  meta: CompareCandidate;
  points: OhlcSeriesPoint[];
  return1Y: number | null;
  cagr3Y: number | null;
  volatilityPct: number | null;
  maxDrawdownPct: number | null;
  periodReturnPct: number | null;
}

interface IndexComparePanelProps {
  primary: CompareCandidate;
  primaryPoints: OhlcSeriesPoint[];
  primaryReturn1Y: number | null;
  primaryCagr3Y: number | null;
  defaultPeerId?: string;
}

export function IndexComparePanel({
  primary,
  primaryPoints,
  primaryReturn1Y,
  primaryCagr3Y,
  defaultPeerId,
}: IndexComparePanelProps) {
  const { isDark } = useResolvedTheme();
  const [period, setPeriod] = useState<StockChartPeriod | '10Y'>('1Y');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const initial = defaultPeerId && defaultPeerId !== primary.id ? defaultPeerId : 'in:nifty-50';
    return initial === primary.id ? ['gl:sp500'] : [initial];
  });
  const [loadedPeers, setLoadedPeers] = useState<Record<string, LoadedSeries>>({});
  const [loadingPeer, setLoadingPeer] = useState(false);
  const [pickerValue, setPickerValue] = useState('');
  const chartWrapRef = useRef<HTMLDivElement | null>(null);

  const availablePeers = useMemo(
    () => COMPARE_CANDIDATES.filter((c) => c.id !== primary.id && !selectedIds.includes(c.id)),
    [primary.id, selectedIds]
  );

  useEffect(() => {
    if (selectedIds.length === 0) return;
    let cancelled = false;
    setLoadingPeer(true);

    Promise.allSettled(
      selectedIds.map(async (id) => {
        const meta = COMPARE_CANDIDATES.find((c) => c.id === id);
        if (!meta) return null;
        if (meta.region === 'india') {
          const res = await fetchIndianIndexDetail(meta.slug, period);
          const stats = computeSeriesRiskStats(res.points);
          return {
            meta,
            points: res.points,
            return1Y: res.performance.return1Y,
            cagr3Y: res.performance.cagr3Y,
            volatilityPct: res.performance.volatilityAnnualizedPct ?? stats.annualizedVolPct,
            maxDrawdownPct: res.performance.maxDrawdownPct ?? stats.maxDrawdownPct,
            periodReturnPct: stats.periodReturnPct,
          } satisfies LoadedSeries;
        }
        const res = await fetchGlobalIndexDetail(meta.slug, period);
        const stats = computeSeriesRiskStats(res.points);
        return {
          meta,
          points: res.points,
          return1Y: res.performance.return1Y,
          cagr3Y: res.performance.cagr3Y,
          volatilityPct: res.performance.volatilityAnnualizedPct ?? stats.annualizedVolPct,
          maxDrawdownPct: res.performance.maxDrawdownPct ?? stats.maxDrawdownPct,
          periodReturnPct: stats.periodReturnPct,
        } satisfies LoadedSeries;
      })
    )
      .then((results) => {
        if (cancelled) return;
        const next: Record<string, LoadedSeries> = {};
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value) {
            next[r.value.meta.id] = r.value;
          }
        }
        setLoadedPeers(next);
      })
      .finally(() => {
        if (!cancelled) setLoadingPeer(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedIds, period]);

  const primaryStats = useMemo(() => computeSeriesRiskStats(primaryPoints), [primaryPoints]);

  const allRows = useMemo(() => {
    const primaryRow: LoadedSeries & { isPrimary: boolean; correlation: number | null } = {
      meta: primary,
      points: primaryPoints,
      return1Y: primaryReturn1Y,
      cagr3Y: primaryCagr3Y,
      volatilityPct: primaryStats.annualizedVolPct,
      maxDrawdownPct: primaryStats.maxDrawdownPct,
      periodReturnPct: primaryStats.periodReturnPct,
      isPrimary: true,
      correlation: 1,
    };

    const peers = selectedIds
      .map((id) => loadedPeers[id])
      .filter((x): x is LoadedSeries => Boolean(x))
      .map((peer) => ({
        ...peer,
        isPrimary: false,
        correlation: computePairwiseCorrelation(primaryPoints, peer.points),
      }));

    return [primaryRow, ...peers];
  }, [primary, primaryPoints, primaryReturn1Y, primaryCagr3Y, primaryStats, selectedIds, loadedPeers]);

  const hasMixedCurrency = useMemo(() => {
    const set = new Set(allRows.map((r) => r.meta.currency));
    return set.size > 1;
  }, [allRows]);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el) return;
    const colors = isDark ? SERIES_COLORS_DARK : SERIES_COLORS_LIGHT;
    const bgColor = isDark ? '#0D0F11' : '#FFFFFF';
    const textColor = isDark ? '#6B7280' : '#64748B';
    const gridColor = isDark ? '#181A1E' : '#E2E8F0';

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 260,
      layout: {
        background: { type: ColorType.Solid, color: bgColor },
        textColor,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: gridColor },
      timeScale: { borderColor: gridColor },
    });

    let added = 0;
    allRows.forEach((row, idx) => {
      const normalized = normalizeToBase100(row.points);
      if (normalized.length < 2) return;
      const line = chart.addSeries(LineSeries, {
        color: colors[idx % colors.length],
        lineWidth: idx === 0 ? 2 : 1,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      });
      line.setData(
        normalized.map((p) => ({
          time: (/^\d+$/.test(p.time) ? Number(p.time) : p.time) as never,
          value: p.value,
        }))
      );
      added++;
    });

    if (added > 0) {
      chart.timeScale().fitContent();
    }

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
  }, [allRows, isDark]);

  const colors = isDark ? SERIES_COLORS_DARK : SERIES_COLORS_LIGHT;

  const handleAddPeer = () => {
    if (!pickerValue || selectedIds.length >= 2) return;
    setSelectedIds((prev) => [...prev, pickerValue]);
    setPickerValue('');
  };

  return (
    <section className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
            <GitCompareArrows className="h-4 w-4 text-nm-blue" aria-hidden="true" />
            <span>Compare Indices (Normalised Base = 100)</span>
          </div>
          <p className="mt-0.5 text-[11px] text-nm-text-muted">
            {hasMixedCurrency
              ? 'Local-currency returns shown (FX-neutral). Do not read as INR-converted performance.'
              : `All selected indices denominated in ${primary.currency}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {COMPARE_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={cn(
                'rounded px-2 min-h-[34px] sm:min-h-0 sm:h-7 font-mono text-[11px] font-medium cursor-pointer transition-colors',
                period === p
                  ? 'bg-nm-green/[0.1] text-nm-green border border-nm-green/40'
                  : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
              )}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Selected chips + add control */}
      <div className="flex flex-wrap items-center gap-2">
        {allRows.map((row, idx) => (
          <div
            key={row.meta.id}
            className="inline-flex items-center gap-2 rounded-md border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-1.5 text-xs"
          >
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: colors[idx % colors.length] }}
              aria-hidden="true"
            />
            <span className="font-medium text-nm-text-primary">{row.meta.label}</span>
            <span className="font-mono text-[10px] text-nm-text-muted">{row.meta.currency}</span>
            {!row.isPrimary && (
              <button
                type="button"
                onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== row.meta.id))}
                aria-label={`Remove ${row.meta.label} from comparison`}
                className="text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}

        {selectedIds.length < 2 && availablePeers.length > 0 && (
          <div className="inline-flex items-center gap-1.5">
            <select
              value={pickerValue}
              onChange={(e) => setPickerValue(e.target.value)}
              aria-label="Select benchmark to compare"
              className="h-8 rounded-md border border-nm-border-subtle bg-nm-bg-secondary px-2 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
            >
              <option value="">+ Add benchmark</option>
              {availablePeers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({c.currency})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddPeer}
              disabled={!pickerValue}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-elevated text-nm-text-primary hover:border-nm-green disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Add selected benchmark"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loadingPeer && (
          <span className="text-[11px] font-mono text-nm-text-muted">Loading series…</span>
        )}
      </div>

      {/* Normalised Comparison Chart */}
      <div
        ref={chartWrapRef}
        className="w-full overflow-hidden rounded-md border border-nm-border-subtle"
        style={{ height: 260 }}
      />

      {/* Comparison Metrics Table */}
      <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.03em] text-nm-text-muted">
              <th className="py-2 pr-4">Index</th>
              <th className="py-2 px-3 text-right">{period} Return</th>
              <th className="py-2 px-3 text-right">1Y Return</th>
              <th className="py-2 px-3 text-right">3Y CAGR</th>
              <th className="py-2 px-3 text-right">Volatility</th>
              <th className="py-2 px-3 text-right">Max DD</th>
              <th className="py-2 pl-3 text-right">Corr vs {primary.label}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-nm-border-subtle text-xs font-mono tabular-nums">
            {allRows.map((row, idx) => (
              <tr key={row.meta.id} className="hover:bg-nm-bg-elevated/50">
                <td className="py-2.5 pr-4 font-sans font-medium text-nm-text-primary whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: colors[idx % colors.length] }}
                    />
                    <span>{row.meta.label}</span>
                  </span>
                </td>
                <td
                  className={cn(
                    'py-2.5 px-3 text-right',
                    row.periodReturnPct === null
                      ? 'text-nm-text-muted'
                      : row.periodReturnPct >= 0
                        ? 'text-nm-green'
                        : 'text-nm-red'
                  )}
                >
                  {row.periodReturnPct !== null ? formatSignedPercent(row.periodReturnPct) : 'N/A'}
                </td>
                <td
                  className={cn(
                    'py-2.5 px-3 text-right',
                    row.return1Y === null
                      ? 'text-nm-text-muted'
                      : row.return1Y >= 0
                        ? 'text-nm-green'
                        : 'text-nm-red'
                  )}
                >
                  {row.return1Y !== null ? formatSignedPercent(row.return1Y) : 'N/A'}
                </td>
                <td
                  className={cn(
                    'py-2.5 px-3 text-right',
                    row.cagr3Y === null
                      ? 'text-nm-text-muted'
                      : row.cagr3Y >= 0
                        ? 'text-nm-green'
                        : 'text-nm-red'
                  )}
                >
                  {row.cagr3Y !== null ? formatSignedPercent(row.cagr3Y) : 'N/A'}
                </td>
                <td className="py-2.5 px-3 text-right text-nm-text-primary">
                  {row.volatilityPct !== null ? `${row.volatilityPct.toFixed(1)}%` : 'N/A'}
                </td>
                <td className="py-2.5 px-3 text-right text-nm-red">
                  {row.maxDrawdownPct !== null ? `${row.maxDrawdownPct.toFixed(1)}%` : 'N/A'}
                </td>
                <td className="py-2.5 pl-3 text-right text-nm-text-secondary">
                  {row.correlation !== null ? row.correlation.toFixed(2) : 'N/A'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
