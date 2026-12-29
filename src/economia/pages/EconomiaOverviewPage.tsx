import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Globe2,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import type {
  EconomiaLeaderGroup,
  EconomiaOverviewPayload,
  EconomiaWorldMapDatum,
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
import { EconomiaWorldMap, getShortMetricLabel } from '../components/EconomiaWorldMap';
import {
  EconomiaShareCardModal,
  type ShareCardStat,
} from '../components/EconomiaShareCardModal';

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

const BATTLE_CORE_METRICS = [
  'world_bank:NY.GDP.MKTP.CD',
  'world_bank:NY.GDP.MKTP.KD.ZG',
  'world_bank:FP.CPI.TOTL.ZG',
  'world_bank:SL.UEM.TOTL.ZS',
  'world_bank:NE.EXP.GNFS.ZS',
  'world_bank:SP.POP.TOTL',
];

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

function isLowBetterMetric(indicatorId: string): boolean {
  const id = indicatorId.toUpperCase();
  return id.includes('SL.UEM') || id.includes('FP.CPI');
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

function computeRankInPayload(
  payload: EconomiaWorldMapPayload | undefined,
  entityId: string,
  indicatorId: string
): { rank: number | null; total: number } {
  if (!payload?.data?.length) return { rank: null, total: 0 };
  const valid = payload.data.filter(
    (d) => d.value !== null && d.value !== undefined && Number.isFinite(d.value)
  );
  const asc = isLowBetterMetric(indicatorId);
  valid.sort((a, b) =>
    asc ? (a.value as number) - (b.value as number) : (b.value as number) - (a.value as number)
  );
  const idx = valid.findIndex((d) => d.entityId === entityId);
  return { rank: idx >= 0 ? idx + 1 : null, total: valid.length };
}

function OverviewSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-hidden="true">
      <div className="eco-card p-5 h-[360px] sm:h-[440px] flex items-center justify-center">
        <div className="h-6 w-36 rounded-full bg-[#e2e8f0]" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="eco-card p-3.5 sm:p-4 h-[108px]">
            <div className="h-3 w-20 rounded bg-[#e2e8f0]" />
            <div className="mt-4 h-7 w-24 rounded bg-[#e2e8f0]" />
            <div className="mt-2 h-3 w-14 rounded bg-[#f1f5f9]" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EconomiaOverviewPage() {
  const navigate = useNavigate();
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const mapCacheRef = useRef<Map<string, EconomiaWorldMapPayload>>(new Map());

  const [overview, setOverview] = useState<EconomiaOverviewPayload | null>(null);
  const [mapPayload, setMapPayload] = useState<EconomiaWorldMapPayload | null>(null);
  const [metricCacheSnapshot, setMetricCacheSnapshot] = useState<
    Record<string, EconomiaWorldMapPayload>
  >({});

  const [selectedMapInd, setSelectedMapInd] = useState('world_bank:NY.GDP.MKTP.CD');
  const [selectedMapPeriod, setSelectedMapPeriod] = useState('latest');
  const [loading, setLoading] = useState(true);
  const [mapLoading, setMapLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [showAllMetrics, setShowAllMetrics] = useState(false);

  const [battleMode, setBattleMode] = useState(false);
  const [battlePair, setBattlePair] = useState<[EconomiaWorldMapDatum | null, EconomiaWorldMapDatum | null]>([
    null,
    null,
  ]);
  const [battleLoading, setBattleLoading] = useState(false);

  const [shareTarget, setShareTarget] = useState<{
    datum: EconomiaWorldMapDatum;
    rank: number | null;
    totalRanked: number;
  } | null>(null);

  const [activeRankIdx, setActiveRankIdx] = useState(0);
  const [latestYearOnly, setLatestYearOnly] = useState(false);
  const [sovereignOnly, setSovereignOnly] = useState(true);

  const cachePayload = useCallback((indId: string, period: string, mp: EconomiaWorldMapPayload) => {
    const key = `${indId}::${period}`;
    mapCacheRef.current.set(key, mp);
    if (period === 'latest') {
      setMetricCacheSnapshot((prev) => ({ ...prev, [key]: mp }));
    }
  }, []);

  const ensureLatestMetricsCached = useCallback(
    async (indicatorIds: string[]) => {
      const missing = indicatorIds.filter((id) => !mapCacheRef.current.has(`${id}::latest`));
      if (!missing.length) return;
      const results = await Promise.allSettled(
        missing.map(async (id) => {
          const mp = await getEconomiaWorldMap(id, 'latest');
          return { id, mp };
        })
      );
      const additions: Record<string, EconomiaWorldMapPayload> = {};
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value.mp) {
          const key = `${r.value.id}::latest`;
          mapCacheRef.current.set(key, r.value.mp);
          additions[key] = r.value.mp;
        }
      }
      if (Object.keys(additions).length > 0) {
        setMetricCacheSnapshot((prev) => ({ ...prev, ...additions }));
      }
    },
    []
  );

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
      cachePayload(selectedMapInd, selectedMapPeriod, mp);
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

  // Load multi-metric comparison payloads lazily when Battle Pair or Share Card opens
  useEffect(() => {
    const wantsBattle = Boolean(battlePair[0] && battlePair[1]);
    const wantsShare = Boolean(shareTarget);
    if (!wantsBattle && !wantsShare) return;

    const targetIds = Array.from(
      new Set([
        ...BATTLE_CORE_METRICS.filter((id) =>
          (overview?.mapIndicators ?? []).some((m) => m.indicatorId === id) ||
          id === 'world_bank:SP.POP.TOTL'
        ),
        selectedMapInd,
      ])
    ).slice(0, 6);

    let cancelled = false;
    if (wantsBattle) setBattleLoading(true);
    void ensureLatestMetricsCached(targetIds).finally(() => {
      if (!cancelled && wantsBattle) setBattleLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [battlePair, shareTarget, overview?.mapIndicators, selectedMapInd, ensureLatestMetricsCached]);

  const fetchFrameWithCache = useCallback(
    async (indId: string, period: string): Promise<EconomiaWorldMapPayload | null> => {
      const key = `${indId}::${period}`;
      const cached = mapCacheRef.current.get(key);
      setSelectedMapPeriod(period);
      if (cached) {
        setMapPayload(cached);
        return cached;
      }
      try {
        const mp = await getEconomiaWorldMap(indId, period);
        cachePayload(indId, period, mp);
        setMapPayload(mp);
        return mp;
      } catch {
        return null;
      }
    },
    [cachePayload]
  );

  const refreshWorldMap = async (indId: string, period: string) => {
    const key = `${indId}::${period}`;
    const cached = mapCacheRef.current.get(key);
    if (cached) {
      setMapPayload(cached);
      return;
    }
    setMapLoading(true);
    try {
      const mp = await getEconomiaWorldMap(indId, period);
      cachePayload(indId, period, mp);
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

  // Country quick pills merged with real backend flags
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

  // Search suggestions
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

  // Global reference year for stale-year amber indicators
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

  // Split Global Snapshot into core 4 + expandable secondary metrics
  const { coreMetrics, extraMetrics } = useMemo(() => {
    const all = overview?.globalSnapshot ?? [];
    const core = all.filter((m) => CORE_SNAPSHOT_IDS.has(m.indicatorId));
    const extra = all.filter((m) => !CORE_SNAPSHOT_IDS.has(m.indicatorId));
    if (core.length === 0) {
      return { coreMetrics: all.slice(0, 4), extraMetrics: all.slice(4) };
    }
    return { coreMetrics: core, extraMetrics: extra };
  }, [overview?.globalSnapshot]);

  // Quick Compare Top 5 synced to active Atlas metric
  const quickCompareRows = useMemo(() => {
    const data = (mapPayload?.data ?? []).filter(
      (d) => d.value !== null && d.value !== undefined && Number.isFinite(d.value)
    );
    const isLowBetter = isLowBetterMetric(selectedMapInd);
    const sorted = [...data].sort((a, b) =>
      isLowBetter
        ? (a.value as number) - (b.value as number)
        : (b.value as number) - (a.value as number)
    );
    const top = sorted.slice(0, 5);
    const maxAbs = top.reduce((acc, row) => Math.max(acc, Math.abs(row.value as number)), 0);
    return { rows: top, maxAbs, isLowBetter };
  }, [mapPayload?.data, selectedMapInd]);

  // Head-to-Head Battle rows from real cached world-map payloads
  const battleRows = useMemo(() => {
    const [a, b] = battlePair;
    if (!a || !b) return [];
    const ids = [
      'world_bank:NY.GDP.MKTP.CD',
      'world_bank:NY.GDP.MKTP.KD.ZG',
      'world_bank:FP.CPI.TOTL.ZG',
      'world_bank:SL.UEM.TOTL.ZS',
      'world_bank:SP.POP.TOTL',
    ];
    return ids
      .map((id) => {
        const mp = metricCacheSnapshot[`${id}::latest`];
        if (!mp) return null;
        const da = mp.data.find((d) => d.entityId === a.entityId);
        const db = mp.data.find((d) => d.entityId === b.entityId);
        const va = da?.value ?? null;
        const vb = db?.value ?? null;
        if (va === null && vb === null) return null;
        const maxAbs = Math.max(Math.abs(va ?? 0), Math.abs(vb ?? 0), 0.0001);
        const lowBetter = isLowBetterMetric(id);
        let winner: 'a' | 'b' | 'tie' = 'tie';
        if (va !== null && vb !== null && va !== vb) {
          winner = lowBetter ? (va < vb ? 'a' : 'b') : va > vb ? 'a' : 'b';
        }
        return {
          indicatorId: id,
          label: getShortMetricLabel(id, mp.indicator?.title ?? id),
          title: mp.indicator?.title ?? id,
          unit: mp.indicator?.unit,
          va,
          vb,
          pa: da?.period ?? null,
          pb: db?.period ?? null,
          pctA: va !== null ? Math.max(5, Math.min(100, (Math.abs(va) / maxAbs) * 100)) : 0,
          pctB: vb !== null ? Math.max(5, Math.min(100, (Math.abs(vb) / maxAbs) * 100)) : 0,
          winner,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [battlePair, metricCacheSnapshot]);

  // Share Card stats (real cached metrics only)
  const shareStats = useMemo<ShareCardStat[]>(() => {
    if (!shareTarget) return [];
    const ids = Array.from(
      new Set([
        selectedMapInd,
        'world_bank:NY.GDP.MKTP.CD',
        'world_bank:NY.GDP.MKTP.KD.ZG',
        'world_bank:FP.CPI.TOTL.ZG',
        'world_bank:SL.UEM.TOTL.ZS',
      ])
    );
    const out: ShareCardStat[] = [];
    for (const id of ids) {
      if (out.length >= 4) break;
      const mp =
        id === selectedMapInd && mapPayload
          ? mapPayload
          : metricCacheSnapshot[`${id}::latest`];
      if (!mp) continue;
      const datum = mp.data.find((d) => d.entityId === shareTarget.datum.entityId);
      const { rank, total } = computeRankInPayload(mp, shareTarget.datum.entityId, id);
      out.push({
        label: getShortMetricLabel(id, mp.indicator?.title ?? id),
        value: datum?.value ?? null,
        unit: mp.indicator?.unit,
        period: datum?.period ?? null,
        rank,
        totalRanked: total,
      });
    }
    return out;
  }, [shareTarget, selectedMapInd, mapPayload, metricCacheSnapshot]);

  // Tabbed Global Rankings filtering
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
        return (
          entry.period === activeGroup.referencePeriod ||
          Number(entry.period?.slice(0, 4)) >= refYear
        );
      }
      return true;
    });
    const top = rows.slice(0, 8);
    const maxAbs = top.reduce((acc, row) => Math.max(acc, Math.abs(row.value)), 0);
    return top.map((entry, idx) => ({
      ...entry,
      displayRank: idx + 1,
      barPct:
        maxAbs > 0
          ? Math.max(4, Math.min(100, (Math.abs(entry.value) / maxAbs) * 100))
          : 0,
      stale: isYearStale(entry.period, refYear),
    }));
  }, [activeGroup, sovereignOnly, latestYearOnly, globalRefYear]);

  const compareEntitiesParam =
    battlePair[0] && battlePair[1]
      ? `${battlePair[0].slug},${battlePair[1].slug}`
      : quickCompareRows.rows.length >= 2
        ? quickCompareRows.rows.slice(0, 4).map((r) => r.slug).join(',')
        : 'united-states,china,india,germany';

  const battleActive = Boolean(battlePair[0] && battlePair[1]);

  return (
    <EconomiaShell>
      <div className="space-y-6 sm:space-y-7">
        {/* 1. Unified Search + Horizontal Flag Pills (zero backend/DB counters) */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h1
                className="text-2xl sm:text-[32px] font-bold tracking-[-0.03em] leading-[1.12]"
                style={{ color: 'var(--eco-ink)' }}
              >
                Explore the global economy.
              </h1>
              <p className="text-[13px] sm:text-sm mt-1" style={{ color: 'var(--eco-muted)' }}>
                Tap countries, scrub decades, compare economies head-to-head.
              </p>
            </div>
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
                  className="absolute right-2 inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#f1f5f9] cursor-pointer"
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
                  className="absolute left-0 right-0 top-12 z-30 rounded-2xl border bg-white p-2 shadow-xl"
                  style={{ borderColor: 'var(--eco-border)' }}
                >
                  {searchSuggestions.countryMatches.length > 0 && (
                    <div className="mb-1.5">
                      <div
                        className="px-2.5 py-1 text-[10.5px] font-semibold tracking-[0.04em]"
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
                            className="flex items-center gap-2 rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium hover:bg-[#f1f5f9]"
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
                        className="px-2.5 py-1 text-[10.5px] font-semibold tracking-[0.04em]"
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
                            className="flex items-center justify-between rounded-xl px-2.5 min-h-[40px] text-[13px] font-medium hover:bg-[#f1f5f9]"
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

          {/* Single-row horizontal scrollable country flag pills */}
          <div className="flex items-center gap-2 overflow-x-auto eco-no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 py-0.5">
            {countryPills.map((c) => (
              <Link
                key={c.slug}
                to={`/economia/countries/${c.slug}`}
                className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3.5 min-h-[40px] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors hover:border-[#2563eb] hover:text-[#2563eb]"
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
            {/* 2. Interactive Global Map — Elevated Full-Width Hero Centerpiece */}
            <section className="space-y-4">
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
                battleMode={battleMode}
                onBattleModeChange={setBattleMode}
                battlePair={battlePair}
                onBattlePairChange={setBattlePair}
                onRequestFrame={fetchFrameWithCache}
                onShareCountry={(datum, rank, totalRanked) =>
                  setShareTarget({ datum, rank, totalRanked })
                }
                metricPayloadsCache={metricCacheSnapshot}
              />

              {/* Directly Underneath Map: Head-to-Head Battle Card OR Quick Compare Top 5 */}
              {battleActive && battlePair[0] && battlePair[1] ? (
                <div
                  className="eco-card p-4 sm:p-5 space-y-4"
                  style={{ borderColor: '#bfdbfe' }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold tracking-[0.04em]" style={{ color: 'var(--eco-cobalt)' }}>
                        Head-to-Head Battle
                      </div>
                      <h3 className="mt-0.5 text-base sm:text-lg font-bold flex flex-wrap items-center gap-2" style={{ color: 'var(--eco-ink)' }}>
                        <span className="inline-flex items-center gap-1.5 text-[#2563eb]">
                          <span>{battlePair[0].flagEmoji}</span>
                          <span>{battlePair[0].name}</span>
                        </span>
                        <span className="text-xs font-medium" style={{ color: 'var(--eco-muted)' }}>
                          vs
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#d97706]">
                          <span>{battlePair[1].flagEmoji}</span>
                          <span>{battlePair[1].name}</span>
                        </span>
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setBattlePair([battlePair[1], battlePair[0]])}
                        className="rounded-lg border px-3 min-h-[36px] text-xs font-semibold hover:bg-[#f8fafc] cursor-pointer"
                        style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
                      >
                        Swap
                      </button>
                      <Link
                        to={`/economia/compare?entities=${encodeURIComponent(compareEntitiesParam)}&indicator=${encodeURIComponent(selectedMapInd)}`}
                        className="inline-flex items-center gap-1 rounded-lg px-3 min-h-[36px] text-xs font-semibold text-white bg-[#2563eb] hover:bg-[#1d4ed8] whitespace-nowrap"
                      >
                        <span>Full Compare</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>

                  {battleLoading && battleRows.length === 0 ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--eco-muted)' }}>
                      <Loader2 className="h-4 w-4 animate-spin text-[#2563eb]" />
                      <span>Loading head-to-head metrics...</span>
                    </div>
                  ) : battleRows.length > 0 ? (
                    <div className="space-y-4">
                      {battleRows.map((row) => (
                        <div key={row.indicatorId} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold" style={{ color: 'var(--eco-ink)' }}>
                              {row.label}
                            </span>
                            {(row.pa || row.pb) && (
                              <span className="text-[11px] eco-num" style={{ color: 'var(--eco-muted)' }}>
                                {row.pa ?? '—'} / {row.pb ?? '—'}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {/* Country A bar */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-xs eco-num">
                                <span className="truncate text-[#475569]">
                                  {battlePair[0]!.name}
                                </span>
                                <span className={row.winner === 'a' ? 'font-bold text-[#2563eb]' : 'font-semibold text-[#0f172a]'}>
                                  {formatEcoValue(row.va, row.unit, true, row.title)}
                                </span>
                              </div>
                              <div className="h-2.5 w-full rounded-full bg-[#f1f5f9] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-[width] duration-300"
                                  style={{ width: `${row.pctA}%`, backgroundColor: '#2563eb' }}
                                />
                              </div>
                            </div>

                            {/* Country B bar */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-xs eco-num">
                                <span className="truncate text-[#475569]">
                                  {battlePair[1]!.name}
                                </span>
                                <span className={row.winner === 'b' ? 'font-bold text-[#d97706]' : 'font-semibold text-[#0f172a]'}>
                                  {formatEcoValue(row.vb, row.unit, true, row.title)}
                                </span>
                              </div>
                              <div className="h-2.5 w-full rounded-full bg-[#f1f5f9] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-[width] duration-300"
                                  style={{ width: `${row.pctB}%`, backgroundColor: '#f59e0b' }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs py-2" style={{ color: 'var(--eco-muted)' }}>
                      No shared metrics available yet for this pair. Open Full Compare for full indicator coverage.
                    </p>
                  )}
                </div>
              ) : (
                <div className="eco-card p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--eco-border)' }}>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold tracking-[0.04em]" style={{ color: 'var(--eco-cobalt)' }}>
                        Quick Compare
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold tracking-[-0.015em] truncate" style={{ color: 'var(--eco-ink)' }}>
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
                    <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                      {quickCompareRows.rows.map((row, idx) => {
                        const pct =
                          quickCompareRows.maxAbs > 0
                            ? Math.max(6, Math.min(100, (Math.abs(row.value as number) / quickCompareRows.maxAbs) * 100))
                            : 0;
                        const stale = isYearStale(row.period, globalRefYear);
                        return (
                          <Link
                            key={row.entityId}
                            to={`/economia/countries/${row.slug}`}
                            className="group rounded-xl border border-[#f1f5f9] bg-[#f8fafc] p-3 hover:border-[#93c5fd] hover:bg-white transition-colors flex flex-col justify-between gap-2"
                          >
                            <div className="flex items-center justify-between gap-1.5 text-xs">
                              <span className="flex items-center gap-1.5 min-w-0 font-semibold group-hover:text-[#2563eb]" style={{ color: 'var(--eco-ink)' }}>
                                <span className="text-[11px] eco-num" style={{ color: 'var(--eco-muted)' }}>
                                  #{idx + 1}
                                </span>
                                {row.flagEmoji && <span className="shrink-0">{row.flagEmoji}</span>}
                                <span className="truncate">{row.name}</span>
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between gap-2 eco-num">
                              <span className="text-base font-bold" style={{ color: 'var(--eco-ink)' }}>
                                {formatEcoValue(
                                  row.value,
                                  mapPayload?.indicator?.unit,
                                  true,
                                  mapPayload?.indicator?.title
                                )}
                              </span>
                              {row.period && (
                                <span
                                  className={stale ? 'rounded px-1.5 py-0.5 text-[10px] font-semibold' : 'text-[10.5px]'}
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
                            <div className="h-1.5 w-full rounded-full bg-[#e2e8f0] overflow-hidden">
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
                    <p className="mt-4 text-xs" style={{ color: 'var(--eco-muted)' }}>
                      No reported observations available for this metric and reference period.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* 3. Global Snapshot (2x2 KPI Bento Grid on mobile, 4-col on desktop) */}
            {overview.globalSnapshot.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2
                    className="text-base sm:text-lg font-semibold tracking-[-0.015em]"
                    style={{ color: 'var(--eco-ink)' }}
                  >
                    Global Snapshot
                  </h2>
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
                    const sparkColor = delta && !delta.positive ? '#dc2626' : '#2563eb';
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
                    className="lg:hidden inline-flex items-center gap-1.5 text-xs font-semibold min-h-[40px] px-1 cursor-pointer"
                    style={{ color: 'var(--eco-cobalt)' }}
                  >
                    <span>
                      {showAllMetrics
                        ? 'Show fewer metrics'
                        : `Show more (${extraMetrics.length})`}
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

            {/* 4. Unified Tabbed Global Rankings Card */}
            {leaderGroups.length > 0 && activeGroup && (
              <section className="eco-card p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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

                <div
                  className="mt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b"
                  style={{ borderColor: 'var(--eco-border)' }}
                >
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
                          className={`px-3.5 min-h-[36px] rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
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
                      className={`inline-flex items-center rounded-full px-3 min-h-[36px] text-[11.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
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
                      className={`inline-flex items-center rounded-full px-3 min-h-[36px] text-[11.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        sovereignOnly
                          ? 'bg-[#eff6ff] text-[#2563eb] border-[#93c5fd]'
                          : 'bg-white text-[#64748b] border-[#e2e8f0] hover:text-[#0f172a]'
                      }`}
                    >
                      Sovereign Only
                    </button>
                  </div>
                </div>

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
                            backgroundColor: 'rgba(37, 99, 235, 0.05)',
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
                          >
                            {entry.period}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs" style={{ color: 'var(--eco-muted)' }}>
                    No economies match the active filters for {activeGroup.referencePeriod ?? 'this period'}. Try turning off &ldquo;Latest Year Only&rdquo;.
                  </div>
                )}
              </section>
            )}

            {/* 5. Compact 2x2 Tool Navigation Grid (4-col desktop) */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {[
                {
                  title: 'Countries',
                  desc: 'Profiles, charts, and historical coverage.',
                  to: '/economia/countries',
                  icon: Globe2,
                  bg: '#eff6ff',
                  color: '#2563eb',
                },
                {
                  title: 'Indicators',
                  desc: 'Explore concepts, codes, and definitions.',
                  to: '/economia/indicators',
                  icon: BookOpen,
                  bg: '#ecfdf5',
                  color: '#059669',
                },
                {
                  title: 'Compare',
                  desc: 'Side-by-side series across periods.',
                  to: `/economia/compare?entities=${encodeURIComponent(compareEntitiesParam)}&indicator=${encodeURIComponent(selectedMapInd)}`,
                  icon: ArrowLeftRight,
                  bg: '#fffbeb',
                  color: '#d97706',
                },
                {
                  title: 'Sources',
                  desc: 'Attribution, licenses, and methodology.',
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

            {/* Concise Attribution */}
            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--eco-muted)' }}>
              {overview.coverageNote}
            </p>
          </>
        )}
      </div>

      {/* Client-side Shareable Country Snapshot Modal */}
      {shareTarget && (
        <EconomiaShareCardModal
          open={Boolean(shareTarget)}
          onClose={() => setShareTarget(null)}
          countryName={shareTarget.datum.name}
          countrySlug={shareTarget.datum.slug}
          flagEmoji={shareTarget.datum.flagEmoji}
          region={shareTarget.datum.region}
          primaryRank={shareTarget.rank}
          primaryTotal={shareTarget.totalRanked}
          primaryMetricLabel={getShortMetricLabel(
            selectedMapInd,
            mapPayload?.indicator?.title ?? 'GDP'
          )}
          stats={shareStats}
        />
      )}
    </EconomiaShell>
  );
}
