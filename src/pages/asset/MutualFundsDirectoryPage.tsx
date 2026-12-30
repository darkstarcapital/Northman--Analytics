import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  CheckSquare,
  GitCompare,
  Landmark,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  TrendingUp,
  X,
} from 'lucide-react';
import type { MutualFundSummary, MutualFundTopPerformer } from '../../types/multiAsset';
import { ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import { useMutualFundWatchlist } from '../../hooks/useMutualFundWatchlist';
import {
  formatSchemeName,
  formatShortNavDate,
  isEtfScheme,
  isStaleNavDate,
} from '../../utils/mutualFundHelpers';
import { cn } from '../../utils/cn';

interface DirectoryResponse {
  totalSchemes: number;
  totalAmcs: number;
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: MutualFundSummary[];
  facets: {
    broadCategories: string[];
    sebiCategories: string[];
    amcs: string[];
  };
  latestNavDate: string | null;
}

type MutualFundSortKey = 'return_3y' | 'return_1y' | 'name_asc';
type EtfFilterMode = 'all' | 'exclude' | 'only';

interface DiscoveryChip {
  id: string;
  label: string;
  broadCategory: string;
  quickFilter: string;
}

const DISCOVERY_CHIPS: DiscoveryChip[] = [
  { id: 'all', label: 'All Funds', broadCategory: 'All', quickFilter: '' },
  { id: 'equity', label: 'Top Equity', broadCategory: 'Equity', quickFilter: '' },
  { id: 'debt', label: 'Debt', broadCategory: 'Debt', quickFilter: '' },
  { id: 'elss', label: 'Tax Savers (ELSS)', broadCategory: 'All', quickFilter: 'elss' },
  { id: 'balanced', label: 'Balanced Hybrid', broadCategory: 'Hybrid', quickFilter: 'balanced_hybrid' },
  { id: 'index', label: 'Index & FoF', broadCategory: 'Index / FoF', quickFilter: '' },
];

type ReturnPair = { return1YPct: number | null; return3YPct: number | null };

function MiniSparkline({ values, positive = true }: { values: number[]; positive?: boolean }) {
  if (!values || values.length < 2) {
    return <div className="h-7 w-16 shrink-0" aria-hidden="true" />;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 68;
  const h = 28;
  const pad = 2;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const stroke = positive ? 'var(--nm-green, #10b981)' : 'var(--nm-red, #ef4444)';
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

function formatReturnCompact(
  val: number | null | undefined,
  isPending: boolean
): React.ReactNode {
  if (val === undefined) {
    return isPending ? (
      <span className="inline-block h-3 w-10 rounded bg-nm-bg-elevated nm-shimmer align-middle" />
    ) : (
      <span className="text-nm-text-muted">—</span>
    );
  }
  if (val === null || !Number.isFinite(val)) {
    return <span className="text-nm-text-muted">—</span>;
  }
  return (
    <span className={val >= 0 ? 'text-nm-green' : 'text-nm-red'}>
      {val > 0 ? '+' : ''}
      {val.toFixed(1)}%
    </span>
  );
}

export function MutualFundsDirectoryPage() {
  const navigate = useNavigate();
  const directoryRef = useRef<HTMLElement | null>(null);
  const { savedCodes, savedCount, isSaved, toggleSaved } = useMutualFundWatchlist();

  const [query, setQuery] = useState('');
  const [activeChip, setActiveChip] = useState<string>('all');
  const [broadCategory, setBroadCategory] = useState('All');
  const [quickFilter, setQuickFilter] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [sebiCategory, setSebiCategory] = useState('All');
  const [amc, setAmc] = useState('All');
  const [plan, setPlan] = useState('Direct');
  const [option, setOption] = useState('Growth');
  const [etfFilter, setEtfFilter] = useState<EtfFilterMode>('all');
  const [sortBy, setSortBy] = useState<MutualFundSortKey>('return_3y');
  const [page, setPage] = useState(1);

  const [topPerformers, setTopPerformers] = useState<MutualFundTopPerformer[]>([]);
  const [topLoading, setTopLoading] = useState(true);

  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [returnsMap, setReturnsMap] = useState<Record<string, ReturnPair>>({});
  const [pendingReturnCodes, setPendingReturnCodes] = useState<Set<string>>(() => new Set());
  const [returnsLoading, setReturnsLoading] = useState(false);

  const [compareMode, setCompareMode] = useState(false);
  const [compareCodes, setCompareCodes] = useState<string[]>([]);
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  // If user unbookmarks the last saved scheme while viewing Saved, exit Saved filter cleanly
  useEffect(() => {
    if (savedOnly && savedCount === 0) {
      setSavedOnly(false);
      setActiveChip('all');
      setPage(1);
    }
  }, [savedOnly, savedCount]);

  // Fetch real AMFI Top Performers discovery shelf
  useEffect(() => {
    const controller = new AbortController();
    setTopLoading(true);
    fetch('/api/multi-asset/mutual-funds/top-performers', { signal: controller.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ items?: MutualFundTopPerformer[] }>) : null))
      .then((json) => {
        if (json?.items && Array.isArray(json.items)) {
          setTopPerformers(json.items);
          const seeded: Record<string, ReturnPair> = {};
          for (const it of json.items) {
            seeded[it.schemeCode] = {
              return1YPct: it.return1YPct,
              return3YPct: it.return3YPct,
            };
          }
          if (Object.keys(seeded).length > 0) {
            setReturnsMap((prev) => ({ ...prev, ...seeded }));
          }
        }
      })
      .catch(() => {
        // Non-fatal: gracefully hide shelf if unavailable
      })
      .finally(() => {
        if (!controller.signal.aborted) setTopLoading(false);
      });
    return () => controller.abort();
  }, []);

  const savedCodesKey = savedOnly ? savedCodes.join(',') : '';

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      const sp = new URLSearchParams({
        q: query.trim(),
        broadCategory,
        sebiCategory,
        amc,
        plan: savedOnly ? 'All' : plan,
        option: savedOnly ? 'All' : option,
        etfFilter,
        quickFilter,
        sortBy,
        page: String(page),
        pageSize: '25',
      });
      if (savedOnly && savedCodesKey) {
        sp.set('codes', savedCodesKey);
      }
      fetch(`/api/multi-asset/mutual-funds?${sp.toString()}`, { signal: controller.signal })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return (await r.json()) as DirectoryResponse;
        })
        .then((res) => {
          setData(res);
          const seeded: Record<string, ReturnPair> = {};
          for (const item of res.items) {
            if (item.return1YPct !== undefined || item.return3YPct !== undefined) {
              seeded[item.schemeCode] = {
                return1YPct: item.return1YPct ?? null,
                return3YPct: item.return3YPct ?? null,
              };
            }
          }
          if (Object.keys(seeded).length > 0) {
            setReturnsMap((prev) => ({ ...prev, ...seeded }));
          }
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') {
            setError('Failed to fetch AMFI mutual fund registry.');
          }
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, broadCategory, sebiCategory, amc, plan, option, etfFilter, quickFilter, sortBy, page, savedOnly, savedCodesKey]);

  // Lazily enrich current page rows with real AMFI 1Y / 3Y returns
  useEffect(() => {
    const items = data?.items ?? [];
    const missingCodes = items
      .filter((it) => it.return1YPct === undefined && returnsMap[it.schemeCode] === undefined)
      .map((it) => it.schemeCode);
    if (missingCodes.length === 0) return;

    const controller = new AbortController();
    setReturnsLoading(true);
    setPendingReturnCodes(new Set(missingCodes));
    fetch(`/api/multi-asset/mutual-funds/returns?codes=${encodeURIComponent(missingCodes.join(','))}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ returns?: Record<string, ReturnPair> }>) : null))
      .then((json) => {
        const next: Record<string, ReturnPair> = {};
        // Mark every requested code resolved so missing series show '—' instead of lingering skeletons
        for (const code of missingCodes) {
          const hit = json?.returns?.[code];
          next[code] = hit ?? { return1YPct: null, return3YPct: null };
        }
        setReturnsMap((prev) => ({ ...prev, ...next }));
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          const fallback: Record<string, ReturnPair> = {};
          for (const code of missingCodes) {
            fallback[code] = { return1YPct: null, return3YPct: null };
          }
          setReturnsMap((prev) => ({ ...prev, ...fallback }));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setReturnsLoading(false);
          setPendingReturnCodes(new Set());
        }
      });

    return () => controller.abort();
  }, [data?.items]);

  const enrichedItems = useMemo(() => {
    const base = (data?.items ?? []).map((item) => {
      const cached = returnsMap[item.schemeCode];
      return {
        ...item,
        displayName: formatSchemeName(item.schemeName),
        isEtfFlag: item.isEtf ?? isEtfScheme(item.schemeName, item.sebiCategory),
        return1YPct: cached !== undefined ? cached.return1YPct : item.return1YPct,
        return3YPct: cached !== undefined ? cached.return3YPct : item.return3YPct,
      };
    });

    if (sortBy === 'name_asc') {
      base.sort((a, b) => a.displayName.localeCompare(b.displayName));
    } else if (sortBy === 'return_3y') {
      base.sort((a, b) => {
        const av = typeof a.return3YPct === 'number' && Number.isFinite(a.return3YPct) ? a.return3YPct : -9999;
        const bv = typeof b.return3YPct === 'number' && Number.isFinite(b.return3YPct) ? b.return3YPct : -9999;
        if (av !== bv) return bv - av;
        return a.displayName.localeCompare(b.displayName);
      });
    } else if (sortBy === 'return_1y') {
      base.sort((a, b) => {
        const av = typeof a.return1YPct === 'number' && Number.isFinite(a.return1YPct) ? a.return1YPct : -9999;
        const bv = typeof b.return1YPct === 'number' && Number.isFinite(b.return1YPct) ? b.return1YPct : -9999;
        if (av !== bv) return bv - av;
        return a.displayName.localeCompare(b.displayName);
      });
    }
    return base;
  }, [data?.items, returnsMap, sortBy]);

  const toggleCompare = (code: string) => {
    setCompareCodes((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 5) return prev;
      return [...prev, code];
    });
  };

  const scrollToDirectory = () => {
    window.setTimeout(() => {
      directoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const applyChip = (chip: DiscoveryChip) => {
    setSavedOnly(false);
    setActiveChip(chip.id);
    setBroadCategory(chip.broadCategory);
    setQuickFilter(chip.quickFilter);
    setSebiCategory('All');
    setPage(1);
  };

  const applyGoalShortcut = (goal: 'beat_fd' | 'elss' | 'wealth_5y' | 'compare') => {
    if (goal === 'compare') {
      setCompareMode(true);
      scrollToDirectory();
      return;
    }
    setSavedOnly(false);
    setBroadCategory('All');
    setSebiCategory('All');
    setQuery('');
    setQuickFilter(goal);
    setActiveChip(goal === 'elss' ? 'elss' : goal);
    setPage(1);
    scrollToDirectory();
  };

  const applySavedFilter = () => {
    setSavedOnly(true);
    setActiveChip('saved');
    setBroadCategory('All');
    setQuickFilter('');
    setSebiCategory('All');
    setAmc('All');
    setPage(1);
  };

  const hasActiveFilters =
    savedOnly ||
    query.trim().length > 0 ||
    activeChip !== 'all' ||
    broadCategory !== 'All' ||
    quickFilter !== '' ||
    sebiCategory !== 'All' ||
    amc !== 'All' ||
    plan !== 'Direct' ||
    option !== 'Growth' ||
    etfFilter !== 'all' ||
    sortBy !== 'return_3y';

  const resetFilters = () => {
    setSavedOnly(false);
    setQuery('');
    setActiveChip('all');
    setBroadCategory('All');
    setQuickFilter('');
    setSebiCategory('All');
    setAmc('All');
    setPlan('Direct');
    setOption('Growth');
    setEtfFilter('all');
    setSortBy('return_3y');
    setPage(1);
  };

  const exitCompareMode = () => {
    setCompareMode(false);
    setCompareCodes([]);
  };

  const latestNavDate = data?.latestNavDate ?? null;

  return (
    <div className="space-y-4 md:space-y-5 pb-24">
      {/* Compact Institutional Header */}
      <section className="flex flex-col gap-2.5 border-b border-nm-border-subtle pb-3.5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <Link
            to="/asset-intelligence"
            className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-text-primary mb-1.5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Asset Intelligence</span>
          </Link>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              Mutual Funds
            </h1>
            <span className="font-mono text-xs text-nm-text-muted tabular-nums">
              {data ? `${data.totalSchemes.toLocaleString('en-IN')} schemes · ${data.totalAmcs} AMCs` : 'AMFI India registry'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ProvenanceTag status="CALCULATED" label="DAILY NAV" />
          <span className="text-xs text-nm-text-muted font-mono tabular-nums">
            {latestNavDate ? `NAV ${formatShortNavDate(latestNavDate)}` : 'Loading...'}
          </span>
          <button
            type="button"
            onClick={() => (compareMode ? exitCompareMode() : setCompareMode(true))}
            aria-pressed={compareMode}
            data-testid="mf-compare-toggle"
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-all active:scale-[0.98]',
              compareMode
                ? 'border-nm-green bg-nm-green/10 text-nm-green'
                : 'border-nm-border bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-blue'
            )}
          >
            <GitCompare className="h-3.5 w-3.5" />
            <span>{compareMode ? 'Done' : 'Compare'}</span>
          </button>
        </div>
      </section>

      {/* Top Performers Discovery Shelf (above Search) */}
      {(topLoading || topPerformers.length > 0) && (
        <section aria-label="Top performing mutual funds" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-nm-text-muted">
              Top Performers
            </h2>
            <span className="text-[10.5px] font-mono text-nm-text-muted">
              Direct · Growth · 3Y CAGR
            </span>
          </div>
          <div className="relative">
            <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1 pr-8">
              {topLoading && topPerformers.length === 0
                ? [0, 1, 2, 3].map((idx) => (
                    <div
                      key={`tp-sk-${idx}`}
                      className="h-[104px] w-[228px] sm:w-[244px] shrink-0 rounded-md border border-nm-border-subtle bg-nm-bg-card nm-shimmer"
                    />
                  ))
                : topPerformers.map((item) => {
                    const display = formatSchemeName(item.schemeName);
                    const cagr = item.return3YPct;
                    const positive = (cagr ?? 0) >= 0;
                    return (
                      <Link
                        key={item.bucketId}
                        to={`/asset-intelligence/mutual-funds/${item.schemeCode}`}
                        className="group w-[228px] sm:w-[244px] shrink-0 rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 flex flex-col justify-between gap-2 hover:border-nm-green/45 hover:bg-nm-bg-hover/60 transition-all active:scale-[0.98]"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="text-[10.5px] font-medium uppercase tracking-[0.05em] text-nm-blue truncate">
                            {item.bucketLabel}
                          </div>
                          <div className="text-[12.5px] font-semibold leading-snug text-nm-text-primary line-clamp-2 group-hover:text-nm-green transition-colors">
                            {display}
                          </div>
                        </div>
                        <div className="flex items-end justify-between gap-2 pt-0.5">
                          <div className="font-mono tabular-nums min-w-0">
                            <div
                              className={cn(
                                'text-base font-bold leading-none',
                                cagr === null
                                  ? 'text-nm-text-muted'
                                  : positive
                                    ? 'text-nm-green'
                                    : 'text-nm-red'
                              )}
                            >
                              {cagr !== null ? `${cagr > 0 ? '+' : ''}${cagr.toFixed(1)}%` : '—'}
                            </div>
                            <div className="text-[10px] text-nm-text-muted mt-1">
                              3Y CAGR
                              {item.bucketId === 'lowest_volatility' && item.volatilityPct !== null
                                ? ` · ${item.volatilityPct.toFixed(1)}% vol`
                                : ''}
                            </div>
                          </div>
                          <MiniSparkline values={item.sparkline} positive={positive} />
                        </div>
                      </Link>
                    );
                  })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 bottom-1 w-9 bg-gradient-to-l from-nm-bg-primary to-transparent"
            />
          </div>
        </section>
      )}

      {/* One-Tap Goal Shortcuts */}
      <section aria-label="Goal shortcuts" className="relative">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 pr-7">
          {[
            {
              id: 'beat_fd' as const,
              label: 'Beat FD Returns',
              icon: Landmark,
              active: !savedOnly && quickFilter === 'beat_fd',
              accent: 'text-nm-blue',
            },
            {
              id: 'elss' as const,
              label: 'Save Tax (ELSS)',
              icon: ShieldCheck,
              active: !savedOnly && quickFilter === 'elss',
              accent: 'text-nm-green',
            },
            {
              id: 'wealth_5y' as const,
              label: 'Wealth Builders (5Y+)',
              icon: TrendingUp,
              active: !savedOnly && quickFilter === 'wealth_5y',
              accent: 'text-nm-amber',
            },
            {
              id: 'compare' as const,
              label: 'Compare Funds',
              icon: GitCompare,
              active: compareMode,
              accent: 'text-nm-text-secondary',
            },
          ].map(({ id, label, icon: Icon, active, accent }) => (
            <button
              key={id}
              type="button"
              onClick={() => applyGoalShortcut(id)}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-all active:scale-[0.98]',
                active
                  ? 'border-nm-green/50 bg-nm-green/10 text-nm-green'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-primary hover:border-nm-border hover:bg-nm-bg-hover/70'
              )}
            >
              <Icon className={cn('h-3.5 w-3.5', active ? 'text-nm-green' : accent)} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 bottom-0.5 w-8 bg-gradient-to-l from-nm-bg-primary to-transparent"
        />
      </section>

      {/* Search & Filters */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 sm:p-3.5 space-y-2.5">
        <div className="flex items-center gap-2 md:hidden">
          <div className="relative flex-1 min-w-0">
            <Search className="h-4 w-4 text-nm-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search scheme, code, ISIN..."
              className="h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-sm text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MutualFundSortKey)}
            aria-label="Sort mutual funds"
            className="h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none shrink-0"
          >
            <option value="return_3y">3Y Ret</option>
            <option value="return_1y">1Y Ret</option>
            <option value="name_asc">A–Z</option>
          </select>
          <button
            type="button"
            onClick={() => setFiltersExpanded((v) => !v)}
            aria-expanded={filtersExpanded}
            className={cn(
              'inline-flex h-9 items-center gap-1 rounded-md border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98]',
              filtersExpanded || sebiCategory !== 'All' || amc !== 'All' || etfFilter !== 'all'
                ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>More</span>
          </button>
        </div>

        <div className={cn('grid-cols-1 gap-2.5 md:grid-cols-12', filtersExpanded ? 'grid' : 'hidden md:grid')}>
          <div className="hidden md:block md:col-span-4 relative">
            <Search className="h-4 w-4 text-nm-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search scheme name, AMFI code, ISIN, or AMC..."
              className="h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <select
            value={sebiCategory}
            onChange={(e) => {
              setSebiCategory(e.target.value);
              setPage(1);
            }}
            aria-label="SEBI category"
            className="md:col-span-3 h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="All">All SEBI Sub-Categories</option>
            {(data?.facets.sebiCategories ?? []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={amc}
            onChange={(e) => {
              setAmc(e.target.value);
              setPage(1);
            }}
            aria-label="AMC"
            className="md:col-span-2 h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="All">All AMCs</option>
            {(data?.facets.amcs ?? []).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>

          <select
            value={etfFilter}
            onChange={(e) => {
              setEtfFilter(e.target.value as EtfFilterMode);
              setPage(1);
            }}
            aria-label="Filter ETFs"
            className="md:col-span-1 h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="all">MF + ETF</option>
            <option value="exclude">No ETFs</option>
            <option value="only">ETFs</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MutualFundSortKey)}
            aria-label="Sort mutual funds"
            className="hidden md:block md:col-span-2 h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="return_3y">Sort: 3Y Return</option>
            <option value="return_1y">Sort: 1Y Return</option>
            <option value="name_asc">Sort: A–Z</option>
          </select>
        </div>

        {/* Discovery Quick-Chips (incl. Saved chip when watchlist >= 1) */}
        <div className="relative">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 pr-7">
            {savedCount > 0 && (
              <button
                type="button"
                onClick={applySavedFilter}
                data-testid="mf-saved-chip"
                className={cn(
                  'inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 text-[11.5px] font-medium cursor-pointer whitespace-nowrap transition-all active:scale-[0.98]',
                  savedOnly
                    ? 'border-nm-amber/55 bg-nm-amber/15 text-nm-amber'
                    : 'border-nm-amber/30 bg-nm-bg-secondary text-nm-amber hover:border-nm-amber/55'
                )}
              >
                <Bookmark className="h-3 w-3 fill-current" />
                <span>Saved ({savedCount})</span>
              </button>
            )}
            {DISCOVERY_CHIPS.map((chip) => {
              const active = !savedOnly && activeChip === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => applyChip(chip)}
                  className={cn(
                    'shrink-0 rounded-md border px-2.5 sm:px-3 py-1 text-[11.5px] font-medium cursor-pointer whitespace-nowrap transition-all active:scale-[0.98]',
                    active
                      ? 'border-nm-green/50 bg-nm-green/10 text-nm-green'
                      : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-border'
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-0.5 w-8 bg-gradient-to-l from-nm-bg-card to-transparent"
          />
        </div>

        {/* Clean non-wrapping Plan & Option rows on mobile */}
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3 min-w-0">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              <span className="text-[11px] text-nm-text-muted mr-0.5 shrink-0">Plan</span>
              {(['All', 'Direct', 'Regular'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setPlan(p);
                    setPage(1);
                  }}
                  className={cn(
                    'rounded border px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]',
                    plan === p
                      ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                      : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              <span className="text-[11px] text-nm-text-muted mr-0.5 shrink-0">Option</span>
              {(['All', 'Growth', 'IDCW'] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => {
                    setOption(o);
                    setPage(1);
                  }}
                  className={cn(
                    'rounded border px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]',
                    option === o
                      ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
                      : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => {
                setEtfFilter((cur) => (cur === 'exclude' ? 'all' : 'exclude'));
                setPage(1);
              }}
              className={cn(
                'md:hidden rounded border px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors',
                etfFilter === 'exclude'
                  ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                  : 'border-nm-border bg-nm-bg-secondary text-nm-text-muted'
              )}
            >
              {etfFilter === 'exclude' ? 'ETFs Hidden' : 'Hide ETFs'}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Active Compare Mode Bar */}
      {compareMode && (
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-nm-green/40 bg-nm-green/5 px-3.5 py-2.5 text-xs">
          <div className="text-nm-text-primary">
            Select up to <span className="font-mono font-semibold">5</span> schemes to compare side-by-side.{' '}
            <span className="font-mono text-nm-green tabular-nums">{compareCodes.length}/5 selected</span>
          </div>
          <div className="flex items-center gap-2">
            {compareCodes.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/asset-intelligence/mutual-funds/${compareCodes[0]}?compare=${encodeURIComponent(
                      compareCodes.join(',')
                    )}`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-3 py-1.5 text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 cursor-pointer whitespace-nowrap active:scale-[0.98]"
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Open Comparator</span>
              </button>
            )}
            {compareCodes.length > 0 && (
              <button
                type="button"
                onClick={() => setCompareCodes([])}
                className="rounded-md border border-nm-border bg-nm-bg-card px-2.5 py-1.5 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={exitCompareMode}
              aria-label="Exit compare mode"
              className="inline-flex items-center justify-center rounded-md border border-nm-border bg-nm-bg-card p-1.5 text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="rounded border border-nm-red/35 bg-nm-red/10 p-3 text-xs text-nm-red">
          {error}
        </div>
      )}

      {/* Results Directory */}
      <section
        ref={directoryRef}
        className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden scroll-mt-16"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle bg-nm-bg-secondary px-3.5 sm:px-4 py-2.5 text-xs text-nm-text-secondary">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">
              {loading
                ? 'Loading schemes...'
                : savedOnly
                  ? `${data?.totalMatching ?? 0} saved`
                  : `${data?.totalMatching.toLocaleString('en-IN') ?? 0} matching`}
            </span>
            {returnsLoading && (
              <span className="text-[10.5px] text-nm-text-muted">Updating 1Y/3Y returns...</span>
            )}
          </div>
          {data && data.totalPages > 1 && (
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-nm-border px-2 py-0.5 disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span className="tabular-nums">
                {page} / {data.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="rounded border border-nm-border px-2 py-0.5 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* Mobile Mutual Fund Rows (< md) */}
        <div className="md:hidden divide-y divide-nm-border-subtle">
          {loading && !data ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-16 rounded bg-nm-bg-secondary nm-shimmer" />
              ))}
            </div>
          ) : enrichedItems.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-nm-text-muted">
              No mutual fund schemes match these filters.
            </div>
          ) : (
            enrichedItems.map((item) => {
              const checked = compareCodes.includes(item.schemeCode);
              const bookmarked = isSaved(item.schemeCode);
              const stale = isStaleNavDate(item.navDate, latestNavDate);
              const isPending = returnsLoading && pendingReturnCodes.has(item.schemeCode);
              const content = (
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-nm-text-primary leading-snug line-clamp-2">
                        {item.displayName}
                      </div>
                      <div className="text-[11px] text-nm-text-muted truncate">{item.amcName}</div>
                    </div>
                    <div className="flex items-start gap-1.5 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-[13px] font-semibold text-nm-text-primary">
                          {item.nav !== null ? `₹${item.nav.toFixed(4)}` : '—'}
                        </div>
                        <div
                          className={cn(
                            'text-[10px]',
                            stale ? 'text-nm-amber/85' : 'text-nm-text-muted'
                          )}
                        >
                          {item.navDate ? formatShortNavDate(item.navDate) : '—'}
                        </div>
                      </div>
                      {!compareMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleSaved(item.schemeCode);
                          }}
                          aria-label={bookmarked ? 'Remove from saved funds' : 'Save fund to watchlist'}
                          aria-pressed={bookmarked}
                          className={cn(
                            'inline-flex h-7 w-7 items-center justify-center rounded border transition-all active:scale-[0.95] cursor-pointer -mr-1',
                            bookmarked
                              ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                              : 'border-transparent text-nm-text-muted hover:text-nm-text-primary'
                          )}
                        >
                          <Bookmark className={cn('h-3.5 w-3.5', bookmarked && 'fill-current')} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-nm-text-muted min-w-0">
                      <span className="text-nm-blue">{item.schemeCode}</span>
                      <span aria-hidden="true">·</span>
                      <span className={item.plan === 'Direct' ? 'text-nm-green' : 'text-nm-amber'}>
                        {item.plan}
                      </span>
                      <span>{item.option}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.broadCategory}</span>
                      {item.isEtfFlag && (
                        <span className="rounded border border-nm-blue/35 bg-nm-blue/10 px-1 py-0 text-[9px] font-semibold text-nm-blue">
                          ETF
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums text-[10.5px]">
                      <span>
                        <span className="text-nm-text-muted mr-0.5">1Y</span>
                        {formatReturnCompact(item.return1YPct, isPending)}
                      </span>
                      <span>
                        <span className="text-nm-text-muted mr-0.5">3Y</span>
                        {formatReturnCompact(item.return3YPct, isPending)}
                      </span>
                    </div>
                  </div>
                </div>
              );

              if (compareMode) {
                return (
                  <button
                    key={`mob-${item.schemeCode}`}
                    type="button"
                    onClick={() => toggleCompare(item.schemeCode)}
                    className={cn(
                      'w-full flex items-start gap-2.5 p-3.5 text-left cursor-pointer transition-all active:scale-[0.98]',
                      checked && 'bg-nm-green/5'
                    )}
                  >
                    <span className="inline-flex min-h-[24px] min-w-[20px] items-center justify-center text-nm-text-secondary shrink-0 mt-0.5">
                      {checked ? <CheckSquare className="h-4 w-4 text-nm-green" /> : <Square className="h-4 w-4" />}
                    </span>
                    {content}
                  </button>
                );
              }

              return (
                <Link
                  key={`mob-${item.schemeCode}`}
                  to={`/asset-intelligence/mutual-funds/${item.schemeCode}`}
                  className="flex items-start gap-2.5 p-3.5 hover:bg-nm-bg-hover/60 transition-all active:scale-[0.98]"
                >
                  {content}
                </Link>
              );
            })
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                {compareMode && <th className="py-2.5 px-3 w-10">Pick</th>}
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Scheme Name &amp; AMC</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Plan / Option</th>
                <th className="py-2.5 px-3 text-right">1Y Ret</th>
                <th className="py-2.5 px-3 text-right">3Y Ret</th>
                <th className="py-2.5 px-3 text-right">NAV (₹)</th>
                <th className="py-2.5 px-3 text-right">Date</th>
                <th className="py-2.5 px-2.5 w-10 text-center">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle text-xs">
              {loading && !data ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={compareMode ? 10 : 9} className="py-3 px-4">
                      <div className="h-4 w-full rounded bg-nm-bg-secondary nm-shimmer" />
                    </td>
                  </tr>
                ))
              ) : enrichedItems.length === 0 ? (
                <tr>
                  <td colSpan={compareMode ? 10 : 9} className="py-8 text-center text-nm-text-muted">
                    No mutual fund schemes match these filters.
                  </td>
                </tr>
              ) : (
                enrichedItems.map((item) => {
                  const checked = compareCodes.includes(item.schemeCode);
                  const bookmarked = isSaved(item.schemeCode);
                  const stale = isStaleNavDate(item.navDate, latestNavDate);
                  const isPending = returnsLoading && pendingReturnCodes.has(item.schemeCode);
                  return (
                    <tr
                      key={item.schemeCode}
                      onClick={() => {
                        if (compareMode) {
                          toggleCompare(item.schemeCode);
                        } else {
                          navigate(`/asset-intelligence/mutual-funds/${item.schemeCode}`);
                        }
                      }}
                      className={cn(
                        'cursor-pointer transition-colors',
                        checked ? 'bg-nm-green/5 hover:bg-nm-green/10' : 'hover:bg-nm-bg-hover/70'
                      )}
                    >
                      {compareMode && (
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center text-nm-text-secondary">
                            {checked ? (
                              <CheckSquare className="h-4 w-4 text-nm-green" />
                            ) : (
                              <Square className="h-4 w-4" />
                            )}
                          </span>
                        </td>
                      )}
                      <td className="py-2.5 px-3 font-mono text-nm-blue">
                        <Link
                          to={`/asset-intelligence/mutual-funds/${item.schemeCode}`}
                          onClick={(e) => {
                            if (compareMode) e.preventDefault();
                            else e.stopPropagation();
                          }}
                          className="hover:underline"
                        >
                          {item.schemeCode}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 max-w-[340px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-medium text-nm-text-primary truncate">
                            {item.displayName}
                          </span>
                          {item.isEtfFlag && (
                            <span className="shrink-0 rounded border border-nm-blue/35 bg-nm-blue/10 px-1.5 py-0 font-mono text-[9.5px] font-semibold text-nm-blue">
                              ETF
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-nm-text-muted truncate">{item.amcName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-nm-text-secondary">
                        <div>{item.broadCategory}</div>
                        <div className="text-[10px] text-nm-text-muted truncate max-w-[160px]">{item.sebiCategory}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <span className={item.plan === 'Direct' ? 'text-nm-green' : 'text-nm-amber'}>
                          {item.plan}
                        </span>
                        <span className="text-nm-text-muted"> · {item.option}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatReturnCompact(item.return1YPct, isPending)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatReturnCompact(item.return3YPct, isPending)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-nm-text-primary whitespace-nowrap">
                        {item.nav !== null ? `₹${item.nav.toFixed(4)}` : '—'}
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 text-right font-mono text-[11px] whitespace-nowrap tabular-nums',
                          stale ? 'text-nm-amber/85' : 'text-nm-text-muted'
                        )}
                        title={stale ? `Older than latest registry date (${latestNavDate})` : undefined}
                      >
                        {item.navDate ? formatShortNavDate(item.navDate) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleSaved(item.schemeCode);
                          }}
                          aria-label={bookmarked ? 'Remove from saved funds' : 'Save fund to watchlist'}
                          aria-pressed={bookmarked}
                          className={cn(
                            'inline-flex h-7 w-7 items-center justify-center rounded border transition-all active:scale-[0.95] cursor-pointer',
                            bookmarked
                              ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                              : 'border-transparent text-nm-text-muted hover:text-nm-text-primary hover:border-nm-border'
                          )}
                        >
                          <Bookmark className={cn('h-3.5 w-3.5', bookmarked && 'fill-current')} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
