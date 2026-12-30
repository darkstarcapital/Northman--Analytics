import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, Bookmark, GitCompare, Info, Plus, RefreshCw, X } from 'lucide-react';
import type {
  MutualFundComparisonResponse,
  MutualFundDetailResponse,
} from '../../types/multiAsset';
import { ProvenanceStrip, ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import {
  DrawdownAreaChart,
  MultiSeriesLineChart,
} from '../../components/multiasset/TerminalCharts';
import { MultiAssetRiskRayPanel } from '../../components/multiasset/MultiAssetRiskRayPanel';
import { MultiAssetSharkLensPanel } from '../../components/multiasset/MultiAssetSharkLensPanel';
import {
  AnimatedMetricValue,
} from '../../components/multiasset/MutualFundWidgets';
import {
  AnalyticsToggleBar,
  BehavioralInsightsCard,
  CompareExtrasCard,
  DirectRegularLeakageCard,
  DrawdownPatienceCard,
  MacroRegimeCard,
  SipSwpPanel,
  VerdictCard,
  type AnalyticsToggleState,
} from '../../components/analytics/NorthManAnalyticsCards';
import { useMacroReferenceData } from '../../hooks/useMacroReferenceData';
import { useMutualFundWatchlist } from '../../hooks/useMutualFundWatchlist';
import { computeMaxDrawdownAndRecovery } from '../../utils/multiAssetCalculations';
import {
  formatSchemeName,
  formatShortCategory,
  formatShortNavDate,
  hasBenchmarkVariance,
  isEtfScheme,
} from '../../utils/mutualFundHelpers';
import { AskNorthManAiButton } from '../../components/ai/AskNorthManAiButton';
import { LearnTermButton } from '../../components/learning/LearnTermButton';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { useNmReducedMotion } from '../../motion';
import { cn } from '../../utils/cn';

const INSTITUTIONAL_EASE = [0.22, 1, 0.36, 1] as const;

const DETAIL_TABS = [
  { id: 'overview', label: 'Performance & NAV' },
  { id: 'risk', label: 'Risk & RiskRay' },
  { id: 'portfolio', label: 'Disclosures' },
  { id: 'compare', label: 'Compare (5)' },
] as const;

export function MutualFundDetailPage() {
  const { schemeCode = '' } = useParams<{ schemeCode: string }>();
  const { isSaved, toggleSaved } = useMutualFundWatchlist();
  const { chartPalette } = useResolvedTheme();
  const reducedMotion = useNmReducedMotion();
  const seriesColors = [chartPalette.green, chartPalette.blue, chartPalette.amber, '#9333EA', chartPalette.red];
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<MutualFundDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<'overview' | 'risk' | 'portfolio' | 'compare'>(
    searchParams.get('compare') ? 'compare' : 'overview'
  );
  const [compareInput, setCompareInput] = useState('');
  const [comparison, setComparison] = useState<MutualFundComparisonResponse | null>(null);
  const [comparing, setComparing] = useState(false);
  const macro = useMacroReferenceData('2016-01-01');
  const [lens, setLens] = useState<AnalyticsToggleState>({
    realInflation: false,
    postTax: false,
    currencyUsd: false,
  });

  const compareList = (searchParams.get('compare') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const fetchDetail = useCallback(
    (forceRefresh = false) => {
      if (!schemeCode) return;
      if (forceRefresh) setRetrying(true);
      else setLoading(true);
      setError(null);
      const url = `/api/multi-asset/mutual-funds/${encodeURIComponent(schemeCode)}${forceRefresh ? '?refresh=1' : ''}`;
      fetch(url)
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return (await r.json()) as MutualFundDetailResponse;
        })
        .then((d) => setDetail(d))
        .catch(() => setError('Unable to load mutual fund research profile.'))
        .finally(() => {
          setLoading(false);
          setRetrying(false);
        });
    },
    [schemeCode]
  );

  useEffect(() => {
    fetchDetail(false);
  }, [fetchDetail]);

  useEffect(() => {
    const codes = compareList.length > 0 ? compareList : schemeCode ? [schemeCode] : [];
    if (tab !== 'compare' || codes.length === 0) return;
    setComparing(true);
    fetch(`/api/multi-asset/mutual-funds/compare?codes=${encodeURIComponent(codes.join(','))}`)
      .then((r) => (r.ok ? (r.json() as Promise<MutualFundComparisonResponse>) : null))
      .then((res) => {
        if (res) setComparison(res);
      })
      .finally(() => setComparing(false));
  }, [tab, schemeCode, searchParams]);

  const addCompareCode = (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    const base = compareList.length > 0 ? compareList : [schemeCode];
    const next = Array.from(new Set([...base, clean])).slice(0, 5);
    setSearchParams({ compare: next.join(',') });
    setCompareInput('');
    setTab('compare');
  };

  const removeCompareCode = (code: string) => {
    const next = compareList.filter((c) => c !== code);
    if (next.length === 0) setSearchParams({});
    else setSearchParams({ compare: next.join(',') });
  };

  if (loading) {
    return (
      <div className="space-y-4 pb-24">
        <div className="h-28 rounded-md border border-nm-border-subtle bg-nm-bg-card nm-shimmer" />
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-20 rounded-md border border-nm-border-subtle bg-nm-bg-card nm-shimmer" />
          ))}
        </div>
        <div className="h-64 rounded-md border border-nm-border-subtle bg-nm-bg-card nm-shimmer" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-red">{error ?? 'Scheme not found'}</div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => fetchDetail(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-blue cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
          <Link to="/asset-intelligence/mutual-funds" className="text-xs text-nm-blue hover:underline">
            ← Back to Mutual Fund Screener
          </Link>
        </div>
      </div>
    );
  }

  const {
    scheme,
    benchmark,
    navSeries,
    benchmarkSeries,
    periodicReturns,
    calendarYearReturns,
    rollingReturns,
    riskMetrics,
    directRegularCounterpart,
  } = detail;

  const displayName = formatSchemeName(scheme.schemeName);
  const shortCategory = formatShortCategory(scheme.broadCategory, scheme.sebiCategory);
  const schemeIsEtf = scheme.isEtf ?? isEtfScheme(scheme.schemeName, scheme.sebiCategory);
  const hasNavHistory = navSeries.length >= 2;
  const isMismatchedDebtBenchmark =
    scheme.broadCategory === 'Debt' && benchmark.symbol === '^NSEI';
  const benchmarkUnavailable =
    isMismatchedDebtBenchmark ||
    Boolean(benchmark.isUnavailable) ||
    benchmarkSeries.length < 2 ||
    !hasBenchmarkVariance(benchmarkSeries);
  const bookmarked = isSaved(scheme.schemeCode);

  const ddObj = computeMaxDrawdownAndRecovery(navSeries.slice(-756));

  const kpiCards: Array<{
    label: string;
    value: number | null | undefined;
    format: (v: number) => string;
    toneClass?: string;
  }> = [
    {
      label: '1Y CAGR',
      value: periodicReturns.find((r) => r.label === '1Y')?.fundReturnPct ?? null,
      format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`,
      toneClass:
        (periodicReturns.find((r) => r.label === '1Y')?.fundReturnPct ?? 0) >= 0
          ? 'text-nm-green'
          : 'text-nm-red',
    },
    {
      label: '3Y CAGR',
      value: periodicReturns.find((r) => r.label === '3Y')?.fundReturnPct ?? null,
      format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`,
      toneClass:
        (periodicReturns.find((r) => r.label === '3Y')?.fundReturnPct ?? 0) >= 0
          ? 'text-nm-green'
          : 'text-nm-red',
    },
    {
      label: '5Y CAGR',
      value: periodicReturns.find((r) => r.label === '5Y')?.fundReturnPct ?? null,
      format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`,
      toneClass:
        (periodicReturns.find((r) => r.label === '5Y')?.fundReturnPct ?? 0) >= 0
          ? 'text-nm-green'
          : 'text-nm-red',
    },
    {
      label: '3Y Volatility',
      value: riskMetrics.volatilityPct,
      format: (v) => `${v.toFixed(2)}%`,
      toneClass: 'text-nm-text-primary',
    },
    {
      label: 'Sharpe Ratio',
      value: riskMetrics.sharpeRatio,
      format: (v) => v.toFixed(2),
      toneClass: 'text-nm-text-primary',
    },
    {
      label: 'Max Drawdown',
      value: riskMetrics.maxDrawdownPct,
      format: (v) => `${v.toFixed(2)}%`,
      toneClass: 'text-nm-red',
    },
  ];

  const chartSeries = [
    { id: 'fund', label: displayName.slice(0, 34), color: chartPalette.green, points: navSeries },
    ...(!benchmarkUnavailable
      ? [{ id: 'bench', label: benchmark.name, color: chartPalette.blue, points: benchmarkSeries, dashed: true }]
      : []),
  ];

  return (
    <div className="space-y-4 md:space-y-6 pb-24">
      {/* Decluttered 4-Line Institutional Hero */}
      <section className="border-b border-nm-border-subtle pb-3 md:pb-4 space-y-2.5">
        <Link
          to="/asset-intelligence/mutual-funds"
          className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Mutual Fund Screener</span>
        </Link>

        <div className="space-y-1.5 min-w-0">
          {/* Line 1: AMC Name + compact Plan / Option pills */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="text-xs font-medium text-nm-text-secondary truncate max-w-[210px] sm:max-w-none">
              {scheme.amcName}
            </span>
            <span
              className={cn(
                'rounded border px-1.5 py-0 font-mono text-[10px] font-medium whitespace-nowrap',
                scheme.plan === 'Direct'
                  ? 'border-nm-green/35 bg-nm-green/10 text-nm-green'
                  : 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber'
              )}
            >
              {scheme.plan}
            </span>
            <span className="rounded border border-nm-border bg-nm-bg-secondary px-1.5 py-0 font-mono text-[10px] font-medium text-nm-text-secondary whitespace-nowrap">
              {scheme.option}
            </span>
            {schemeIsEtf && (
              <span className="rounded border border-nm-blue/35 bg-nm-blue/10 px-1.5 py-0 font-mono text-[10px] font-semibold text-nm-blue whitespace-nowrap">
                ETF
              </span>
            )}
          </div>

          {/* Line 2: Bold Scheme Name */}
          <h1 className="text-lg sm:text-xl md:text-2xl font-semibold leading-tight tracking-tight text-nm-text-primary">
            {displayName}
          </h1>

          {/* Line 3: Short clean category */}
          <div className="text-xs font-medium text-nm-text-muted">
            {shortCategory}
          </div>

          {/* Line 4: Bold NAV + compact actions, with single tiny muted date line below */}
          <div className="pt-1 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-nm-text-primary">
                  {scheme.nav !== null ? `₹${scheme.nav.toFixed(4)}` : '—'}
                </span>
                <LearnTermButton term="NAV" />
              </div>
              <div className="mt-0.5 inline-flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-[0.04em] text-nm-text-muted tabular-nums">
                <span>DAILY NAV · {formatShortNavDate(scheme.navDate)}</span>
                <button
                  type="button"
                  onClick={() => setTab('portfolio')}
                  title="View AMFI code, ISIN, benchmark & disclosures"
                  aria-label="View scheme disclosures and metadata"
                  className="inline-flex items-center text-nm-text-muted hover:text-nm-blue cursor-pointer"
                >
                  <Info className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              <AskNorthManAiButton
                context={{
                  sourcePage: 'Mutual Fund Detail',
                  assetClass: 'mutual_fund',
                  market: 'india',
                  symbolOrId: scheme.schemeCode,
                  label: displayName,
                  suggestedPrompt: `Analyze AMFI scheme ${scheme.schemeCode} (${displayName}): trailing returns, Sharpe ratio, max drawdown, RiskRay score, and benchmark comparison.`,
                }}
              />
              <button
                type="button"
                onClick={() => setTab('compare')}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-2.5 text-xs font-medium text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-blue cursor-pointer whitespace-nowrap transition-all active:scale-[0.98]"
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Compare</span>
              </button>
              <button
                type="button"
                onClick={() => toggleSaved(scheme.schemeCode)}
                aria-label={bookmarked ? 'Remove from saved funds' : 'Save fund to watchlist'}
                aria-pressed={bookmarked}
                data-testid="mf-detail-bookmark"
                className={cn(
                  'inline-flex h-8 w-8 items-center justify-center rounded-md border transition-all active:scale-[0.95] cursor-pointer',
                  bookmarked
                    ? 'border-nm-amber/45 bg-nm-amber/15 text-nm-amber'
                    : 'border-nm-border bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                <Bookmark className={cn('h-3.5 w-3.5', bookmarked && 'fill-current')} />
              </button>
            </div>
          </div>
        </div>

        {/* Sub-navigation Tabs with Sliding Pill & Right-Edge Gradient Fade */}
        <div className="relative pt-1">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 pr-8">
            {DETAIL_TABS.map(({ id, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={cn(
                    'relative rounded-md border px-2.5 sm:px-3 py-1.5 text-[11.5px] sm:text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors',
                    active
                      ? 'border-nm-green/40 text-nm-green'
                      : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="mf-detail-active-tab"
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.25, ease: INSTITUTIONAL_EASE }}
                      className="absolute inset-0 rounded-[5px] bg-nm-green/10"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-1 bottom-0.5 w-8 bg-gradient-to-l from-nm-bg-primary to-transparent"
          />
        </div>
      </section>

      {tab === 'overview' && (
        <div className="space-y-5">
          {/* Empty / Insufficient NAV History Helpful Banner */}
          {!hasNavHistory ? (
            <section className="rounded-md border border-nm-amber/35 bg-nm-amber/10 p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-nm-amber shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-nm-text-primary">
                    Historical NAV data is unavailable or insufficient for this scheme
                  </div>
                  <p className="text-xs text-nm-text-secondary">
                    The AMFI archive did not return enough daily NAV points for #{scheme.schemeCode} to compute trailing returns, SIP backtests, or drawdowns. You can retry fetching fresh data below.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={retrying}
                onClick={() => fetchDetail(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-nm-amber/40 bg-nm-bg-card px-3.5 py-2 text-xs font-semibold text-nm-amber hover:bg-nm-amber/15 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', retrying && 'animate-spin')} />
                <span>{retrying ? 'Retrying...' : 'Retry'}</span>
              </button>
            </section>
          ) : (
            <>
              {/* Balanced 3x2 KPI Grid (Zero Orphan Cards) */}
              <section className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3">
                {kpiCards.map((kpi) => (
                  <div key={kpi.label} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 sm:p-3.5">
                    <div className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted">
                      <span>{kpi.label}</span>
                      <LearnTermButton term={kpi.label} />
                    </div>
                    <div className={cn('mt-1 font-mono text-lg font-semibold tabular-nums', kpi.value !== null && kpi.value !== undefined ? kpi.toneClass : 'text-nm-text-muted')}>
                      <AnimatedMetricValue value={kpi.value} format={kpi.format} />
                    </div>
                  </div>
                ))}
              </section>

              <MultiSeriesLineChart
                title={benchmarkUnavailable ? 'NAV Performance History' : 'NAV Performance vs Benchmark Index'}
                subtitle={
                  benchmarkUnavailable
                    ? 'Daily AMFI NAV history'
                    : `Daily AMFI NAV history vs ${benchmark.name}`
                }
                notice={benchmarkUnavailable ? 'Benchmark history unavailable — showing scheme NAV only.' : undefined}
                sourceLabel={
                  benchmarkUnavailable
                    ? 'MFAPI / AMFI Daily NAV'
                    : 'MFAPI / AMFI Daily NAV & Yahoo Finance Benchmark'
                }
                series={chartSeries}
              />

              {/* Deterministic Plain-English Verdict */}
              <VerdictCard
                series={navSeries}
                benchmarkSeries={benchmarkUnavailable ? undefined : benchmarkSeries}
                volatilityPct={riskMetrics.volatilityPct}
              />

              {/* After Inflation / Post-Tax / INR <-> USD Lens */}
              <AnalyticsToggleBar
                value={lens}
                onChange={setLens}
                cpiAvailable={macro.cpiAvailable}
                fxAvailable={macro.fxAvailable}
                assetType={scheme.broadCategory === 'Debt' ? 'debt' : 'equity'}
                nominalCagrPct={
                  periodicReturns.find((r) => r.label === '3Y')?.fundReturnPct ??
                  periodicReturns.find((r) => r.label === '1Y')?.fundReturnPct ??
                  null
                }
                cpiSeries={macro.cpiSeries}
                series={navSeries}
                usdInrSeries={macro.usdInrSeries}
              />

              {/* Worst Fall & Recovery Card */}
              <DrawdownPatienceCard series={navSeries} />

              {/* Direct vs Regular Commission Leakage Meter (auto-hides if no counterpart) */}
              <DirectRegularLeakageCard
                counterpart={directRegularCounterpart}
                currentPlan={scheme.plan}
              />

              {/* SIP Time-Machine / SWP Income / Goal Planner */}
              <SipSwpPanel
                series={navSeries}
                showSwp
                idPrefix={`mf-${scheme.schemeCode}`}
              />

              {/* Timing Reality Check & Missed Best 10 Days */}
              <BehavioralInsightsCard series={navSeries} />

              {/* Stress & Macro Regime Returns */}
              <MacroRegimeCard series={navSeries} cpiSeries={macro.cpiSeries} />

              {/* Periodic & Rolling Returns */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
                  <div className="border-b border-nm-border-subtle bg-nm-bg-secondary px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2">
                    <h2 className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.05em] text-nm-text-primary">
                      Trailing &amp; Since-Inception Returns
                    </h2>
                    <ProvenanceTag status="CALCULATED" />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11.5px] sm:text-xs">
                      <thead>
                        <tr className="border-b border-nm-border-subtle text-nm-text-muted">
                          <th className="py-2 px-2 sm:px-3">Period</th>
                          <th className="py-2 px-1.5 sm:px-3">Method</th>
                          <th className="py-2 px-2 sm:px-3 text-right">Fund</th>
                          <th className="py-2 px-2 sm:px-3 text-right">Index</th>
                          <th className="hidden sm:table-cell py-2 px-3 text-right">Alpha</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                        {periodicReturns.map((row) => {
                          const benchUnavailableRow = benchmarkUnavailable || row.benchmarkReturnPct === null;
                          return (
                            <tr key={row.label}>
                              <td className="py-2 px-2 sm:px-3 text-nm-text-primary font-sans sm:font-mono whitespace-nowrap">
                                {row.label === 'Since Inception' ? 'Since Inc.' : row.label}
                              </td>
                              <td className="py-2 px-1.5 sm:px-3 text-nm-text-muted text-[10.5px] sm:text-xs">
                                {row.type === 'Absolute' ? 'Abs' : 'CAGR'}
                              </td>
                              <td
                                className={cn(
                                  'py-2 px-2 sm:px-3 text-right whitespace-nowrap',
                                  row.fundReturnPct === null
                                    ? 'text-nm-text-muted'
                                    : row.fundReturnPct >= 0
                                      ? 'text-nm-green'
                                      : 'text-nm-red'
                                )}
                              >
                                {row.fundReturnPct !== null ? `${row.fundReturnPct.toFixed(2)}%` : 'N/A'}
                              </td>
                              <td className="py-2 px-2 sm:px-3 text-right text-nm-text-secondary whitespace-nowrap">
                                {!benchUnavailableRow && row.benchmarkReturnPct !== null
                                  ? `${row.benchmarkReturnPct.toFixed(2)}%`
                                  : 'N/A'}
                              </td>
                              <td className="hidden sm:table-cell py-2 px-3 text-right text-nm-text-primary whitespace-nowrap">
                                {!benchUnavailableRow && row.excessReturnPct !== null
                                  ? `${row.excessReturnPct > 0 ? '+' : ''}${row.excessReturnPct.toFixed(2)}%`
                                  : 'N/A'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
                    <div className="border-b border-nm-border-subtle bg-nm-bg-secondary px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2">
                      <h2 className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.05em] text-nm-text-primary">
                        <span>Rolling Return Consistency</span>
                        <LearnTermButton term="Rolling Returns" />
                      </h2>
                      <ProvenanceTag status="CALCULATED" />
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
                        <thead>
                          <tr className="border-b border-nm-border-subtle text-nm-text-muted">
                            <th className="py-2 px-2 sm:px-3">Window</th>
                            <th className="py-2 px-1.5 sm:px-3 text-right">Mean</th>
                            <th className="py-2 px-1.5 sm:px-3 text-right">Min–Max</th>
                            <th className="py-2 px-1.5 sm:px-3 text-right">+ve</th>
                            <th className="py-2 px-2 sm:px-3 text-right">Beat</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                          {rollingReturns.map((r) => (
                            <tr key={r.horizonLabel}>
                              <td className="py-2 px-2 sm:px-3 text-nm-text-primary whitespace-nowrap">
                                {r.horizonLabel.replace(' Rolling', '')}
                              </td>
                              <td className="py-2 px-1.5 sm:px-3 text-right text-nm-green whitespace-nowrap">
                                {r.meanPct !== null ? `${r.meanPct.toFixed(1)}%` : '—'}
                              </td>
                              <td className="py-2 px-1.5 sm:px-3 text-right text-nm-text-secondary whitespace-nowrap">
                                {r.minPct !== null && r.maxPct !== null
                                  ? `${r.minPct.toFixed(0)}/${r.maxPct.toFixed(0)}%`
                                  : '—'}
                              </td>
                              <td className="py-2 px-1.5 sm:px-3 text-right text-nm-text-primary whitespace-nowrap">
                                {r.pctPositive !== null ? `${r.pctPositive.toFixed(0)}%` : '—'}
                              </td>
                              <td className="py-2 px-2 sm:px-3 text-right text-nm-blue whitespace-nowrap">
                                {!benchmarkUnavailable && r.pctBeatBenchmark !== null
                                  ? `${r.pctBeatBenchmark.toFixed(0)}%`
                                  : 'N/A'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {calendarYearReturns.length > 0 && (
                    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 sm:p-4 space-y-2">
                      <h2 className="text-xs font-semibold uppercase tracking-[0.05em] text-nm-text-primary">
                        Calendar Year Returns
                      </h2>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                        {calendarYearReturns.map((cy) => (
                          <div key={cy.year} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                            <div className="text-[11px] text-nm-text-muted">{cy.year}</div>
                            <div
                              className={cn(
                                'font-semibold',
                                cy.fundReturnPct === null
                                  ? 'text-nm-text-muted'
                                  : cy.fundReturnPct >= 0
                                    ? 'text-nm-green'
                                    : 'text-nm-red'
                              )}
                            >
                              {cy.fundReturnPct !== null ? `${cy.fundReturnPct.toFixed(2)}%` : '—'}
                            </div>
                            <div className="text-[10px] text-nm-text-muted">
                              Idx{' '}
                              {!benchmarkUnavailable && cy.benchmarkReturnPct !== null
                                ? `${cy.benchmarkReturnPct.toFixed(1)}%`
                                : 'N/A'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'risk' && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              ['Volatility (Ann.)', riskMetrics.volatilityPct !== null ? `${riskMetrics.volatilityPct}%` : '—'],
              ['Sharpe Ratio', riskMetrics.sharpeRatio !== null ? String(riskMetrics.sharpeRatio) : '—'],
              ['Sortino Ratio', riskMetrics.sortinoRatio !== null ? String(riskMetrics.sortinoRatio) : '—'],
              ['Max Drawdown', riskMetrics.maxDrawdownPct !== null ? `${riskMetrics.maxDrawdownPct}%` : '—'],
              [
                'Beta / Alpha',
                benchmarkUnavailable
                  ? 'N/A'
                  : `${riskMetrics.beta ?? '—'} / ${riskMetrics.alphaPct !== null ? `${riskMetrics.alphaPct}%` : '—'}`,
              ],
              [
                'Up / Down Capture',
                benchmarkUnavailable
                  ? 'N/A'
                  : `${riskMetrics.upsideCapturePct ?? '—'}% / ${riskMetrics.downsideCapturePct ?? '—'}%`,
              ],
            ].map(([label, value]) => (
              <div key={label} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
                <div className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted">
                  <span>{label}</span>
                  <LearnTermButton term={label} />
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-nm-text-primary">{value}</div>
              </div>
            ))}
          </section>

          <DrawdownAreaChart
            title="Trailing 3Y Underwater Drawdown Curve"
            drawdownSeries={ddObj.drawdownSeries}
          />

          <MultiAssetRiskRayPanel assessment={detail.riskRay} />
        </div>
      )}

      {tab === 'portfolio' && (
        <div className="space-y-5">
          {/* Technical Metadata & Registry Provenance (moved out of Hero) */}
          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3">
              <div>
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Scheme Identifiers &amp; Data Provenance
                </h2>
                <p className="text-xs text-nm-text-muted">
                  Official AMFI India daily registry metadata, SEBI categorization, and benchmark pairing.
                </p>
              </div>
              <ProvenanceTag
                status={scheme.navProvenance.status}
                label={scheme.navProvenance.status === 'LIVE' ? 'DAILY NAV' : undefined}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-nm-text-muted">AMFI Scheme Code</div>
                <div className="mt-1 font-mono text-sm font-medium text-nm-blue">
                  #{scheme.schemeCode}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-nm-text-muted">Verified ISIN(s)</div>
                <div className="mt-1 font-mono text-xs text-nm-text-primary break-all">
                  {scheme.isinGrowth ?? scheme.isinReinvestment ?? '—'}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-nm-text-muted">SEBI Category</div>
                <div className="mt-1 text-xs font-medium text-nm-text-primary">
                  {scheme.sebiCategory}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-nm-text-muted">Benchmark Proxy</div>
                <div className="mt-1 text-xs font-medium text-nm-text-primary">
                  {isMismatchedDebtBenchmark ? 'Unavailable (no valid Debt proxy)' : benchmark.name}
                  {!isMismatchedDebtBenchmark && benchmarkUnavailable && (
                    <span className="ml-1 text-nm-amber">(history unavailable)</span>
                  )}
                </div>
              </div>
            </div>

            <ProvenanceStrip
              provenance={scheme.navProvenance}
              tagLabel={scheme.navProvenance.status === 'LIVE' ? 'DAILY NAV' : undefined}
            />
          </section>

          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3">
              <div>
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Scheme Factsheet &amp; Monthly SEBI Portfolio Disclosures
                </h2>
                <p className="text-xs text-nm-text-muted">{detail.schemeDetails.sourceNote}</p>
              </div>
              <ProvenanceTag status={detail.portfolioDisclosure.status} />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="inline-flex items-center gap-1 text-nm-text-muted">
                  <span>Total Expense Ratio (TER)</span>
                  <LearnTermButton term="TER" />
                </div>
                <div className="mt-1 font-mono text-sm text-nm-text-muted">UNAVAILABLE</div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
                <div className="text-nm-text-muted">Scheme AUM</div>
                <div className="mt-1 font-mono text-sm text-nm-text-muted">UNAVAILABLE</div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 col-span-2 sm:col-span-1">
                <div className="text-nm-text-muted">Monthly Holdings Sheet</div>
                <div className="mt-1 font-mono text-sm text-nm-text-muted">SEBI T+10 AMC Excel</div>
              </div>
            </div>

            <div className="rounded border border-nm-border bg-nm-bg-secondary p-3.5 text-xs text-nm-text-secondary">
              {detail.portfolioDisclosure.unavailableReason}
            </div>
          </section>

          <MultiAssetSharkLensPanel panel={detail.sharkLens} />
        </div>
      )}

      {tab === 'compare' && (
        <div className="space-y-4">
          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
                  <GitCompare className="h-4 w-4 text-nm-green" />
                  <span>Compare Mutual Funds (Up to 5 AMFI Codes)</span>
                </h2>
                <p className="text-xs text-nm-text-muted">
                  Add AMFI scheme codes (e.g. 122639, 118989, 120503) or pick from category peers below.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addCompareCode(compareInput);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={compareInput}
                  onChange={(e) => setCompareInput(e.target.value)}
                  placeholder="AMFI Scheme Code..."
                  className="h-9 min-w-0 flex-1 rounded border border-nm-border bg-nm-bg-secondary px-3 font-mono text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded bg-nm-green px-3 h-9 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </form>
            </div>

            {detail.categoryPeers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-nm-text-muted">Quick peers:</span>
                {detail.categoryPeers.slice(0, 5).map((p) => (
                  <button
                    key={p.schemeCode}
                    type="button"
                    onClick={() => addCompareCode(p.schemeCode)}
                    className="rounded border border-nm-border bg-nm-bg-secondary px-2 py-1 text-nm-text-secondary hover:text-nm-green cursor-pointer"
                  >
                    + {formatSchemeName(p.schemeName).slice(0, 28)} ({p.schemeCode})
                  </button>
                ))}
              </div>
            )}
          </section>

          {comparing && (
            <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-6 text-xs text-nm-text-muted">
              Computing aligned NAV curves and correlations...
            </div>
          )}

          {comparison && comparison.schemes.length > 0 && (
            <>
              {(comparison.categoryMismatchWarning || comparison.planMismatchWarning) && (
                <div className="rounded-md border border-nm-amber/35 bg-nm-amber/10 p-3.5 space-y-1 text-xs text-nm-amber">
                  {comparison.categoryMismatchWarning && (
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{comparison.categoryMismatchWarning}</span>
                    </div>
                  )}
                  {comparison.planMismatchWarning && (
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{comparison.planMismatchWarning}</span>
                    </div>
                  )}
                </div>
              )}

              <MultiSeriesLineChart
                title="Normalized Comparison (Base = 100)"
                subtitle="Daily AMFI NAV comparison across selected schemes"
                series={comparison.schemes.map((s, idx) => ({
                  id: s.scheme.schemeCode,
                  label: `${formatSchemeName(s.scheme.schemeName).slice(0, 28)} (${s.scheme.plan})`,
                  color: seriesColors[idx % seriesColors.length],
                  points: s.navSeries,
                }))}
              />

              <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-nm-text-muted">
                      <th className="py-2.5 px-3">Scheme</th>
                      <th className="py-2.5 px-3">Category · Plan</th>
                      <th className="py-2.5 px-3 text-right">1Y CAGR</th>
                      <th className="py-2.5 px-3 text-right">3Y CAGR</th>
                      <th className="py-2.5 px-3 text-right">Volatility</th>
                      <th className="py-2.5 px-3 text-right">Sharpe</th>
                      <th className="py-2.5 px-3 text-right">Max DD</th>
                      <th className="py-2.5 px-3 text-right">RiskRay</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                    {comparison.schemes.map((s) => {
                      const r1 = s.periodicReturns.find((p) => p.label === '1Y')?.fundReturnPct;
                      const r3 = s.periodicReturns.find((p) => p.label === '3Y')?.fundReturnPct;
                      return (
                        <tr key={s.scheme.schemeCode}>
                          <td className="py-2.5 px-3 font-sans">
                            <div className="font-medium text-nm-text-primary">{formatSchemeName(s.scheme.schemeName)}</div>
                            <div className="text-[11px] text-nm-text-muted font-mono">#{s.scheme.schemeCode}</div>
                          </td>
                          <td className="py-2.5 px-3 font-sans text-nm-text-secondary">
                            <div>{s.scheme.broadCategory}</div>
                            <div className="text-[11px] text-nm-text-muted">{s.scheme.plan} · {s.scheme.option}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-nm-green">{r1 != null ? `${r1.toFixed(2)}%` : '—'}</td>
                          <td className="py-2.5 px-3 text-right text-nm-green">{r3 != null ? `${r3.toFixed(2)}%` : '—'}</td>
                          <td className="py-2.5 px-3 text-right">{s.riskMetrics.volatilityPct != null ? `${s.riskMetrics.volatilityPct}%` : '—'}</td>
                          <td className="py-2.5 px-3 text-right">{s.riskMetrics.sharpeRatio ?? '—'}</td>
                          <td className="py-2.5 px-3 text-right text-nm-red">{s.riskMetrics.maxDrawdownPct != null ? `${s.riskMetrics.maxDrawdownPct}%` : '—'}</td>
                          <td className="py-2.5 px-3 text-right text-nm-amber">
                            {s.riskRay.overallScore !== null ? `${s.riskRay.overallScore} (${s.riskRay.riskBand})` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {comparison.schemes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeCompareCode(s.scheme.schemeCode)}
                                aria-label="Remove from comparison"
                                className="text-nm-text-muted hover:text-nm-red cursor-pointer"
                              >
                                <X className="h-4 w-4 inline" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {comparison.schemes.length >= 2 && (
                <CompareExtrasCard
                  labelA={formatSchemeName(comparison.schemes[0].scheme.schemeName).slice(0, 26)}
                  seriesA={comparison.schemes[0].navSeries}
                  labelB={formatSchemeName(comparison.schemes[1].scheme.schemeName).slice(0, 26)}
                  seriesB={comparison.schemes[1].navSeries}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
