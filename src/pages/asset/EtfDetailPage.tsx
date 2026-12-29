import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, GitCompare, Plus, X } from 'lucide-react';
import type { EtfDetailResponse } from '../../types/multiAsset';
import { ProvenanceStrip, ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import { MultiSeriesLineChart } from '../../components/multiasset/TerminalCharts';
import { MultiAssetRiskRayPanel } from '../../components/multiasset/MultiAssetRiskRayPanel';
import { MultiAssetSharkLensPanel } from '../../components/multiasset/MultiAssetSharkLensPanel';
import {
  AnalyticsToggleBar,
  BehavioralInsightsCard,
  CompareExtrasCard,
  DrawdownPatienceCard,
  MacroRegimeCard,
  SipSwpPanel,
  VerdictCard,
  type AnalyticsToggleState,
} from '../../components/analytics/NorthManAnalyticsCards';
import { hasRealVariance } from '../../lib/northmanEngine';
import { useMacroReferenceData } from '../../hooks/useMacroReferenceData';
import { AskNorthManAiButton } from '../../components/ai/AskNorthManAiButton';
import { LearnTermButton } from '../../components/learning/LearnTermButton';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { cn } from '../../utils/cn';

export function EtfDetailPage() {
  const { symbol = '' } = useParams<{ symbol: string }>();
  const { chartPalette } = useResolvedTheme();
  const seriesColors = [chartPalette.green, chartPalette.blue, chartPalette.amber, '#9333EA', chartPalette.red];
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<EtfDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'tracking' | 'compare'>(
    searchParams.get('compare') ? 'compare' : 'overview'
  );
  const [compareInput, setCompareInput] = useState('');
  const [comparison, setComparison] = useState<{
    etfs: EtfDetailResponse[];
    categoryMismatchWarning: string | null;
  } | null>(null);
  const macro = useMacroReferenceData('2016-01-01');
  const [lens, setLens] = useState<AnalyticsToggleState>({
    realInflation: false,
    postTax: false,
    currencyUsd: false,
  });

  const compareList = (searchParams.get('compare') ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  useEffect(() => {
    if (!symbol) return;
    setLoading(true);
    setError(null);
    fetch(`/api/multi-asset/etfs/${encodeURIComponent(symbol)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as EtfDetailResponse;
      })
      .then((d) => setDetail(d))
      .catch(() => setError('Unable to load ETF research profile.'))
      .finally(() => setLoading(false));
  }, [symbol]);

  useEffect(() => {
    const syms = compareList.length > 0 ? compareList : symbol ? [symbol.toUpperCase()] : [];
    if (tab !== 'compare' || syms.length === 0) return;
    fetch(`/api/multi-asset/etfs/compare?symbols=${encodeURIComponent(syms.join(','))}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res) setComparison(res);
      });
  }, [tab, symbol, searchParams]);

  const addCompare = (sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    const base = compareList.length > 0 ? compareList : [symbol.toUpperCase()];
    setSearchParams({ compare: Array.from(new Set([...base, clean])).slice(0, 5).join(',') });
    setCompareInput('');
    setTab('compare');
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-64 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-red">{error ?? 'ETF not found'}</div>
        <Link to="/asset-intelligence/etfs" className="text-xs text-nm-blue hover:underline">
          ← Back to ETF Screener
        </Link>
      </div>
    );
  }

  const { etf, priceSeries, navSeries, benchmarkSeries, periodicReturns, trackingMetrics, riskMetrics } = detail;
  const primarySeries = navSeries.length >= 30 ? navSeries : priceSeries;
  const validBenchmarkSeries =
    benchmarkSeries.length >= 2 && hasRealVariance(benchmarkSeries) ? benchmarkSeries : undefined;
  const etfIsDebt = /debt|gilt|bond|liquid|g-sec|bharat/i.test(`${etf.category} ${etf.name}`);

  return (
    <div className="space-y-4 md:space-y-6 pb-24">
      <section className="border-b border-nm-border-subtle pb-4 md:pb-5 space-y-3">
        <Link
          to="/asset-intelligence/etfs"
          className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>ETF Screener</span>
        </Link>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-secondary">
              <span className="font-mono text-nm-blue">NSE: {etf.symbol}</span>
              <span>·</span>
              <span className="font-mono">{etf.isin}</span>
              <span>·</span>
              <span>{etf.category}</span>
              <span>·</span>
              <span>{etf.amcName}</span>
            </div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">{etf.name}</h1>
            <div className="text-xs text-nm-text-muted">
              Underlying Benchmark: <span className="text-nm-text-secondary">{etf.underlyingBenchmark}</span>
            </div>
          </div>

          {/* Strictly Separated Market Price vs Official NAV vs iNAV */}
          <div className="grid grid-cols-1 min-[375px]:grid-cols-3 gap-3 sm:gap-4 shrink-0 font-mono tabular-nums border border-nm-border-subtle rounded-md bg-nm-bg-secondary p-3">
            <div>
              <div className="inline-flex items-center gap-1 text-[10px] text-nm-text-muted">
                <span>Market Price</span>
                <LearnTermButton term="Price vs NAV" />
              </div>
              <div className="text-base font-semibold text-nm-text-primary">
                {etf.marketPrice !== null ? `₹${etf.marketPrice.toFixed(2)}` : '—'}
              </div>
              <ProvenanceTag status={etf.priceProvenance.status} className="mt-1" />
            </div>
            <div className="border-t pt-2 min-[375px]:border-t-0 min-[375px]:pt-0 min-[375px]:border-l border-nm-border-subtle min-[375px]:pl-3">
              <div className="inline-flex items-center gap-1 text-[10px] text-nm-text-muted">
                <span>Official AMFI NAV</span>
                <LearnTermButton term="NAV" />
              </div>
              <div className="text-base font-semibold text-nm-green">
                {etf.officialNav !== null ? `₹${etf.officialNav.toFixed(2)}` : '—'}
              </div>
              <div className="text-[10px] text-nm-text-muted mt-0.5">{etf.officialNavDate ?? 'N/A'}</div>
            </div>
            <div className="border-t pt-2 min-[375px]:border-t-0 min-[375px]:pt-0 min-[375px]:border-l border-nm-border-subtle min-[375px]:pl-3">
              <div className="inline-flex items-center gap-1 text-[10px] text-nm-text-muted">
                <span>Live iNAV</span>
                <LearnTermButton term="Price vs NAV" />
              </div>
              <div className="text-sm font-semibold text-nm-text-muted">UNAVAILABLE</div>
              <div className="text-[10px] text-nm-text-muted mt-0.5">
                Prem/Disc:{' '}
                {etf.premiumDiscountPct !== null
                  ? `${etf.premiumDiscountPct > 0 ? '+' : ''}${etf.premiumDiscountPct.toFixed(2)}%`
                  : '—'}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            <ProvenanceStrip provenance={etf.priceProvenance} />
          </div>
          <AskNorthManAiButton
            context={{
              sourcePage: 'ETF Research',
              assetClass: 'etf',
              market: 'india',
              symbolOrId: etf.symbol,
              label: etf.name,
              suggestedPrompt: `Analyze ETF ${etf.symbol} (${etf.name}): market price vs official AMFI NAV, tracking error, RiskRay liquidity/slippage risks, and benchmark comparison.`,
            }}
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 pb-0.5">
          {(
            [
              ['overview', 'Price, NAV & Returns'],
              ['tracking', 'Tracking & RiskRay'],
              ['compare', 'Comparator (5)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap',
                tab === id
                  ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {tab === 'overview' && (
        <div className="space-y-5">
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              ['Tracking Error (1Y)', trackingMetrics.trackingError1YPct !== null ? `${trackingMetrics.trackingError1YPct}%` : '—'],
              ['Tracking Diff (1Y)', trackingMetrics.trackingDifference1YPct !== null ? `${trackingMetrics.trackingDifference1YPct > 0 ? '+' : ''}${trackingMetrics.trackingDifference1YPct}%` : '—'],
              ['Avg |Prem/Disc|', trackingMetrics.avgAbsPremiumDiscountPct !== null ? `${trackingMetrics.avgAbsPremiumDiscountPct}%` : '—'],
              ['Avg Daily Turnover', trackingMetrics.avgDailyTurnoverInr !== null ? `₹${(trackingMetrics.avgDailyTurnoverInr / 1e7).toFixed(2)} Cr` : '—'],
              ['Sharpe / Max DD', `${riskMetrics.sharpeRatio ?? '—'} / ${riskMetrics.maxDrawdownPct ?? '—'}%`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
                <div className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted">
                  <span>{label}</span>
                  <LearnTermButton term={label} />
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-nm-text-primary">{value}</div>
              </div>
            ))}
          </section>

          <MultiSeriesLineChart
            title="ETF Market Price vs Official AMFI NAV & Underlying Benchmark"
            subtitle="Inspect tracking consistency across secondary-market trades and end-of-day NAV"
            sourceLabel="Yahoo Finance NSE Trades · AMFI Daily NAV · Benchmark Index"
            series={[
              { id: 'price', label: `${etf.symbol} Market Price`, color: chartPalette.blue, points: priceSeries },
              ...(navSeries.length >= 2
                ? [{ id: 'nav', label: `${etf.symbol} AMFI NAV`, color: chartPalette.green, points: navSeries }]
                : []),
              ...(validBenchmarkSeries
                ? [{ id: 'bench', label: etf.underlyingBenchmark, color: chartPalette.amber, points: validBenchmarkSeries, dashed: true }]
                : []),
            ]}
          />

          <VerdictCard
            series={primarySeries}
            benchmarkSeries={validBenchmarkSeries}
            volatilityPct={riskMetrics.volatilityPct}
          />

          <AnalyticsToggleBar
            value={lens}
            onChange={setLens}
            cpiAvailable={macro.cpiAvailable}
            fxAvailable={macro.fxAvailable}
            assetType={etfIsDebt ? 'debt' : 'equity'}
            nominalCagrPct={
              periodicReturns.find((r) => r.label === '3Y')?.fundReturnPct ??
              periodicReturns.find((r) => r.label === '1Y')?.fundReturnPct ??
              null
            }
            cpiSeries={macro.cpiSeries}
            series={primarySeries}
            usdInrSeries={macro.usdInrSeries}
          />

          <DrawdownPatienceCard series={primarySeries} />

          <SipSwpPanel
            series={primarySeries}
            showSwp
            idPrefix={`etf-${etf.symbol}`}
          />

          <BehavioralInsightsCard series={primarySeries} />

          <MacroRegimeCard series={primarySeries} cpiSeries={macro.cpiSeries} />

          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
            <div className="border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.05em] text-nm-text-primary">
                ETF Return Comparison vs Benchmark
              </h2>
              <ProvenanceTag status="CALCULATED" />
            </div>
            <div className="overflow-x-auto [-webkit-overflow-scrolling:touch]">
              <table className="w-full min-w-[440px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-nm-text-muted">
                    <th className="py-2 px-3">Horizon</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3 text-right">ETF</th>
                    <th className="py-2 px-3 text-right">Benchmark</th>
                    <th className="py-2 px-3 text-right">Tracking Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                  {periodicReturns.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 px-3 text-nm-text-primary">{row.label}</td>
                      <td className="py-2 px-3 text-nm-text-muted">{row.type}</td>
                      <td className="py-2 px-3 text-right text-nm-green">
                        {row.fundReturnPct !== null ? `${row.fundReturnPct.toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right text-nm-text-secondary">
                        {row.benchmarkReturnPct !== null ? `${row.benchmarkReturnPct.toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right text-nm-text-primary">
                        {row.excessReturnPct !== null ? `${row.excessReturnPct > 0 ? '+' : ''}${row.excessReturnPct.toFixed(2)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'tracking' && (
        <div className="space-y-5">
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2 text-xs text-nm-text-secondary">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-nm-text-primary">Underlying Creation Basket / Constituent Disclosures</span>
              <ProvenanceTag status={detail.holdings.status} />
            </div>
            <p>{detail.holdings.unavailableReason}</p>
          </div>
          <MultiAssetRiskRayPanel assessment={detail.riskRay} />
          <MultiAssetSharkLensPanel panel={detail.sharkLens} />
        </div>
      )}

      {tab === 'compare' && (
        <div className="space-y-4">
          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-nm-green" />
                <span>Compare ETFs (Up to 5 Symbols)</span>
              </h2>
              <p className="text-xs text-nm-text-muted">Add NSE ETF tickers such as NIFTYBEES, SETFNIF50, GOLDBEES, BANKBEES.</p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addCompare(compareInput);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={compareInput}
                onChange={(e) => setCompareInput(e.target.value)}
                placeholder="ETF Symbol..."
                className="h-9 rounded border border-nm-border bg-nm-bg-secondary px-3 font-mono text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded bg-nm-green px-3 h-9 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>
          </section>

          {comparison && comparison.etfs.length > 0 && (
            <>
              {comparison.categoryMismatchWarning && (
                <div className="rounded border border-nm-amber/35 bg-nm-amber/10 p-3 text-xs text-nm-amber flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{comparison.categoryMismatchWarning}</span>
                </div>
              )}
              <MultiSeriesLineChart
                title="ETF Performance Comparison (Normalized Base = 100)"
                series={comparison.etfs.map((e, i) => ({
                  id: e.etf.symbol,
                  label: e.etf.symbol,
                  color: seriesColors[i % seriesColors.length],
                  points: e.priceSeries,
                }))}
              />
              <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-nm-text-muted">
                      <th className="py-2.5 px-3">ETF</th>
                      <th className="py-2.5 px-3 text-right">Market Price</th>
                      <th className="py-2.5 px-3 text-right">Official NAV</th>
                      <th className="py-2.5 px-3 text-right">Prem/Disc</th>
                      <th className="py-2.5 px-3 text-right">Tracking Err</th>
                      <th className="py-2.5 px-3 text-right">Turnover</th>
                      <th className="py-2.5 px-3 text-right">RiskRay</th>
                      <th className="py-2.5 px-3 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                    {comparison.etfs.map((item) => (
                      <tr key={item.etf.symbol}>
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-mono font-semibold text-nm-text-primary">{item.etf.symbol}</div>
                          <div className="text-[11px] text-nm-text-muted">{item.etf.category}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right">{item.etf.marketPrice !== null ? `₹${item.etf.marketPrice.toFixed(2)}` : '—'}</td>
                        <td className="py-2.5 px-3 text-right">{item.etf.officialNav !== null ? `₹${item.etf.officialNav.toFixed(2)}` : '—'}</td>
                        <td className="py-2.5 px-3 text-right">{item.etf.premiumDiscountPct !== null ? `${item.etf.premiumDiscountPct.toFixed(2)}%` : '—'}</td>
                        <td className="py-2.5 px-3 text-right">{item.trackingMetrics.trackingError1YPct !== null ? `${item.trackingMetrics.trackingError1YPct}%` : '—'}</td>
                        <td className="py-2.5 px-3 text-right">{item.trackingMetrics.avgDailyTurnoverInr !== null ? `₹${(item.trackingMetrics.avgDailyTurnoverInr / 1e7).toFixed(2)} Cr` : '—'}</td>
                        <td className="py-2.5 px-3 text-right text-nm-amber">{item.riskRay.overallScore !== null ? `${item.riskRay.overallScore} (${item.riskRay.riskBand})` : '—'}</td>
                        <td className="py-2.5 px-3 text-right">
                          {comparison.etfs.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = compareList.filter((s) => s !== item.etf.symbol);
                                setSearchParams(next.length > 0 ? { compare: next.join(',') } : {});
                              }}
                              className="text-nm-text-muted hover:text-nm-red cursor-pointer"
                            >
                              <X className="h-4 w-4 inline" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {comparison.etfs.length >= 2 && (
                <CompareExtrasCard
                  labelA={comparison.etfs[0].etf.symbol}
                  seriesA={
                    comparison.etfs[0].navSeries.length >= 30
                      ? comparison.etfs[0].navSeries
                      : comparison.etfs[0].priceSeries
                  }
                  labelB={comparison.etfs[1].etf.symbol}
                  seriesB={
                    comparison.etfs[1].navSeries.length >= 30
                      ? comparison.etfs[1].navSeries
                      : comparison.etfs[1].priceSeries
                  }
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
