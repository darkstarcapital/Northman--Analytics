import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Coins,
  Globe,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  fetchGlobalMarketsOverview,
  fetchGlobalStockUniverse,
} from '../../hooks/useEquityData';
import { useTerminalData } from '../../hooks/useTerminalData';
import type {
  CurrencyDisplayPreference,
  GlobalMarketsOverviewResponse,
  GlobalRegionId,
  GlobalSortField,
  GlobalUniverseResponse,
} from '../../types/global';
import {
  formatCrores,
  formatIndianNumber,
  formatInternationalNumber,
  formatSignedPercent,
} from '../../utils/formatters';
import {
  formatCompactMarketCap,
  formatCurrencyAmount,
} from '../../utils/globalCalculations';
import { cn } from '../../utils/cn';
import { useSsrData } from '../../context/SsrDataContext';
import { DualCurrencyPrice } from '../ui/DualCurrencyPrice';
import { ChangeIndicator, FeedStatusLabel } from '../ui/StatusText';

type GlobalSubTab = 'us' | 'europe' | 'asia' | 'other' | 'directory';

const REGION_TABS: { id: GlobalSubTab; label: string }[] = [
  { id: 'us', label: 'US Markets' },
  { id: 'europe', label: 'European Markets' },
  { id: 'asia', label: 'Asian Markets' },
  { id: 'other', label: 'Other International' },
  { id: 'directory', label: 'Global Directory' },
];

export function GlobalMarketsSection() {
  const ssrData = useSsrData();
  const ssrOverview = ssrData?.path === '/markets' ? (ssrData.globalOverview ?? null) : null;
  const { workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;
  const currencyMode: CurrencyDisplayPreference = workspace.settings.currencyDisplay ?? 'both';

  const [tab, setTab] = useState<GlobalSubTab>('us');
  const [overview, setOverview] = useState<GlobalMarketsOverviewResponse | null>(ssrOverview);
  const [overviewLoading, setOverviewLoading] = useState(!ssrOverview);

  // Server-paginated Directory & Screener state
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [sectorFilter, setSectorFilter] = useState('All');
  const [securityTypeFilter, setSecurityTypeFilter] = useState<'All' | 'Ordinary Equity' | 'ADR'>('All');
  const [minMcapB, setMinMcapB] = useState('');
  const [maxPe, setMaxPe] = useState('');
  const [sortBy, setSortBy] = useState<GlobalSortField>('marketCap');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [universe, setUniverse] = useState<GlobalUniverseResponse | null>(null);
  const [universeLoading, setUniverseLoading] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const regionParam: GlobalRegionId | 'all' = tab === 'directory' ? 'all' : tab;
    const controller = new AbortController();
    setOverviewLoading(true);
    fetchGlobalMarketsOverview(regionParam, controller.signal)
      .then((res) => setOverview(res))
      .catch(() => {})
      .finally(() => setOverviewLoading(false));
    return () => controller.abort();
  }, [tab]);

  useEffect(() => {
    const controller = new AbortController();
    setUniverseLoading(true);
    const regionParam: GlobalRegionId | 'all' = tab === 'directory' ? 'all' : tab;
    fetchGlobalStockUniverse(
      {
        q: debouncedQ || undefined,
        region: regionParam,
        sector: sectorFilter !== 'All' ? sectorFilter : undefined,
        securityType: securityTypeFilter,
        minMarketCapB: minMcapB ? Number(minMcapB) : undefined,
        maxPe: maxPe ? Number(maxPe) : undefined,
        sortBy,
        sortDir,
        page,
        pageSize: 25,
      },
      controller.signal
    )
      .then((res) => setUniverse(res))
      .catch(() => {})
      .finally(() => setUniverseLoading(false));
    return () => controller.abort();
  }, [tab, debouncedQ, sectorFilter, securityTypeFilter, minMcapB, maxPe, sortBy, sortDir, page]);

  const toggleSort = (col: GlobalSortField) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'symbol' || col === 'name' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const SortIcon = ({ col }: { col: GlobalSortField }) => {
    if (sortBy !== col) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-nm-blue" />
    ) : (
      <ArrowDown className="h-3 w-3 text-nm-blue" />
    );
  };

  const usdInr = overview?.fxSnapshot?.usdInr ?? universe?.fxSnapshot?.usdInr ?? null;
  const activeGlobalFilters =
    (sectorFilter !== 'All' ? 1 : 0) +
    (securityTypeFilter !== 'All' ? 1 : 0) +
    (minMcapB ? 1 : 0) +
    (maxPe ? 1 : 0);

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Live FX Rate Strip & Currency Display Preference Control */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1.5 font-semibold text-nm-text-primary">
            <Coins className="h-4 w-4 text-nm-blue" />
            <span>FX Reference:</span>
          </div>
          {usdInr ? (
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1 sm:gap-2 font-mono tabular-nums">
              <div className="flex items-center gap-2">
                <span className="text-nm-text-primary font-semibold">
                  1 USD = ₹{usdInr.rate.toFixed(2)}
                </span>
                {usdInr.changePercent !== null && (
                  <span className={usdInr.changePercent >= 0 ? 'text-nm-amber' : 'text-nm-green'}>
                    ({formatSignedPercent(usdInr.changePercent)})
                  </span>
                )}
              </div>
              <span className="text-[11px] text-nm-text-muted">
                <span className="hidden sm:inline">· </span>
                {usdInr.source} · {usdInr.delayNote}
              </span>
            </div>
          ) : (
            <span className="text-nm-text-muted font-mono">
              USD/INR FX feed loading or unavailable
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-nm-text-muted">Display:</span>
          <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5 text-[11px]">
            {(
              [
                { id: 'both', label: 'Original + INR' },
                { id: 'original', label: 'Original Only' },
                { id: 'inr', label: 'INR Primary' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => workspace.updateSettings({ currencyDisplay: opt.id })}
                className={cn(
                  'rounded px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap',
                  currencyMode === opt.id
                    ? 'bg-nm-bg-elevated text-nm-blue'
                    : 'text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Regional Navigation Tabs */}
      <div className="flex items-center gap-4 md:gap-2 overflow-x-auto no-scrollbar border-b border-nm-border-subtle md:pb-2">
        {REGION_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setPage(1);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 border-b-2 md:border-b md:rounded-md md:border px-0.5 md:px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
              tab === t.id
                ? 'border-nm-blue md:border-nm-blue/50 md:bg-nm-bg-elevated text-nm-blue'
                : 'border-transparent md:border-nm-border-subtle md:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            <Globe className="h-3.5 w-3.5 shrink-0 hidden md:inline" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Regional Benchmark Indices — Compact Rows on Mobile (< md) */}
      <section className="md:hidden">
        {overviewLoading && !overview ? (
          <div className="h-44 rounded-lg border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        ) : (
          <div className="divide-y divide-nm-border-subtle overflow-hidden rounded-lg border border-nm-border-subtle bg-nm-bg-card">
            {(overview?.benchmarks ?? []).map((bm) => (
              <Link
                key={`mob-${bm.id}`}
                to={`/global/indices/${encodeURIComponent(bm.id)}`}
                className="flex min-h-[54px] items-center justify-between gap-3 px-3.5 py-2.5 active:bg-nm-bg-elevated transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-nm-text-primary truncate">
                      {bm.symbol}
                    </span>
                    <span className="font-mono text-[10px] text-nm-text-muted">{bm.currency}</span>
                  </div>
                  <div className="truncate text-[11px] text-nm-text-muted">
                    {bm.name} ·{' '}
                    <span className={bm.marketOpen ? 'text-nm-green' : 'text-nm-text-muted'}>
                      {bm.sessionLabel}
                    </span>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-[13.5px] font-semibold text-nm-text-primary">
                    {bm.value !== null
                      ? numFmt === 'indian'
                        ? formatIndianNumber(bm.value, 2)
                        : formatInternationalNumber(bm.value, 2)
                      : 'Unavailable'}
                  </div>
                  {bm.changePercent !== null && (
                    <div className="flex justify-end">
                      <ChangeIndicator
                        percent={bm.changePercent}
                        absText={bm.changeAbs !== null ? bm.changeAbs.toFixed(2) : undefined}
                        size="xs"
                      />
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Regional Benchmark Indices Grid (Desktop >= md, preserved) */}
      <section className="hidden md:grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 md:gap-4">
        {overviewLoading && !overview ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-28 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
          ))
        ) : (
          (overview?.benchmarks ?? []).map((bm) => (
            <Link
              key={bm.id}
              to={`/global/indices/${encodeURIComponent(bm.id)}`}
              className="group block rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4 space-y-2 transition-colors hover:border-nm-blue/55 hover:bg-nm-bg-elevated/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-blue"
            >
              <div className="flex items-center justify-between text-[11px] text-nm-text-muted">
                <span className="truncate">{bm.country} · {bm.currency}</span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <span className={bm.marketOpen ? 'text-nm-green' : 'text-nm-text-muted'}>
                    {bm.sessionLabel}
                  </span>
                  <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 text-nm-blue transition-opacity" aria-hidden="true" />
                </span>
              </div>
              <div className="text-sm font-semibold text-nm-text-primary group-hover:text-nm-blue transition-colors">
                {bm.symbol}
              </div>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="font-mono text-lg font-semibold tabular-nums text-nm-text-primary">
                    {bm.value !== null
                      ? numFmt === 'indian'
                        ? formatIndianNumber(bm.value, 2)
                        : formatInternationalNumber(bm.value, 2)
                      : 'Unavailable'}
                  </div>
                  <div className="font-mono text-[10px] text-nm-text-muted">{bm.name}</div>
                </div>
                {bm.changePercent !== null && (
                  <ChangeIndicator
                    percent={bm.changePercent}
                    absText={bm.changeAbs !== null ? bm.changeAbs.toFixed(2) : undefined}
                    size="xs"
                  />
                )}
              </div>
            </Link>
          ))
        )}
      </section>

      {/* Movers Snapshot Strip (Featured Region) */}
      {overview && (overview.topGainers.length > 0 || overview.topLosers.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.05em] text-nm-green">
                Regional Top Gainers
              </h3>
              <span className="text-[11px] text-nm-text-muted">Dual-Currency Quote</span>
            </div>
            <div className="divide-y divide-nm-border-subtle">
              {overview.topGainers.slice(0, 5).map((s) => (
                <Link
                  key={`g-${s.symbol}`}
                  to={`/global/stocks/${encodeURIComponent(s.symbol)}`}
                  className="flex items-center justify-between gap-2 py-2 hover:bg-nm-bg-elevated/60 px-1.5 rounded text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-nm-text-primary">{s.displayTicker}</span>
                    <span className="ml-2 text-nm-text-secondary truncate">{s.name}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <DualCurrencyPrice
                      amount={s.price}
                      currency={s.currency}
                      amountInr={s.priceInr}
                      displayMode={currencyMode}
                      numberFormat={numFmt}
                      size="sm"
                    />
                    <span className="font-mono text-xs text-nm-green w-16 text-right">
                      {s.changePercent !== null ? formatSignedPercent(s.changePercent) : '—'}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.05em] text-nm-red">
                Regional Decliners
              </h3>
              <span className="text-[11px] text-nm-text-muted">Dual-Currency Quote</span>
            </div>
            <div className="divide-y divide-nm-border-subtle">
              {overview.topLosers.slice(0, 5).map((s) => (
                <Link
                  key={`l-${s.symbol}`}
                  to={`/global/stocks/${encodeURIComponent(s.symbol)}`}
                  className="flex items-center justify-between gap-2 py-2 hover:bg-nm-bg-elevated/60 px-1.5 rounded text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-nm-text-primary">{s.displayTicker}</span>
                    <span className="ml-2 text-nm-text-secondary truncate">{s.name}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <DualCurrencyPrice
                      amount={s.price}
                      currency={s.currency}
                      amountInr={s.priceInr}
                      displayMode={currencyMode}
                      numberFormat={numFmt}
                      size="sm"
                    />
                    <span className="font-mono text-xs text-nm-red w-16 text-right">
                      {s.changePercent !== null ? formatSignedPercent(s.changePercent) : '—'}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Global Equity Directory & Fundamental Screener */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between border-b border-nm-border-subtle pb-3">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary">
              {tab === 'directory'
                ? 'Global Equity Universe'
                : `${REGION_TABS.find((r) => r.id === tab)?.label} Equity Directory`}
              {universe ? ` (${formatInternationalNumber(universe.totalMatching, 0)} matching)` : ''}
            </h2>
            <p className="text-[11px] text-nm-text-muted">
              Covers SEC-registered US ordinary equities, ADRs, European, Asian &amp; Canadian leaders with indicative INR conversion.
            </p>
          </div>
          {universe && (
            <FeedStatusLabel
              status={universe.fxSnapshot.usdInr?.status === 'stale' ? 'snapshot' : 'delayed'}
              compact
            />
          )}
        </div>

        {/* Search & Filters (secondary filters collapsible on mobile < md) */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 md:hidden">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nm-text-muted" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search ticker, name or CIK..."
                aria-label="Search global equities"
                className="h-11 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-3 text-base text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              aria-expanded={filtersExpanded}
              className={cn(
                'inline-flex h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
                filtersExpanded || activeGlobalFilters > 0
                  ? 'border-nm-blue/50 bg-nm-bg-elevated text-nm-blue'
                  : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary'
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters{activeGlobalFilters > 0 ? ` (${activeGlobalFilters})` : ''}</span>
            </button>
          </div>

          <div
            className={cn(
              'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5',
              filtersExpanded ? 'grid' : 'hidden md:grid'
            )}
          >
            <div className="hidden md:block relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nm-text-muted" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search ticker (AAPL, NVDA, ASML.AS), name or SEC CIK..."
                aria-label="Search global equities"
                className="h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-3 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
              />
            </div>

            <select
              value={sectorFilter}
              onChange={(e) => {
                setSectorFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by sector"
              className="h-10 md:h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
            >
              <option value="All">All Sectors</option>
              {(universe?.facets.sectors ?? []).map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <select
              value={securityTypeFilter}
              onChange={(e) => {
                setSecurityTypeFilter(e.target.value as typeof securityTypeFilter);
                setPage(1);
              }}
              aria-label="Filter by listing type"
              className="h-10 md:h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
            >
              <option value="All">Ordinary + ADR</option>
              <option value="Ordinary Equity">Ordinary Equity Only</option>
              <option value="ADR">ADR Only</option>
            </select>

            <div className="flex gap-2">
              <input
                type="number"
                value={minMcapB}
                onChange={(e) => {
                  setMinMcapB(e.target.value);
                  setPage(1);
                }}
                placeholder="Min MCap ($B)"
                className="h-10 md:h-9 w-1/2 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
              />
              <input
                type="number"
                value={maxPe}
                onChange={(e) => {
                  setMaxPe(e.target.value);
                  setPage(1);
                }}
                placeholder="Max P/E"
                className="h-10 md:h-9 w-1/2 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Results */}
        {universeLoading && !universe ? (
          <div className="h-64 rounded border border-nm-border-subtle bg-nm-bg-secondary animate-pulse" />
        ) : !universe || universe.items.length === 0 ? (
          <div className="py-10 text-center text-xs text-nm-text-muted">
            No global equities matched those filters.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-nm-border-subtle md:hidden">
              {universe.items.map((item) => (
                <Link
                  key={item.id}
                  to={`/global/stocks/${encodeURIComponent(item.symbol)}`}
                  className="block py-3 hover:bg-nm-bg-elevated/60 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-nm-blue">
                        <span>{item.displayTicker}</span>
                        <span className="text-nm-text-muted font-normal">
                          · {item.exchange} · {item.currency}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-nm-text-primary truncate">{item.name}</div>
                    </div>
                    <DualCurrencyPrice
                      amount={item.price}
                      currency={item.currency}
                      amountInr={item.priceInr}
                      displayMode={currencyMode}
                      numberFormat={numFmt}
                      size="sm"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-nm-text-muted">
                    <span>MCap {formatCompactMarketCap(item.marketCap, item.currency, numFmt)}</span>
                    <span
                      className={
                        item.changePercent === null
                          ? 'text-nm-text-muted'
                          : item.changePercent >= 0
                            ? 'text-nm-green'
                            : 'text-nm-red'
                      }
                    >
                      {item.changePercent !== null ? formatSignedPercent(item.changePercent) : '—'}
                    </span>
                  </div>
                </Link>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                    <th className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('symbol')}
                        className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                      >
                        <span>Symbol / Name</span>
                        <SortIcon col="symbol" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3">Exchange · Country</th>
                    <th className="py-2.5 px-3">Sector</th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('price')}
                        className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                      >
                        <span>Price (Native / INR)</span>
                        <SortIcon col="price" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('changePercent')}
                        className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                      >
                        <span>1D %</span>
                        <SortIcon col="changePercent" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('marketCap')}
                        className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                      >
                        <span>Market Cap</span>
                        <SortIcon col="marketCap" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('pe')}
                        className="inline-flex items-center gap-1 hover:text-nm-text-primary cursor-pointer"
                      >
                        <span>P/E</span>
                        <SortIcon col="pe" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {universe.items.map((item) => (
                    <tr key={item.id} className="hover:bg-nm-bg-elevated/70 transition-colors">
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <Link
                          to={`/global/stocks/${encodeURIComponent(item.symbol)}`}
                          className="block group"
                        >
                          <div className="flex items-center gap-1.5 font-mono font-semibold text-nm-blue group-hover:underline">
                            <span>{item.displayTicker}</span>
                            {item.securityType === 'ADR' && (
                              <span className="text-[10px] font-normal text-nm-amber">ADR</span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-nm-text-primary">{item.name}</div>
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 text-nm-text-secondary">
                        <div>{item.exchange}</div>
                        <div className="text-[11px] text-nm-text-muted">
                          {item.country} · {item.currency}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-nm-text-secondary max-w-[180px] truncate">
                        {item.sector}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <DualCurrencyPrice
                          amount={item.price}
                          currency={item.currency}
                          amountInr={item.priceInr}
                          displayMode={currencyMode}
                          numberFormat={numFmt}
                          size="sm"
                        />
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 text-right font-mono tabular-nums',
                          item.changePercent === null
                            ? 'text-nm-text-muted'
                            : item.changePercent >= 0
                              ? 'text-nm-green'
                              : 'text-nm-red'
                        )}
                      >
                        {item.changePercent !== null ? formatSignedPercent(item.changePercent) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="text-nm-text-primary">
                          {formatCompactMarketCap(item.marketCap, item.currency, numFmt)}
                        </div>
                        {currencyMode !== 'original' && item.marketCapInrCr !== null && (
                          <div className="text-[10px] text-nm-text-muted">
                            ≈ {formatCrores(item.marketCapInrCr, numFmt)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                        {item.pe !== null ? `${item.pe.toFixed(1)}x` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-nm-border-subtle pt-3 text-xs text-nm-text-muted">
              <span className="font-mono tabular-nums">
                Page {universe.page} of {universe.totalPages} · {formatInternationalNumber(universe.totalInUniverse, 0)} global securities indexed
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  disabled={page >= universe.totalPages}
                  onClick={() => setPage((p) => Math.min(universe.totalPages, p + 1))}
                  className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
