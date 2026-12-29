import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Info, Minus } from 'lucide-react';
import type { EconomiaRankingPayload } from '../../types/economia';
import { getEconomiaRankings } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoAttributionBar,
  EcoDataInfoButton,
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
  EcoYearBadge,
  formatCompactCountryName,
  formatEcoValue,
  getCanonicalIndicatorLabel,
  getIndicatorPolarity,
} from '../components/EconomiaCommon';
import { EconomiaHorizontalBarChart } from '../components/EconomiaChart';

interface RankingIndicatorOption {
  id: string;
  label: string;
  category: string;
  defaultDir: 'desc' | 'asc';
}

const RANKING_INDICATORS: RankingIndicatorOption[] = [
  { id: 'world_bank:NY.GDP.MKTP.CD', label: 'GDP (current US$)', category: 'Growth & Output', defaultDir: 'desc' },
  { id: 'world_bank:NY.GDP.MKTP.KD.ZG', label: 'GDP growth (annual %)', category: 'Growth & Output', defaultDir: 'desc' },
  { id: 'world_bank:NY.GDP.PCAP.CD', label: 'GDP per capita (current US$)', category: 'Growth & Output', defaultDir: 'desc' },
  { id: 'world_bank:SP.POP.TOTL', label: 'Population, total', category: 'People & Demographics', defaultDir: 'desc' },
  { id: 'world_bank:SP.DYN.LE00.IN', label: 'Life expectancy at birth (years)', category: 'People & Demographics', defaultDir: 'desc' },
  { id: 'world_bank:FP.CPI.TOTL.ZG', label: 'Inflation, consumer prices (annual %)', category: 'Prices & Labour', defaultDir: 'asc' },
  { id: 'world_bank:SL.UEM.TOTL.ZS', label: 'Unemployment, total (% of labor force)', category: 'Prices & Labour', defaultDir: 'asc' },
  { id: 'world_bank:GC.DOD.TOTL.GD.ZS', label: 'Central government debt, total (% of GDP)', category: 'Public Finance & Reserves', defaultDir: 'desc' },
  { id: 'world_bank:FI.RES.TOTL.CD', label: 'Total reserves, incl. gold (current US$)', category: 'Public Finance & Reserves', defaultDir: 'desc' },
  { id: 'world_bank:EG.FEC.RNEW.ZS', label: 'Renewable energy consumption (% of total)', category: 'Energy & Sustainability', defaultDir: 'desc' },
];

const RANKING_CATEGORIES = ['All Categories', ...Array.from(new Set(RANKING_INDICATORS.map((i) => i.category)))];

export function EconomiaRankingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const indicatorId = searchParams.get('indicator') ?? 'world_bank:NY.GDP.MKTP.CD';
  const direction: 'desc' | 'asc' = searchParams.get('direction') === 'asc' ? 'asc' : 'desc';
  const region = searchParams.get('region') ?? 'all';
  const periodParam = searchParams.get('period') ?? 'latest';

  const activeOption = useMemo(
    () => RANKING_INDICATORS.find((i) => i.id === indicatorId) ?? RANKING_INDICATORS[0],
    [indicatorId]
  );

  const [categoryFilter, setCategoryFilter] = useState<string>('All Categories');
  const [data, setData] = useState<EconomiaRankingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const filteredIndicators = useMemo(
    () =>
      categoryFilter === 'All Categories'
        ? RANKING_INDICATORS
        : RANKING_INDICATORS.filter((i) => i.category === categoryFilter || i.id === indicatorId),
    [categoryFilter, indicatorId]
  );

  const mode: 'latest' | 'common' = periodParam === 'latest' ? 'latest' : 'common';

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaRankings({
        indicator: indicatorId,
        direction,
        region,
        period: periodParam,
        limit: 150,
      });
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorId, direction, region, periodParam]);

  const setParam = (key: string, val: string) => {
    const next = new URLSearchParams(searchParams);
    next.set(key, val);
    setSearchParams(next);
  };

  const switchMode = (nextMode: 'latest' | 'common') => {
    if (nextMode === 'latest') {
      setParam('period', 'latest');
    } else {
      const preferred =
        data?.resolvedPeriod && data.availablePeriods.includes(data.resolvedPeriod)
          ? data.resolvedPeriod
          : data?.availablePeriods[0];
      if (preferred) setParam('period', preferred);
    }
  };

  const topCompareSlugs = useMemo(
    () => (data?.entries ?? []).slice(0, 5).map((e) => e.entitySlug).join(','),
    [data]
  );

  const maxAbs = data?.entries.reduce((acc, e) => Math.max(acc, Math.abs(e.value)), 0) || 1;

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
              Global League Tables
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
              Economic Rankings
            </h1>
            <p className="mt-1 text-sm max-w-2xl" style={{ color: 'var(--eco-muted)' }}>
              Compare sovereign economies and territories side by side. Regional, economic-group, and world aggregates are excluded from rankings.
            </p>
          </div>
          {data && data.entries.length >= 2 && (
            <Link
              to={`/economia/compare?indicator=${encodeURIComponent(indicatorId)}&entities=${encodeURIComponent(topCompareSlugs)}`}
              className="eco-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold shrink-0 self-start sm:self-auto"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Compare Top 5</span>
            </Link>
          )}
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar eco-no-scrollbar eco-scroll-fade-right pb-0.5 pr-6 md:pr-0">
          {RANKING_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  if (cat !== 'All Categories' && activeOption.category !== cat) {
                    const first = RANKING_INDICATORS.find((i) => i.category === cat);
                    if (first) {
                      const next = new URLSearchParams(searchParams);
                      next.set('indicator', first.id);
                      next.set('direction', first.defaultDir);
                      next.set('period', 'latest');
                      setSearchParams(next);
                    }
                  }
                }}
                className="px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: active ? 'var(--eco-cobalt-soft)' : 'var(--eco-surface)',
                  color: active ? 'var(--eco-cobalt)' : 'var(--eco-ink-soft)',
                  borderColor: active ? '#bdd2f5' : 'var(--eco-border)',
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="eco-card p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              aria-label="Select ranking indicator"
              value={indicatorId}
              onChange={(e) => {
                const found = RANKING_INDICATORS.find((i) => i.id === e.target.value);
                const next = new URLSearchParams(searchParams);
                next.set('indicator', e.target.value);
                if (found) next.set('direction', found.defaultDir);
                next.set('period', 'latest');
                setSearchParams(next);
              }}
              className="eco-input h-10 px-3 text-xs font-medium"
            >
              {filteredIndicators.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>

            <select
              aria-label="Sort direction"
              value={direction}
              onChange={(e) => setParam('direction', e.target.value)}
              className="eco-input h-10 px-3 text-xs"
            >
              <option value="desc">Highest first</option>
              <option value="asc">Lowest first</option>
            </select>

            <select
              aria-label="Filter by region"
              value={region}
              onChange={(e) => setParam('region', e.target.value)}
              className="eco-input h-10 px-3 text-xs"
            >
              <option value="all">All regions</option>
              {data?.availableRegions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>

            <select
              aria-label="Select reference period"
              value={periodParam}
              onChange={(e) => setParam('period', e.target.value)}
              className="eco-input h-10 px-3 text-xs"
            >
              <option value="latest">Latest available per economy</option>
              {data?.availablePeriods.map((p) => (
                <option key={p} value={p}>{p} (Exact reference year)</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t text-xs" style={{ borderColor: 'var(--eco-border)' }}>
            <div className="inline-flex rounded-md border overflow-hidden" style={{ borderColor: 'var(--eco-border-strong)' }}>
              <button
                type="button"
                onClick={() => switchMode('latest')}
                className="px-3 py-1.5 font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: mode === 'latest' ? 'var(--eco-cobalt)' : 'var(--eco-surface)',
                  color: mode === 'latest' ? '#FFFFFF' : 'var(--eco-ink-soft)',
                }}
              >
                Latest available
              </button>
              <button
                type="button"
                onClick={() => switchMode('common')}
                disabled={!data?.availablePeriods.length}
                className="px-3 py-1.5 font-semibold cursor-pointer transition-colors disabled:opacity-40"
                style={{
                  backgroundColor: mode === 'common' ? 'var(--eco-cobalt)' : 'var(--eco-surface)',
                  color: mode === 'common' ? '#FFFFFF' : 'var(--eco-ink-soft)',
                }}
              >
                Common reference year
              </button>
            </div>

            {data?.indicator && (
              <div className="flex items-center gap-2 text-[11.5px]" style={{ color: 'var(--eco-muted)' }}>
                <span>
                  {data.totalRanked} economies ranked
                  {data.previousPeriod ? ` · Movement vs ${data.previousPeriod}` : ''}
                </span>
                <EcoDataInfoButton
                  title={getCanonicalIndicatorLabel(data.indicator.id, data.indicator.title)}
                  providerName={data.indicator.providerName ?? data.indicator.providerId}
                  unit={data.indicator.unit}
                  period={mode === 'common' ? periodParam : data.resolvedPeriod}
                  frequency={data.indicator.frequency}
                  lastUpdated={data.indicator.lastRetrievedAt}
                  licenseLabel={data.indicator.licenseLabel}
                  attributionText={data.indicator.attributionText}
                  notes={
                    data.excludedAggregates > 0
                      ? `${data.excludedAggregates} regional, income-group, and world aggregates were excluded to ensure fair comparisons.`
                      : data.indicator.limitations
                  }
                  sourceUrl={data.indicator.sourceUrl}
                />
              </div>
            )}
          </div>
        </div>

        {loading && <EcoLoadingPanel label="Computing global rankings..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}
        {!loading && !error && data && data.entries.length === 0 && (
          <EcoEmptyPanel
            title="No ranked observations for this filter"
            description="Try switching to 'Latest available' or widening the region filter."
          />
        )}

        {data && !loading && data.entries.length > 0 && (
          <>
            {data.mixedPeriods && mode === 'latest' && (
              <div
                className="rounded-lg border px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                style={{ backgroundColor: 'var(--eco-cobalt-soft)', borderColor: '#c8daf8', color: 'var(--eco-ink-soft)' }}
              >
                <div className="flex items-start gap-2">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--eco-cobalt)' }} />
                  <span>
                    Latest available observations span multiple reference years (most common: <strong>{data.resolvedPeriod}</strong>). Reference year is shown beside each value.
                  </span>
                </div>
                {data.resolvedPeriod && (
                  <button
                    type="button"
                    onClick={() => setParam('period', data.resolvedPeriod!)}
                    className="font-semibold hover:underline shrink-0 self-start sm:self-auto cursor-pointer"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    Lock to {data.resolvedPeriod}
                  </button>
                )}
              </div>
            )}

            {/* Top-12 Visual Distribution */}
            <section className="eco-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                    Top {Math.min(12, data.entries.length)} Economies — {getCanonicalIndicatorLabel(data.indicator?.id ?? activeOption.id, data.indicator?.title ?? activeOption.label)}
                  </h2>
                  <p className="text-[11.5px]" style={{ color: 'var(--eco-muted)' }}>
                    {mode === 'common'
                      ? `Exact reference year ${periodParam}`
                      : `Latest published observation per economy (reference period shown on each bar)`}
                  </p>
                </div>
                {data.indicator && (
                  <Link
                    to={`/economia/indicators/${encodeURIComponent(data.indicator.id)}`}
                    className="text-xs font-semibold hover:underline"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    Explore indicator history
                  </Link>
                )}
              </div>

              <EconomiaHorizontalBarChart
                items={data.entries.map((entry) => ({
                  id: entry.entityId,
                  label: entry.entityName,
                  flagEmoji: entry.flagEmoji,
                  value: entry.value,
                  period: mode === 'latest' ? entry.period : null,
                }))}
                unit={data.indicator?.unit ?? data.entries[0]?.unit}
                labelHint={data.indicator?.title ?? activeOption.label}
                referenceYear={Number(data.resolvedPeriod?.slice(0, 4)) || undefined}
                limit={12}
              />
            </section>

            {/* Full Rankings Table */}
            <div className="eco-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="eco-table w-full text-left border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="px-4 py-3 w-14">Rank</th>
                      <th className="px-3 py-3 w-20">Change</th>
                      <th className="px-4 py-3">Economy</th>
                      <th className="px-4 py-3 hidden sm:table-cell">Region</th>
                      <th className="px-4 py-3 w-44 hidden lg:table-cell">Scale</th>
                      <th className="px-4 py-3 text-right">Value</th>
                      <th className="px-4 py-3 text-right">Period</th>
                      <th className="px-4 py-3 text-right hidden md:table-cell">Compare</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.entries.map((entry) => {
                      const pct = Math.max(2, Math.min(100, (Math.abs(entry.value) / maxAbs) * 100));
                      const delta = entry.rankChange;
                      const polarity = getIndicatorPolarity(`${indicatorId} ${data.indicator?.title ?? ''}`);
                      const rankUpGood = direction === 'asc' ? polarity !== 'higher_is_better' : polarity !== 'lower_is_better';
                      const refYear = Number(data.resolvedPeriod?.slice(0, 4)) || undefined;
                      const comparePair =
                        entry.entitySlug === 'united-states'
                          ? 'united-states,china'
                          : `${entry.entitySlug},united-states`;
                      return (
                        <tr key={entry.entityId}>
                          <td className="px-4 py-2.5 eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                            {entry.rank}
                          </td>
                          <td className="px-3 py-2.5 eco-num">
                            {delta === null || delta === undefined ? (
                              <span style={{ color: 'var(--eco-muted)' }}>—</span>
                            ) : delta > 0 ? (
                              <span
                                className="inline-flex items-center gap-0.5 font-semibold"
                                style={{ color: rankUpGood ? 'var(--eco-teal)' : 'var(--eco-rose)' }}
                                title={entry.previousRank ? `Up from #${entry.previousRank} in ${entry.previousPeriod ?? data.previousPeriod ?? 'prior period'}` : undefined}
                              >
                                <ArrowUpRight className="h-3.5 w-3.5" />
                                {delta}
                              </span>
                            ) : delta < 0 ? (
                              <span
                                className="inline-flex items-center gap-0.5 font-semibold"
                                style={{ color: rankUpGood ? 'var(--eco-rose)' : 'var(--eco-teal)' }}
                                title={entry.previousRank ? `Down from #${entry.previousRank} in ${entry.previousPeriod ?? data.previousPeriod ?? 'prior period'}` : undefined}
                              >
                                <ArrowDownRight className="h-3.5 w-3.5" />
                                {Math.abs(delta)}
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-0.5"
                                style={{ color: 'var(--eco-muted)' }}
                                title={`Unchanged from ${entry.previousPeriod ?? data.previousPeriod ?? 'prior period'}`}
                              >
                                <Minus className="h-3 w-3" />
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <Link
                              to={`/economia/countries/${entry.entitySlug}`}
                              className="inline-flex items-center gap-2 font-semibold hover:underline"
                              style={{ color: 'var(--eco-ink)' }}
                            >
                              {entry.flagEmoji && <span className="shrink-0">{entry.flagEmoji}</span>}
                              <span>{formatCompactCountryName(entry.entityName)}</span>
                            </Link>
                            <div className="sm:hidden text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
                              {entry.region ?? '—'}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 hidden sm:table-cell" style={{ color: 'var(--eco-ink-soft)' }}>
                            {entry.region ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 hidden lg:table-cell">
                            <div className="h-2 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--eco-surface-alt)' }}>
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: entry.value < 0 ? 'var(--eco-rose)' : 'var(--eco-cobalt)',
                                }}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right eco-num font-semibold" style={{ color: 'var(--eco-ink)' }}>
                            {formatEcoValue(entry.value, entry.unit ?? data.indicator?.unit, false, data.indicator?.title ?? activeOption.label)}
                          </td>
                          <td className="px-4 py-2.5 text-right eco-num" style={{ color: 'var(--eco-muted)' }}>
                            <EcoYearBadge period={entry.period} referenceYear={refYear} compact />
                          </td>
                          <td className="px-4 py-2.5 text-right hidden md:table-cell">
                            <Link
                              to={`/economia/compare?indicator=${encodeURIComponent(indicatorId)}&entities=${encodeURIComponent(comparePair)}`}
                              className="font-medium hover:underline"
                              style={{ color: 'var(--eco-cobalt)' }}
                            >
                              Compare
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {data.indicator && (
                <div className="px-4 pb-3">
                  <EcoAttributionBar
                    providerName={data.indicator.providerName ?? data.indicator.providerId}
                    licenseLabel={data.indicator.licenseLabel}
                    attributionText={data.indicator.attributionText}
                    sourceUrl={data.indicator.sourceUrl}
                  />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}
