import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Globe2,
  Search,
  X,
} from 'lucide-react';
import type {
  EconomiaLeaderGroup,
  EconomiaOverviewPayload,
  EconomiaWorldMapPayload,
} from '../../types/economia';
import { getEconomiaOverview, getEconomiaWorldMap } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoDataInfoButton,
  EcoErrorPanel,
  EcoSparkline,
  formatEcoValue,
} from '../components/EconomiaCommon';
import { EconomiaWorldMap } from '../components/EconomiaWorldMap';

const QUICK_COUNTRY_PILLS = [
  { slug: 'india', label: 'India', flag: '🇮🇳' },
  { slug: 'united-states', label: 'USA', flag: '🇺🇸' },
  { slug: 'china', label: 'China', flag: '🇨🇳' },
  { slug: 'germany', label: 'Germany', flag: '🇩🇪' },
  { slug: 'japan', label: 'Japan', flag: '🇯🇵' },
  { slug: 'australia', label: 'Australia', flag: '🇦🇺' },
  { slug: 'brazil', label: 'Brazil', flag: '🇧🇷' },
  { slug: 'south-africa', label: 'South Africa', flag: '🇿🇦' },
];

const INDICATOR_SUGGESTIONS = [
  { label: 'GDP (current US$)', q: 'GDP current US$' },
  { label: 'GDP growth (annual %)', q: 'GDP growth' },
  { label: 'CPI Inflation', q: 'inflation' },
  { label: 'Unemployment rate (%)', q: 'unemployment' },
  { label: 'Exports (% of GDP)', q: 'exports' },
  { label: 'Population, total', q: 'population' },
  { label: 'Life expectancy at birth', q: 'life expectancy' },
  { label: 'Renewable energy consumption', q: 'renewable energy' },
  { label: 'Public debt', q: 'public debt' },
];

const CORE_SNAPSHOT_IDS = new Set([
  'world_bank:NY.GDP.MKTP.CD',
  'world_bank:NY.GDP.MKTP.KD.ZG',
  'world_bank:FP.CPI.TOTL.ZG',
  'world_bank:SL.UEM.TOTL.ZS',
]);

function getShortKpiLabel(indicatorId: string, rawLabel: string): string {
  const id = indicatorId.toUpperCase();
  if (id.includes('NY.GDP.MKTP.CD')) return 'GDP';
  if (id.includes('NY.GDP.MKTP.KD.ZG')) return 'GDP Growth';
  if (id.includes('FP.CPI.TOTL.ZG')) return 'Inflation';
  if (id.includes('SL.UEM.TOTL.ZS')) return 'Unemployment';
  if (id.includes('SP.POP.TOTL')) return 'Population';
  if (id.includes('SP.DYN.LE00')) return 'Life Expectancy';
  if (id.includes('NE.EXP.GNFS.ZS')) return 'Exports % GDP';
  if (id.includes('EG.FEC.RNEW')) return 'Renewable Energy';
  return rawLabel.split('(')[0].trim();
}

function getRankingTabLabel(group: EconomiaLeaderGroup): string {
  const id = group.indicatorId.toUpperCase();
  if (id.includes('NY.GDP.MKTP.CD')) return 'Largest';
  if (id.includes('NY.GDP.MKTP.KD.ZG')) return 'Fastest';
  if (id.includes('FP.CPI.TOTL.ZG')) return 'Inflation';
  if (id.includes('SL.UEM.TOTL.ZS')) return 'Jobs';
  return group.title.split(' ')[0];
}

function formatCompactDelta(
  changeAbs: number | null | undefined,
  changePct: number | null | undefined,
  unit: string | null | undefined,
  labelHint?: string | null
): { text: string; positive: boolean } | null {
  if (changeAbs === null || changeAbs === undefined || !Number.isFinite(changeAbs)) return null;
  const lower = `${unit ?? ''} ${labelHint ?? ''}`.toLowerCase();
  const isPct =
    lower.includes('%') ||
    lower.includes('percent') ||
    lower.includes('unemployment') ||
    lower.includes('inflation');
  if (isPct) {
    const sign = changeAbs >= 0 ? '+' : '';
    return { text: `${sign}${changeAbs.toFixed(2)}pp`, positive: changeAbs >= 0 };
  }
  if (changePct !== null && changePct !== undefined && Number.isFinite(changePct)) {
    const sign = changePct >= 0 ? '+' : '';
    return { text: `${sign}${changePct.toFixed(1)}%`, positive: changePct >= 0 };
  }
  return null;
}

function isYearStale(period: string | null | undefined, refYear: number): boolean {
  if (!period) return false;
  const yr = Number(period.slice(0, 4));
  return Number.isFinite(yr) && yr > 1900 && refYear - yr > 2;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-hidden="true">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="eco-card p-3.5 sm:p-4 h-[108px]">
            <div className="h-3 w-20 rounded bg-[#e2e8f0]" />
            <div className="mt-4 h-7 w-24 rounded bg-[#e2e8f0]" />
            <div className="mt-2 h-3 w-14 rounded bg-[#f1f5f9]" />
          </div>
        ))}
      </div>
      <div className="eco-card p-5 h-[320px] flex items-center justify-center">
        <div className="h-6 w-32 rounded-full bg-[#f1f5f9]" />
      </div>
    </div>
  );
}

export function EconomiaOverviewPage() {
  const navigate = useNavigate();
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const [overview, setOverview] = useState<EconomiaOverviewPayload | null>(null);
  const [mapPayload, setMapPayload] = useState<EconomiaWorldMapPayload | null>(null);
  const [selectedMapInd, setSelectedMapInd] = useState('world_bank:NY.GDP.MKTP.CD');
  const [selectedMapPeriod, setSelectedMapPeriod] = useState('latest');
  const [loading, setLoading] = useState(true);
  const [mapLoading, setMapLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showAllMetrics, setShowAllMetrics] = useState(false);

  const [activeRankIdx, setActiveRankIdx] = useState(0);
  const [latestYearOnly, setLatestYearOnly] = useState(false);
  const [sovereignOnly, setSovereignOnly] = useState(true);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, mp] = await Promise.all([
        getEconomiaOverview(),
        getEconomiaWorldMap(selectedMapInd, selectedMapPeriod),
      ]);
      setOverview(ov);
      setMapPayload(mp);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const refreshWorldMap = async (indId: string, period: string) => {
    setMapLoading(true);
    try {
      const mp = await getEconomiaWorldMap(indId, period);
      setMapPayload(mp);
    } catch {
      // keep previous map view on transient failure
    } finally {
      setMapLoading(false);
    }
  };

  const handleMapIndicatorChange = (indId: string) => {
    setSelectedMapInd(indId);
    setSelectedMapPeriod('latest');
    void refreshWorldMap(indId, 'latest');
  };

  const handleMapPeriodChange = (period: string) => {
    setSelectedMapPeriod(period);
    void refreshWorldMap(selectedMapInd, period);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchFocused(false);
    navigate(q ? `/economia/indicators?q=${encodeURIComponent(q)}` : '/economia/indicators');
  };

  // Country quick pills merged with real backend metadata when available
  const countryPills = useMemo(() => {
    const bySlug = new Map((overview?.featuredEconomies ?? []).map((c) => [c.slug, c]));
    return QUICK_COUNTRY_PILLS.map((pill) => {
      const real = bySlug.get(pill.slug);
      return {
        slug: pill.slug,
        label: pill.label,
        flag: real?.flagEmoji || pill.flag,
      };
    });
  }, [overview?.featuredEconomies]);

  // Search suggestions (instant client-side match across countries + indicator concepts)
  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const countryMatches = (q
      ? countryPills.filter((c) => c.label.toLowerCase().includes(q) || c.slug.includes(q))
      : countryPills.slice(0, 4)
    ).slice(0, 4);
    const indicatorMatches = (q
      ? INDICATOR_SUGGESTIONS.filter(
          (i) => i.label.toLowerCase().includes(q) || i.q.toLowerCase().includes(q)
        )
      : INDICATOR_SUGGESTIONS.slice(0, 4)
    ).slice(0, 4);
    return { countryMatches, indicatorMatches };
  }, [searchQuery, countryPills]);

  // Reference year for stale-year warnings (latest year across snapshot & map)
  const globalRefYear = useMemo(() => {
    const years: number[] = [];
    const mapYr = Number(mapPayload?.referencePeriod?.slice(0, 4));
    if (Number.isFinite(mapYr) && mapYr > 1900) years.push(mapYr);
    for (const m of overview?.globalSnapshot ?? []) {
      const yr = Number(m.period?.slice(0, 4));
      if (Number.isFinite(yr) && yr > 1900) years.push(yr);
    }
    if (years.length > 0) return Math.max(...years);
    return new Date().getFullYear();
  }, [overview?.globalSnapshot, mapPayload?.referencePeriod]);

  // Split Global Snapshot into core 4 + expandable extra metrics
  const { coreMetrics, extraMetrics } = useMemo(() => {
    const all = overview?.globalSnapshot ?? [];
    const core = all.filter((m) => CORE_SNAPSHOT_IDS.has(m.indicatorId));
    const extra = all.filter((m) => !CORE_SNAPSHOT_IDS.has(m.indicatorId));
    if (core.length === 0) {
      return { coreMetrics: all.slice(0, 4), extraMetrics: all.slice(4) };
    }
    return { coreMetrics: core, extraMetrics: extra };
  }, [overview?.globalSnapshot]);

  // Quick Compare top 5 economies synced with the active World Atlas indicator
  const quickCompareRows = useMemo(() => {
    const data = (mapPayload?.data ?? []).filter(
      (d) => d.value !== null && d.value !== undefined && Number.isFinite(d.value)
    );
    const id = selectedMapInd.toUpperCase();
    const isLowBetter = id.includes('SL.UEM') || id.includes('FP.CPI');
    const sorted = [...data].sort((a, b) =>
      isLowBetter
        ? (a.value as number) - (b.value as number)
        : (b.value as number) - (a.value as number)
    );
    const top = sorted.slice(0, 5);
    const maxAbs = top.reduce((acc, row) => Math.max(acc, Math.abs(row.value as number)), 0);
    return { rows: top, maxAbs, isLowBetter };
  }, [mapPayload?.data, selectedMapInd]);

  // Tabbed Rankings filtering (Sovereign Only + Latest Year Only)
  const leaderGroups = overview?.leaderGroups ?? [];
  const safeRankIdx = Math.min(activeRankIdx, Math.max(0, leaderGroups.length - 1));
  const activeGroup = leaderGroups[safeRankIdx] ?? null;

  const filteredRankRows = useMemo(() => {
    if (!activeGroup) return [];
    const refYear = Number(activeGroup.referencePeriod?.slice(0, 4)) || globalRefYear;
    const rows = activeGroup.entries.filter((entry) => {
      if (sovereignOnly && entry.entityType && entry.entityType !== 'country') {
        return false;
      }
      if (latestYearOnly && activeGroup.referencePeriod) {
        return entry.period === activeGroup.referencePeriod || Number(entry.period?.slice(0, 4)) >= refYear;
      }
      return true;
    });
    const top = rows.slice(0, 8);
    const maxAbs = top.reduce((acc, row) => Math.max(acc, Math.abs(row.value)), 0);
    return top.map((entry, idx) => ({
      ...entry,
      displayRank: idx + 1,
      barPct: maxAbs > 0 ? Math.max(4, Math.min(100, (Math.abs(rowAbs(entry.value)) / maxAbs) * 100)) : 0,
      stale: isYearStale(entry.period, refYear),
    }));
  }, [activeGroup, sovereignOnly, latestYearOnly, globalRefYear]);

  const compareEntitiesParam =
    quickCompareRows.rows.length >= 2
      ? quickCompareRows.rows.slice(0, 4).map((r) => r.slug).join(',')
      : 'united-states,china,india,germany';

  return (
    <EconomiaShell>
      <div className="space-y-6 sm:space-y-7">
        {/* 1. Search + Horizontal Country Pills (zero backend/DB counters) */}
        <section className="space-y-3">
          <div className="flex flex-col gap-1">
            <h1
              className="text-2xl sm:text-[32px] font-bold tracking-[-0.03em] leading-[1.12]"
              style={{ color: 'var(--eco-ink)' }}
            >
              Global economic data, distilled.
            </h1>
            <p className="text-[13px] sm:text-sm" style={{ color: 'var(--eco-muted)' }}>
              Verified macroeconomic series across countries, indicators, and historical cycles.
            </p>
          </div>

          <div ref={searchWrapRef} className="relative max-w-2xl">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <Search
                className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--eco-muted)' }}
              />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search country or indicator..."
                aria-label="Search country or indicator"
                className="eco-input w-full h-11 pl-10 pr-10 text-sm shadow-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-[#f1f5f9] cursor-pointer"
                  style={{ color: 'var(--eco-muted)' }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>

            {searchFocused &&
              (searchSuggestions.countryMatches.length > 0 ||
                searchSuggestions.indicatorMatches.length > 0) && (
                <div
                  className="absolute left-0 right-0 top-12 z-30 rounded-2xl border bg-white p-2 shadow-lg"
                  style={{ borderColor: 'var(--eco-border)' }}
                >
                  {searchSuggestions.countryMatches.length > 0 && (
                    <div className="mb-1.5">
                      <div
                        className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.06em]"
                        style={{ color: 'var(--eco-muted)' }}
                      >
                        Countries
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {searchSuggestions.countryMatches.map((c) => (
                          <Link
                            key={c.slug}
                            to={`/economia/countries/${c.slug}`}
                            onClick={() => setSearchFocused(false)}
                            className="flex items-center gap-2 rounded-xl px-2.5 min-h-[38px] text-[13px] font-medium hover:bg-[#f1f5f9]"
                            style={{ color: 'var(--eco-ink)' }}
                          >
                            <span>{c.flag}</span>
                            <span className="truncate">{c.label}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchSuggestions.indicatorMatches.length > 0 && (
                    <div>
                      <div
                        className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.06em]"
                        style={{ color: 'var(--eco-muted)' }}
                      >
                        Indicators
                      </div>
                      <div className="space-y-0.5">
                        {searchSuggestions.indicatorMatches.map((ind) => (
                          <Link
                            key={ind.q}
                            to={`/economia/indicators?q=${encodeURIComponent(ind.q)}`}
                            onClick={() => setSearchFocused(false)}
                            className="flex items-center justify-between rounded-xl px-2.5 min-h-[38px] text-[13px] font-medium hover:bg-[#f1f5f9]"
                            style={{ color: 'var(--eco-ink-soft)' }}
                          >
                            <span className="truncate">{ind.label}</span>
                            <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--eco-muted)' }} />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
          </div>

          {/* Single-row horizontal scrollable country pills */}
          <div className="flex items-center gap-2 overflow-x-auto eco-no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 py-0.5">
            {countryPills.map((c) => (
              <Link
                key={c.slug}
                to={`/economia/countries/${c.slug}`}
                className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3.5 min-h-[36px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors hover:border-[#2563eb] hover:text-[#2563eb]"
                style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink)' }}
              >
                <span aria-hidden="true">{c.flag}</span>
                <span>{c.label}</span>
              </Link>
            ))}
          </div>
        </section>

        {loading && <OverviewSkeleton />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void loadOverview()} />}

        {overview && !loading && (
          <>
            {/* 2. Global Snapshot (2x2 KPI Bento Grid on mobile, 4-col on desktop) */}
            {overview.globalSnapshot.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2
                      className="text-base sm:text-lg font-semibold tracking-[-0.015em]"
                      style={{ color: 'var(--eco-ink)' }}
                    >
                      Global Snapshot
                    </h2>
                  </div>
                  <Link
                    to="/economia/countries/world"
                    className="inline-flex items-center gap-1 text-xs font-medium hover:text-[#2563eb] hover:underline whitespace-nowrap shrink-0"
                    style={{ color: 'var(--eco-muted)' }}
                  >
                    <span>World Bank · WLD aggregate</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                  {[...coreMetrics, ...extraMetrics].map((m, idx) => {
                    const isExtra = idx >= coreMetrics.length;
                    const delta = formatCompactDelta(m.changeAbs, m.changePct, m.unit, m.label);
                    const stale = isYearStale(m.period, globalRefYear);
                    const shortLabel = getShortKpiLabel(m.indicatorId, m.label);
                    const sparkColor =
                      delta && !delta.positive ? '#dc2626' : '#2563eb';
                    const hasSpark = Array.isArray(m.history) && m.history.length >= 2;
                    return (
                      <div
                        key={m.indicatorId}
                        className={`eco-card eco-card-hover p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0 ${
                          isExtra && !showAllMetrics ? 'hidden lg:flex' : 'flex'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5 min-w-0">
                          <Link
                            to={`/economia/indicators/${encodeURIComponent(m.indicatorId)}?entity=wld`}
                            className="text-[11.5px] sm:text-xs font-medium truncate hover:underline"
                            style={{ color: 'var(--eco-muted)' }}
                            title={m.label}
                          >
                            {shortLabel}
                          </Link>
                          <EcoDataInfoButton
                            title={m.label}
                            providerName={m.providerName}
                            unit={m.unit}
                            period={m.period}
                            frequency={m.frequency}
                            lastUpdated={m.retrievedAt}
                            statusFlag={m.statusFlag}
                            attributionText={m.attributionText}
                            sourceUrl={m.sourceUrl}
                          />
                        </div>

                        <div className="flex items-end justify-between gap-1.5 min-w-0">
                          <Link
                            to={`/economia/indicators/${encodeURIComponent(m.indicatorId)}?entity=wld`}
                            className="min-w-0"
                          >
                            <div
                              className="text-[19px] sm:text-[23px] font-bold eco-num tracking-[-0.025em] leading-none truncate"
                              style={{ color: m.value !== null ? 'var(--eco-ink)' : 'var(--eco-muted)' }}
                            >
                              {formatEcoValue(m.value, m.unit, true, m.label)}
                            </div>
                          </Link>

                          {hasSpark && (
                            <div className="shrink-0">
                              <EcoSparkline
                                points={m.history}
                                width={48}
                                height={22}
                                color={sparkColor}
                              />
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          {delta ? (
                            <span
                              className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold eco-num whitespace-nowrap"
                              style={{
                                backgroundColor: delta.positive
                                  ? 'var(--eco-emerald-soft)'
                                  : 'var(--eco-rose-soft)',
                                color: delta.positive
                                  ? 'var(--eco-emerald)'
                                  : 'var(--eco-rose)',
                              }}
                            >
                              {delta.text}
                            </span>
                          ) : (
                            <span />
                          )}
                          <span
                            className={
                              stale
                                ? 'rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold eco-num shrink-0'
                                : 'text-[11px] font-medium eco-num shrink-0'
                            }
                            style={
                              stale
                                ? { backgroundColor: 'var(--eco-amber-soft)', color: 'var(--eco-amber)' }
                                : { color: 'var(--eco-muted)' }
                            }
                          >
                            {m.period ?? '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {extraMetrics.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllMetrics((v) => !v)}
                    className="lg:hidden inline-flex items-center gap-1.5 text-xs font-semibold min-h-[36px] px-1 cursor-pointer"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>
                      {showAllMetrics
                        ? 'Show fewer metrics'
                        : `More metrics (${extraMetrics.length})`}
                    </span>
                    {showAllMetrics ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </section>
            )}

            {/* 3. Interactive World Atlas + Quick Compare */}
            <section className="grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-4 items-stretch">
              <EconomiaWorldMap
                payload={mapPayload}
                loading={mapLoading}
                selectedIndicatorId={selectedMapInd}
                onIndicatorChange={handleMapIndicatorChange}
                selectedPeriod={selectedMapPeriod}
                onPeriodChange={handleMapPeriodChange}
                indicatorOptions={overview.mapIndicators.map((m) => ({
                  indicatorId: m.indicatorId,
                  label: m.label,
                }))}
              />

              {/* Quick Compare Horizontal Bar Card */}
              <div className="eco-card p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                    <div className="min-w-0">
                      <div
                        className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                        style={{ color: 'var(--eco-cobalt)' }}
                      >
                        Quick Compare
                      </div>
                      <h3
                        className="mt-0.5 text-base font-semibold tracking-[-0.015em] truncate"
                        style={{ color: 'var(--eco-ink)' }}
                      >
                        {quickCompareRows.isLowBetter ? 'Lowest 5' : 'Top 5'} ·{' '}
                        {mapPayload?.indicator?.title
                          ? mapPayload.indicator.title.split('(')[0].trim()
                          : 'GDP'}
                      </h3>
                    </div>
                    <Link
                      to={`/economia/compare?entities=${encodeURIComponent(compareEntitiesParam)}&indicator=${encodeURIComponent(selectedMapInd)}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap shrink-0 mt-0.5"
                      style={{ color: 'var(--eco-cobalt)' }}
                    >
                      <span>Full compare</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {quickCompareRows.rows.length > 0 ? (
                    <div className="mt-4 space-y-3">
                      {quickCompareRows.rows.map((row, idx) => {
                        const pct =
                          quickCompareRows.maxAbs > 0
                            ? Math.max(5, Math.min(100, (Math.abs(row.value as number) / quickCompareRows.maxAbs) * 100))
                            : 0;
                        const stale = isYearStale(row.period, globalRefYear);
                        return (
                          <Link
                            key={row.entityId}
                            to={`/economia/countries/${row.slug}`}
                            className="block group rounded-xl p-1.5 -mx-1.5 transition-colors hover:bg-[#f8fafc]"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-4 text-[11px] font-semibold eco-num shrink-0"
                                  style={{ color: 'var(--eco-muted)' }}
                                >
                                  {idx + 1}
                                </span>
                                {row.flagEmoji && <span className="shrink-0">{row.flagEmoji}</span>}
                                <span
                                  className="font-semibold truncate group-hover:text-[#2563eb]"
                                  style={{ color: 'var(--eco-ink)' }}
                                >
                                  {row.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 eco-num">
                                <span className="font-bold" style={{ color: 'var(--eco-ink)' }}>
                                  {formatEcoValue(
                                    row.value,
                                    mapPayload?.indicator?.unit,
                                    true,
                                    mapPayload?.indicator?.title
                                  )}
                                </span>
                                {row.period && (
                                  <span
                                    className={
                                      stale
                                        ? 'rounded px-1 py-0.5 text-[10px] font-semibold'
                                        : 'text-[10.5px]'
                                    }
                                    style={
                                      stale
                                        ? { backgroundColor: 'var(--eco-amber-soft)', color: 'var(--eco-amber)' }
                                        : { color: 'var(--eco-muted)' }
                                    }
                                  >
                                    {row.period}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div
                              className="h-2 w-full rounded-full overflow-hidden"
                              style={{ backgroundColor: '#f1f5f9' }}
                            >
                              <div
                                className="h-full rounded-full transition-[width] duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: idx === 0 ? '#2563eb' : idx === 1 ? '#3b82f6' : '#60a5fa',
                                }}
                              />
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-6 text-xs" style={{ color: 'var(--eco-muted)' }}>
                      No reported observations available for this metric and reference period.
                    </p>
                  )}
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between text-[11px]"
                  style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-muted)' }}
                >
                  <span>Synced to World Atlas metric</span>
                  <span className="eco-num">Ref {mapPayload?.referencePeriod ?? 'latest'}</span>
                </div>
              </div>
            </section>

            {/* 4. Tabbed Global Rankings (Single Unified Card) */}
            {leaderGroups.length > 0 && activeGroup && (
              <section className="eco-card p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2
                      className="text-base sm:text-lg font-semibold tracking-[-0.015em]"
                      style={{ color: 'var(--eco-ink)' }}
                    >
                      Global Rankings
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--eco-muted)' }}>
                      {activeGroup.title} · {activeGroup.providerName}
                    </p>
                  </div>
                  <Link
                    to={`/economia/rankings?indicator=${encodeURIComponent(activeGroup.indicatorId)}&direction=${activeGroup.direction}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap shrink-0"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>See all rankings</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {/* Segmented Tabs + Filter Toggles */}
                <div className="mt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                  <div
                    role="tablist"
                    aria-label="Ranking categories"
                    className="inline-flex items-center gap-1 p-1 rounded-xl overflow-x-auto eco-no-scrollbar max-w-full"
                    style={{ backgroundColor: '#f1f5f9' }}
                  >
                    {leaderGroups.map((grp, idx) => {
                      const active = idx === safeRankIdx;
                      return (
                        <button
                          key={grp.indicatorId + grp.direction}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveRankIdx(idx)}
                          className={`px-3.5 min-h-[34px] rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                            active
                              ? 'bg-white text-[#0f172a] shadow-xs'
                              : 'text-[#64748b] hover:text-[#0f172a]'
                          }`}
                        >
                          {getRankingTabLabel(grp)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      aria-pressed={latestYearOnly}
                      onClick={() => setLatestYearOnly((v) => !v)}
                      className={`inline-flex items-center rounded-full px-3 min-h-[32px] text-[11.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        latestYearOnly
                          ? 'bg-[#eff6ff] text-[#2563eb] border-[#93c5fd]'
                          : 'bg-white text-[#64748b] border-[#e2e8f0] hover:text-[#0f172a]'
                      }`}
                    >
                      Latest Year Only
                    </button>
                    <button
                      type="button"
                      aria-pressed={sovereignOnly}
                      onClick={() => setSovereignOnly((v) => !v)}
                      className={`inline-flex items-center rounded-full px-3 min-h-[32px] text-[11.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        sovereignOnly
                          ? 'bg-[#eff6ff] text-[#2563eb] border-[#93c5fd]'
                          : 'bg-white text-[#64748b] border-[#e2e8f0] hover:text-[#0f172a]'
                      }`}
                    >
                      Sovereign Only
                    </button>
                  </div>
                </div>

                {/* Leaderboard Rows with Subtle Proportional Progress Bar */}
                {filteredRankRows.length > 0 ? (
                  <div className="mt-2 divide-y" style={{ borderColor: '#f1f5f9' }}>
                    {filteredRankRows.map((entry) => (
                      <Link
                        key={entry.entityId}
                        to={`/economia/countries/${entry.entitySlug}`}
                        className="relative flex items-center justify-between gap-3 py-2.5 px-2 min-h-[44px] rounded-xl overflow-hidden hover:bg-[#f8fafc] transition-colors"
                      >
                        <div
                          aria-hidden="true"
                          className="absolute inset-y-1 left-0 rounded-lg pointer-events-none"
                          style={{
                            width: `${entry.barPct}%`,
                            backgroundColor: 'rgba(37, 99, 235, 0.045)',
                          }}
                        />

                        <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-5 text-xs font-semibold eco-num shrink-0"
                            style={{ color: 'var(--eco-muted)' }}
                          >
                            {entry.displayRank}
                          </span>
                          {entry.flagEmoji && <span className="text-base shrink-0">{entry.flagEmoji}</span>}
                          <span className="text-sm font-medium truncate" style={{ color: 'var(--eco-ink)' }}>
                            {entry.entityName}
                          </span>
                        </div>

                        <div className="relative z-10 flex items-center gap-2 shrink-0 eco-num">
                          <span className="text-sm font-bold" style={{ color: 'var(--eco-ink)' }}>
                            {formatEcoValue(entry.value, entry.unit, true, activeGroup.title)}
                          </span>
                          <span
                            className={
                              entry.stale
                                ? 'rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold'
                                : 'text-[11px] font-medium'
                            }
                            style={
                              entry.stale
                                ? { backgroundColor: 'var(--eco-amber-soft)', color: 'var(--eco-amber)' }
                                : { color: 'var(--eco-muted)' }
                            }
                            title={
                              entry.stale
                                ? `Older reference year (${entry.period})`
                                : undefined
                            }
                          >
                            {entry.period}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs" style={{ color: 'var(--eco-muted)' }}>
                    No economies match the active filters for {activeGroup.referencePeriod ?? 'this period'}. Try disabling &ldquo;Latest Year Only&rdquo;.
                  </div>
                )}
              </section>
            )}

            {/* 5. Compact 2x2 Tool Navigation Grid */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {[
                {
                  title: 'Countries',
                  desc: 'Sovereign profiles, historical charts, and data coverage.',
                  to: '/economia/countries',
                  icon: Globe2,
                  bg: '#eff6ff',
                  color: '#2563eb',
                },
                {
                  title: 'Indicators',
                  desc: 'Search macroeconomic concepts, codes, and definitions.',
                  to: '/economia/indicators',
                  icon: BookOpen,
                  bg: '#ecfdf5',
                  color: '#059669',
                },
                {
                  title: 'Compare',
                  desc: 'Plot multiple economies side by side across periods.',
                  to: `/economia/compare?entities=${encodeURIComponent(compareEntitiesParam)}&indicator=${encodeURIComponent(selectedMapInd)}`,
                  icon: ArrowLeftRight,
                  bg: '#fffbeb',
                  color: '#d97706',
                },
                {
                  title: 'Rankings & Sources',
                  desc: 'Full league tables, licensing, and methodology.',
                  to: '/economia/sources',
                  icon: BarChart3,
                  bg: '#f1f5f9',
                  color: '#0f172a',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.title}
                    to={card.to}
                    className="eco-card eco-card-hover p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-h-[96px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl shrink-0"
                        style={{ backgroundColor: card.bg, color: card.color }}
                      >
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0" style={{ color: 'var(--eco-muted)' }} />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
                        {card.title}
                      </h3>
                      <p className="hidden md:block mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
                        {card.desc}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </section>

            {/* Concise attribution line */}
            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
              {overview.coverageNote}
            </p>
          </>
        )}
      </div>
    </EconomiaShell>
  );
}

function rowAbs(val: number): number {
  return Number.isFinite(val) ? Math.abs(val) : 0;
}
