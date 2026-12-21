import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckSquare,
  GitCompare,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import type { MutualFundSummary } from '../../types/multiAsset';
import { ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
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

type MutualFundSortKey = 'default' | 'nav_desc' | 'nav_asc' | 'name_asc' | 'name_desc';

const DISCOVERY_CATEGORIES = [
  { value: 'All', label: 'All Funds' },
  { value: 'Equity', label: 'Equity' },
  { value: 'Debt', label: 'Debt' },
  { value: 'Hybrid', label: 'Hybrid' },
  { value: 'Index / FoF', label: 'Index & FoF' },
  { value: 'Solution Oriented', label: 'Solution Oriented' },
];

export function MutualFundsDirectoryPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [broadCategory, setBroadCategory] = useState('All');
  const [sebiCategory, setSebiCategory] = useState('All');
  const [amc, setAmc] = useState('All');
  const [plan, setPlan] = useState('Direct');
  const [option, setOption] = useState('Growth');
  const [sortBy, setSortBy] = useState<MutualFundSortKey>('default');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareCodes, setCompareCodes] = useState<string[]>([]);
  const [filtersExpanded, setFiltersExpanded] = useState(false);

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
        plan,
        option,
        page: String(page),
        pageSize: '25',
      });
      fetch(`/api/multi-asset/mutual-funds?${sp.toString()}`, { signal: controller.signal })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return (await r.json()) as DirectoryResponse;
        })
        .then((res) => setData(res))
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
  }, [query, broadCategory, sebiCategory, amc, plan, option, page]);

  const sortedItems = useMemo(() => {
    const base = [...(data?.items ?? [])];
    if (sortBy === 'nav_desc') {
      base.sort((a, b) => (b.nav ?? -1) - (a.nav ?? -1));
    } else if (sortBy === 'nav_asc') {
      base.sort((a, b) => (a.nav ?? Number.POSITIVE_INFINITY) - (b.nav ?? Number.POSITIVE_INFINITY));
    } else if (sortBy === 'name_asc') {
      base.sort((a, b) => a.schemeName.localeCompare(b.schemeName));
    } else if (sortBy === 'name_desc') {
      base.sort((a, b) => b.schemeName.localeCompare(a.schemeName));
    }
    return base;
  }, [data?.items, sortBy]);

  const toggleCompare = (code: string) => {
    setCompareCodes((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 5) return prev;
      return [...prev, code];
    });
  };

  const hasActiveFilters =
    query.trim().length > 0 ||
    broadCategory !== 'All' ||
    sebiCategory !== 'All' ||
    amc !== 'All' ||
    plan !== 'Direct' ||
    option !== 'Growth' ||
    sortBy !== 'default';

  const resetFilters = () => {
    setQuery('');
    setBroadCategory('All');
    setSebiCategory('All');
    setAmc('All');
    setPlan('Direct');
    setOption('Growth');
    setSortBy('default');
    setPage(1);
  };

  const exitCompareMode = () => {
    setCompareMode(false);
    setCompareCodes([]);
  };

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Compact Institutional Header */}
      <section className="flex flex-col gap-2.5 border-b border-nm-border-subtle pb-3.5 md:flex-row md:items-end md:justify-between">
        <div>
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
          <ProvenanceTag status="LIVE" />
          <span className="text-xs text-nm-text-muted font-mono tabular-nums">
            NAV Date: {data?.latestNavDate ?? 'Loading...'}
          </span>
          <button
            type="button"
            onClick={() => (compareMode ? exitCompareMode() : setCompareMode(true))}
            aria-pressed={compareMode}
            data-testid="mf-compare-toggle"
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors',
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

      {/* Transparent Category Discovery Strip */}
      <section aria-label="Explore mutual funds by category" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {DISCOVERY_CATEGORIES.map((cat) => {
          const active = broadCategory === cat.value;
          return (
            <button
              key={cat.value}
              type="button"
              onClick={() => {
                setBroadCategory(cat.value);
                setSebiCategory('All');
                setPage(1);
              }}
              className={cn(
                'shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors',
                active
                  ? 'border-nm-green/50 bg-nm-green/10 text-nm-green'
                  : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary hover:border-nm-border'
              )}
            >
              {cat.label}
            </button>
          );
        })}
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
                className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-3 py-1.5 text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 cursor-pointer whitespace-nowrap"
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

      {/* Search & Filters */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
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
              placeholder="Search scheme, code, ISIN, AMC..."
              className="h-10 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-base text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersExpanded((v) => !v)}
            aria-expanded={filtersExpanded}
            className={cn(
              'inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
              filtersExpanded || broadCategory !== 'All' || sebiCategory !== 'All' || amc !== 'All'
                ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filters</span>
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
            className="md:col-span-3 h-10 md:h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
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
            className="md:col-span-3 h-10 md:h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="All">All Fund Houses (AMCs)</option>
            {(data?.facets.amcs ?? []).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MutualFundSortKey)}
            aria-label="Sort mutual funds"
            className="md:col-span-2 h-10 md:h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="default">Sort: Default</option>
            <option value="nav_desc">NAV: High → Low</option>
            <option value="nav_asc">NAV: Low → High</option>
            <option value="name_asc">Name: A → Z</option>
            <option value="name_desc">Name: Z → A</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-nm-text-muted mr-0.5">Plan:</span>
            {(['All', 'Direct', 'Regular'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPlan(p);
                  setPage(1);
                }}
                className={cn(
                  'rounded border px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap',
                  plan === p
                    ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {p}
              </button>
            ))}

            <span className="text-[11px] text-nm-text-muted ml-2 mr-0.5">Option:</span>
            {(['All', 'Growth', 'IDCW'] as const).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => {
                  setOption(o);
                  setPage(1);
                }}
                className={cn(
                  'rounded border px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap',
                  option === o
                    ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {o}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded border border-nm-red/35 bg-nm-red/10 p-3 text-xs text-nm-red">
          {error}
        </div>
      )}

      {/* Results Directory */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5 text-xs text-nm-text-secondary">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">
              {loading
                ? 'Loading schemes...'
                : `${data?.totalMatching.toLocaleString('en-IN') ?? 0} matching schemes`}
            </span>
            {sortBy !== 'default' && data && data.totalPages > 1 && (
              <span className="text-[11px] text-nm-text-muted">(sorted within current page)</span>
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
                Page {page} / {data.totalPages}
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
            <div className="py-8 px-4 text-center text-xs text-nm-text-muted">Loading AMFI registry...</div>
          ) : sortedItems.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-nm-text-muted">
              No mutual fund schemes match these filters.
            </div>
          ) : (
            sortedItems.map((item) => {
              const checked = compareCodes.includes(item.schemeCode);
              const content = (
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-nm-text-primary leading-snug line-clamp-2">
                        {item.schemeName}
                      </div>
                      <div className="text-[11px] text-nm-text-muted truncate">{item.amcName}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-[13px] font-semibold text-nm-text-primary">
                        {item.nav !== null ? `₹${item.nav.toFixed(4)}` : '—'}
                      </div>
                      <div className="text-[10px] text-nm-text-muted">{item.navDate ?? '—'}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-nm-text-muted">
                    <span className="text-nm-blue">{item.schemeCode}</span>
                    <span aria-hidden="true">·</span>
                    <span className={item.plan === 'Direct' ? 'text-nm-green' : 'text-nm-amber'}>
                      {item.plan}
                    </span>
                    <span>{item.option}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.broadCategory}</span>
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
                      'w-full flex items-start gap-2.5 p-3.5 text-left cursor-pointer transition-colors',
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
                  className="flex items-start gap-2.5 p-3.5 hover:bg-nm-bg-hover/60 transition-colors"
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
                <th className="py-2.5 px-3">SEBI Category</th>
                <th className="py-2.5 px-3">Plan / Option</th>
                <th className="py-2.5 px-3">ISIN</th>
                <th className="py-2.5 px-3 text-right">NAV (₹)</th>
                <th className="py-2.5 px-3 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle text-xs">
              {loading && !data ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={compareMode ? 8 : 7} className="py-3 px-4 text-nm-text-muted">
                      Loading AMFI registry...
                    </td>
                  </tr>
                ))
              ) : sortedItems.length === 0 ? (
                <tr>
                  <td colSpan={compareMode ? 8 : 7} className="py-8 text-center text-nm-text-muted">
                    No mutual fund schemes match these filters.
                  </td>
                </tr>
              ) : (
                sortedItems.map((item) => {
                  const checked = compareCodes.includes(item.schemeCode);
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
                      <td className="py-2.5 px-3 max-w-[360px]">
                        <div className="font-medium text-nm-text-primary truncate">
                          {item.schemeName}
                        </div>
                        <div className="text-[11px] text-nm-text-muted truncate">{item.amcName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-nm-text-secondary">
                        <div>{item.broadCategory}</div>
                        <div className="text-[10px] text-nm-text-muted truncate max-w-[180px]">{item.sebiCategory}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <span className={item.plan === 'Direct' ? 'text-nm-green' : 'text-nm-amber'}>
                          {item.plan}
                        </span>
                        <span className="text-nm-text-muted"> · {item.option}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-nm-text-secondary">
                        {item.isinGrowth ?? item.isinReinvestment ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-nm-text-primary">
                        {item.nav !== null ? `₹${item.nav.toFixed(4)}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] text-nm-text-muted whitespace-nowrap">
                        {item.navDate ?? '—'}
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
