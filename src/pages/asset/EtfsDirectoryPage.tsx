import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckSquare,
  GitCompare,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';
import type { EtfSummary } from '../../types/multiAsset';
import { ProvenanceTag } from '../../components/multiasset/ProvenanceBadge';
import { cn } from '../../utils/cn';

interface EtfDirectoryResponse {
  totalEtfs: number;
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: EtfSummary[];
  facets: { categories: string[] };
}

type EtfSortKey = 'default' | 'volume_desc' | 'change_desc' | 'price_desc' | 'pd_tight';

export function EtfsDirectoryPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [sortBy, setSortBy] = useState<EtfSortKey>('default');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<EtfDirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSymbols, setCompareSymbols] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      const sp = new URLSearchParams({
        q: query.trim(),
        category,
        page: String(page),
        pageSize: '25',
      });
      fetch(`/api/multi-asset/etfs?${sp.toString()}`, { signal: controller.signal })
        .then((r) => (r.ok ? (r.json() as Promise<EtfDirectoryResponse>) : null))
        .then((res) => {
          if (res && !controller.signal.aborted) setData(res);
        })
        .catch((err) => {
          if ((err as Error)?.name === 'AbortError') return;
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, category, page]);

  const sortedItems = useMemo(() => {
    const base = [...(data?.items ?? [])];
    if (sortBy === 'volume_desc') {
      base.sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1));
    } else if (sortBy === 'change_desc') {
      base.sort((a, b) => (b.changePercent ?? -999) - (a.changePercent ?? -999));
    } else if (sortBy === 'price_desc') {
      base.sort((a, b) => (b.marketPrice ?? -1) - (a.marketPrice ?? -1));
    } else if (sortBy === 'pd_tight') {
      base.sort(
        (a, b) =>
          (a.premiumDiscountPct === null ? 999 : Math.abs(a.premiumDiscountPct)) -
          (b.premiumDiscountPct === null ? 999 : Math.abs(b.premiumDiscountPct))
      );
    }
    return base;
  }, [data?.items, sortBy]);

  const toggleCompare = (sym: string) => {
    setCompareSymbols((prev) => {
      if (prev.includes(sym)) return prev.filter((s) => s !== sym);
      if (prev.length >= 5) return prev;
      return [...prev, sym];
    });
  };

  const exitCompareMode = () => {
    setCompareMode(false);
    setCompareSymbols([]);
  };

  const hasActiveFilters = query.trim().length > 0 || category !== 'All' || sortBy !== 'default';

  const resetFilters = () => {
    setQuery('');
    setCategory('All');
    setSortBy('default');
    setPage(1);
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
              ETF Research
            </h1>
            <span className="font-mono text-xs text-nm-text-muted tabular-nums">
              {data ? `${data.totalEtfs} NSE listed ETFs` : 'Loading catalog...'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ProvenanceTag status="DELAYED" />
          <span className="text-[11px] text-nm-text-muted">Market Price vs AMFI NAV</span>
          <button
            type="button"
            onClick={() => (compareMode ? exitCompareMode() : setCompareMode(true))}
            aria-pressed={compareMode}
            data-testid="etf-compare-toggle"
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

      {/* Active Compare Mode Bar */}
      {compareMode && (
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-nm-green/40 bg-nm-green/5 px-3.5 py-2.5 text-xs">
          <div className="text-nm-text-primary">
            Select up to <span className="font-mono font-semibold">5</span> ETFs to compare tracking &amp; liquidity.{' '}
            <span className="font-mono text-nm-green tabular-nums">{compareSymbols.length}/5 selected</span>
          </div>
          <div className="flex items-center gap-2">
            {compareSymbols.length >= 2 && (
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/asset-intelligence/etfs/${encodeURIComponent(compareSymbols[0])}?compare=${encodeURIComponent(
                      compareSymbols.join(',')
                    )}`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-3 py-1.5 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer whitespace-nowrap"
              >
                <GitCompare className="h-3.5 w-3.5" />
                <span>Open Comparator</span>
              </button>
            )}
            {compareSymbols.length > 0 && (
              <button
                type="button"
                onClick={() => setCompareSymbols([])}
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

      {/* Search, Category Strip & Sort */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-nm-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search ETF symbol, ISIN, or AMC..."
              className="h-10 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as EtfSortKey)}
              aria-label="Sort ETFs"
              className="h-10 md:h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
            >
              <option value="default">Sort: Default</option>
              <option value="volume_desc">Volume: High → Low</option>
              <option value="change_desc">Day Change: High → Low</option>
              <option value="price_desc">Price: High → Low</option>
              <option value="pd_tight">Tightest Prem/Disc</option>
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex h-10 md:h-9 items-center gap-1 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 md:flex-wrap">
          {['All', ...(data?.facets.categories ?? ['Broad Equity', 'Sectoral / Thematic', 'Debt / Liquid / Gilt', 'Commodity (Gold / Silver)', 'International'])].map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setPage(1);
                }}
                className={cn(
                  'shrink-0 rounded border px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap',
                  category === cat
                    ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {cat}
              </button>
            )
          )}
        </div>
      </section>

      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle bg-nm-bg-secondary px-4 py-2.5 text-xs text-nm-text-secondary">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">{loading ? 'Loading ETFs...' : `${data?.totalMatching ?? 0} matching ETFs`}</span>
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

        {/* Mobile ETF Rows (< md) */}
        <div className="md:hidden divide-y divide-nm-border-subtle">
          {loading && !data ? (
            <div className="py-8 px-4 text-center text-xs text-nm-text-muted">Loading ETF catalog...</div>
          ) : sortedItems.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-nm-text-muted">No ETFs match these filters.</div>
          ) : (
            sortedItems.map((item) => {
              const checked = compareSymbols.includes(item.symbol);
              const content = (
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono">
                        <span className="text-[13px] font-semibold text-nm-blue">{item.symbol}</span>
                        <span className="text-[10px] text-nm-text-muted truncate">{item.category}</span>
                      </div>
                      <div className="text-xs font-medium text-nm-text-primary truncate">{item.name}</div>
                      <div className="text-[10.5px] text-nm-text-muted truncate">{item.underlyingBenchmark}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-[13px] font-semibold text-nm-text-primary">
                        {item.marketPrice !== null ? `₹${item.marketPrice.toFixed(2)}` : '—'}
                      </div>
                      {item.changePercent !== null && (
                        <div className={item.changePercent >= 0 ? 'text-[10.5px] text-nm-green' : 'text-[10.5px] text-nm-red'}>
                          {item.changePercent > 0 ? '+' : ''}
                          {item.changePercent.toFixed(2)}%
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-nm-text-muted">
                    <span>
                      NAV {item.officialNav !== null ? `₹${item.officialNav.toFixed(2)}` : '—'}
                      {' · '}
                      <span
                        className={cn(
                          item.premiumDiscountPct === null
                            ? 'text-nm-text-muted'
                            : Math.abs(item.premiumDiscountPct) <= 0.35
                              ? 'text-nm-green'
                              : 'text-nm-amber'
                        )}
                      >
                        P/D{' '}
                        {item.premiumDiscountPct !== null
                          ? `${item.premiumDiscountPct > 0 ? '+' : ''}${item.premiumDiscountPct.toFixed(2)}%`
                          : '—'}
                      </span>
                    </span>
                    <span>Vol {item.volume !== null ? item.volume.toLocaleString('en-IN') : '—'}</span>
                  </div>
                </div>
              );

              if (compareMode) {
                return (
                  <button
                    key={`mob-${item.isin}`}
                    type="button"
                    onClick={() => toggleCompare(item.symbol)}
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
                  key={`mob-${item.isin}`}
                  to={`/asset-intelligence/etfs/${encodeURIComponent(item.symbol)}`}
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
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                {compareMode && <th className="py-2.5 px-3 w-10">Pick</th>}
                <th className="py-2.5 px-3">Symbol / ISIN</th>
                <th className="py-2.5 px-3">ETF Name &amp; Benchmark</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Market Price</th>
                <th className="py-2.5 px-3 text-right">Official NAV</th>
                <th className="py-2.5 px-3 text-right">Prem / Disc</th>
                <th className="py-2.5 px-3 text-right">Day Vol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {loading && !data ? (
                <tr>
                  <td colSpan={compareMode ? 8 : 7} className="py-6 px-4 text-center text-nm-text-muted">
                    Loading ETF catalog...
                  </td>
                </tr>
              ) : sortedItems.length === 0 ? (
                <tr>
                  <td colSpan={compareMode ? 8 : 7} className="py-8 text-center text-nm-text-muted">
                    No ETFs match these filters.
                  </td>
                </tr>
              ) : (
                sortedItems.map((item) => {
                  const checked = compareSymbols.includes(item.symbol);
                  return (
                    <tr
                      key={item.isin}
                      onClick={() => {
                        if (compareMode) {
                          toggleCompare(item.symbol);
                        } else {
                          navigate(`/asset-intelligence/etfs/${encodeURIComponent(item.symbol)}`);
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
                            {checked ? <CheckSquare className="h-4 w-4 text-nm-green" /> : <Square className="h-4 w-4" />}
                          </span>
                        </td>
                      )}
                      <td className="py-2.5 px-3 font-mono">
                        <Link
                          to={`/asset-intelligence/etfs/${encodeURIComponent(item.symbol)}`}
                          onClick={(e) => {
                            if (compareMode) e.preventDefault();
                            else e.stopPropagation();
                          }}
                          className="font-semibold text-nm-blue hover:underline"
                        >
                          {item.symbol}
                        </Link>
                        <div className="text-[10px] text-nm-text-muted">{item.isin}</div>
                      </td>
                      <td className="py-2.5 px-3 max-w-[300px]">
                        <div className="font-medium text-nm-text-primary truncate">{item.name}</div>
                        <div className="text-[11px] text-nm-text-muted truncate">
                          Index: {item.underlyingBenchmark}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-nm-text-secondary whitespace-nowrap">{item.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="font-semibold text-nm-text-primary">
                          {item.marketPrice !== null ? `₹${item.marketPrice.toFixed(2)}` : '—'}
                        </div>
                        {item.changePercent !== null && (
                          <div className={item.changePercent >= 0 ? 'text-[10px] text-nm-green' : 'text-[10px] text-nm-red'}>
                            {item.changePercent > 0 ? '+' : ''}
                            {item.changePercent.toFixed(2)}%
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                        {item.officialNav !== null ? `₹${item.officialNav.toFixed(2)}` : '—'}
                        <div className="text-[10px] text-nm-text-muted">{item.officialNavDate ?? ''}</div>
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 text-right font-mono tabular-nums',
                          item.premiumDiscountPct === null
                            ? 'text-nm-text-muted'
                            : Math.abs(item.premiumDiscountPct) <= 0.35
                              ? 'text-nm-green'
                              : 'text-nm-amber'
                        )}
                      >
                        {item.premiumDiscountPct !== null
                          ? `${item.premiumDiscountPct > 0 ? '+' : ''}${item.premiumDiscountPct.toFixed(2)}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                        {item.volume !== null ? item.volume.toLocaleString('en-IN') : '—'}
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
