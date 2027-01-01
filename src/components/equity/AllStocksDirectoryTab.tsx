import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { fetchStockUniverse } from '../../hooks/useEquityData';
import { useTerminalData } from '../../hooks/useTerminalData';
import { isQuoteNewerOrEqual, mapFreshnessToFeedStatus } from '../../lib/liveQuotePipeline';
import type {
  StockSortField,
  StockUniverseQuery,
  StockUniverseResponse,
} from '../../types/equity';
import {
  formatCrores,
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedPercent,
} from '../../utils/formatters';
import { cn } from '../../utils/cn';

interface AllStocksDirectoryTabProps {
  numberFormat: 'indian' | 'international';
  initialQuery?: Partial<StockUniverseQuery>;
}

const DEFAULT_QUERY: StockUniverseQuery = {
  q: '',
  exchange: 'All',
  segment: 'All',
  macroSector: 'All',
  sector: 'All',
  industry: 'All',
  mcapCategory: 'All',
  movement: 'All',
  status: 'ActiveOnly',
  sortBy: 'marketCapCr',
  sortDir: 'desc',
  page: 1,
  pageSize: 50,
};

export function AllStocksDirectoryTab({
  numberFormat,
  initialQuery,
}: AllStocksDirectoryTabProps) {
  const { getLiveQuote, marketOpenIndia } = useTerminalData();
  const [query, setQuery] = useState<StockUniverseQuery>({
    ...DEFAULT_QUERY,
    ...initialQuery,
  });
  const [searchDraft, setSearchDraft] = useState(initialQuery?.q ?? '');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [data, setData] = useState<StockUniverseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery((prev) =>
        prev.q === searchDraft ? prev : { ...prev, q: searchDraft, page: 1 }
      );
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchStockUniverse(query, controller.signal)
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setError('Failed to query Indian equity directory.');
      })
      .finally(() => {
        setLoading(false);
      });
    return () => controller.abort();
  }, [query]);

  const displayItems = useMemo(() => {
    const items = data?.items ?? [];
    if (items.length === 0) return items;
    let changed = false;
    const next = items.map((item) => {
      const tick = getLiveQuote({
        isin: item.isin,
        symbol: item.nseSymbol ?? item.primarySymbol,
      });
      if (!tick || !isQuoteNewerOrEqual(item.quoteUpdatedAt, tick)) return item;
      if (
        tick.price === item.price &&
        (tick.changePercent ?? item.changePercent) === item.changePercent
      ) {
        return item;
      }
      changed = true;
      return {
        ...item,
        price: tick.price,
        previousClose: tick.previousClose ?? item.previousClose,
        changeAbs: tick.changeAbs ?? item.changeAbs,
        changePercent: tick.changePercent ?? item.changePercent,
        quoteUpdatedAt: tick.sourceTimestamp ?? item.quoteUpdatedAt,
        quoteStatus: mapFreshnessToFeedStatus(tick.freshness, marketOpenIndia),
      };
    });
    return changed ? next : items;
  }, [data?.items, getLiveQuote, marketOpenIndia]);

  const fmtNum = (val: number, d = 0) =>
    numberFormat === 'indian' ? formatIndianNumber(val, d) : formatInternationalNumber(val, d);

  const toggleSort = (field: StockSortField) => {
    setQuery((prev) => ({
      ...prev,
      sortBy: field,
      sortDir: prev.sortBy === field && prev.sortDir === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  };

  const SortHeader = ({
    label,
    field,
    align = 'left',
  }: {
    label: string;
    field: StockSortField;
    align?: 'left' | 'right';
  }) => {
    const active = query.sortBy === field;
    return (
      <button
        type="button"
        onClick={() => toggleSort(field)}
        className={cn(
          'inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.05em] cursor-pointer hover:text-nm-text-primary',
          active ? 'text-nm-green' : 'text-nm-text-muted',
          align === 'right' && 'justify-end'
        )}
      >
        <span>{label}</span>
        {active ? (
          query.sortDir === 'asc' ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-50" />
        )}
      </button>
    );
  };

  const resetFilters = () => {
    setSearchDraft('');
    setQuery(DEFAULT_QUERY);
  };

  const activeFilterCount =
    (query.exchange && query.exchange !== 'All' ? 1 : 0) +
    (query.segment && query.segment !== 'All' ? 1 : 0) +
    (query.movement && query.movement !== 'All' ? 1 : 0) +
    (query.macroSector && query.macroSector !== 'All' ? 1 : 0) +
    (query.industry && query.industry !== 'All' ? 1 : 0) +
    (query.mcapCategory && query.mcapCategory !== 'All' ? 1 : 0) +
    (query.maxPe !== undefined ? 1 : 0) +
    (query.maxPb !== undefined ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* Directory Header Stats */}
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-nm-text-muted">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span className="text-nm-text-primary font-semibold">
              {fmtNum(data.totalMatching)} matching
            </span>
            <span aria-hidden="true">·</span>
            <span>{fmtNum(data.totalInUniverse)} total Indian equities</span>
            <span aria-hidden="true">·</span>
            <span>NSE {fmtNum(data.nseCount)}</span>
            <span aria-hidden="true">·</span>
            <span>BSE {fmtNum(data.bseCount)}</span>
            <span aria-hidden="true">·</span>
            <span>SME {fmtNum(data.smeCount)}</span>
          </div>
          <span className="text-[11px] text-nm-text-muted">
            On-demand batch price enrichment for active page
          </span>
        </div>
      )}

      {/* Search & Filter Controls */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4 space-y-3">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-nm-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search any NSE/BSE company, ticker (RELIANCE), BSE code (500325), or ISIN (INE002A01018)..."
              aria-label="Search Indian equity universe"
              className="h-11 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-green focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Desktop inline primary selects (>= md) */}
            <select
              aria-label="Exchange filter"
              value={query.exchange ?? 'All'}
              onChange={(e) =>
                setQuery((p) => ({
                  ...p,
                  exchange: e.target.value as StockUniverseQuery['exchange'],
                  page: 1,
                }))
              }
              className="hidden md:block h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
            >
              <option value="All">All Exchanges</option>
              <option value="NSE">NSE Listed</option>
              <option value="BSE">BSE Listed</option>
              <option value="Both">Dual (NSE + BSE)</option>
            </select>

            <select
              aria-label="Market segment filter"
              value={query.segment ?? 'All'}
              onChange={(e) =>
                setQuery((p) => ({
                  ...p,
                  segment: e.target.value as StockUniverseQuery['segment'],
                  page: 1,
                }))
              }
              className="hidden md:block h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
            >
              <option value="All">Mainboard &amp; SME</option>
              <option value="Mainboard">Mainboard Only</option>
              <option value="SME">SME Emerge / BSE SME</option>
            </select>

            <select
              aria-label="Movement filter"
              value={query.movement ?? 'All'}
              onChange={(e) =>
                setQuery((p) => ({
                  ...p,
                  movement: e.target.value as StockUniverseQuery['movement'],
                  page: 1,
                }))
              }
              className="hidden md:block h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
            >
              <option value="All">All Movers</option>
              <option value="Gainers">Gainers Only</option>
              <option value="Losers">Losers Only</option>
            </select>

            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              aria-expanded={filtersExpanded}
              className={cn(
                'flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md border px-3 h-11 md:h-9 text-xs font-medium cursor-pointer whitespace-nowrap',
                filtersExpanded || activeFilterCount > 0
                  ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                  : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>
                <span className="md:hidden">Filters</span>
                <span className="hidden md:inline">Screener Filters</span>
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={resetFilters}
              aria-label="Reset filters"
              className="inline-flex items-center justify-center gap-1 rounded-md border border-nm-border bg-nm-bg-secondary px-3 md:px-2.5 h-11 md:h-9 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {filtersExpanded && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-nm-border-subtle">
            {/* Mobile progressive-disclosure primary selects (< md) */}
            <label className="md:hidden space-y-1 text-[11px] text-nm-text-muted">
              <span>Exchange</span>
              <select
                value={query.exchange ?? 'All'}
                onChange={(e) =>
                  setQuery((p) => ({
                    ...p,
                    exchange: e.target.value as StockUniverseQuery['exchange'],
                    page: 1,
                  }))
                }
                className="h-10 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              >
                <option value="All">All Exchanges</option>
                <option value="NSE">NSE Listed</option>
                <option value="BSE">BSE Listed</option>
                <option value="Both">Dual (NSE + BSE)</option>
              </select>
            </label>

            <label className="md:hidden space-y-1 text-[11px] text-nm-text-muted">
              <span>Market Segment</span>
              <select
                value={query.segment ?? 'All'}
                onChange={(e) =>
                  setQuery((p) => ({
                    ...p,
                    segment: e.target.value as StockUniverseQuery['segment'],
                    page: 1,
                  }))
                }
                className="h-10 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              >
                <option value="All">Mainboard &amp; SME</option>
                <option value="Mainboard">Mainboard Only</option>
                <option value="SME">SME Emerge / BSE SME</option>
              </select>
            </label>

            <label className="md:hidden space-y-1 text-[11px] text-nm-text-muted">
              <span>Movement</span>
              <select
                value={query.movement ?? 'All'}
                onChange={(e) =>
                  setQuery((p) => ({
                    ...p,
                    movement: e.target.value as StockUniverseQuery['movement'],
                    page: 1,
                  }))
                }
                className="h-10 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              >
                <option value="All">All Movers</option>
                <option value="Gainers">Gainers Only</option>
                <option value="Losers">Losers Only</option>
              </select>
            </label>

            <label className="space-y-1 text-[11px] text-nm-text-muted">
              <span>Macro Sector</span>
              <select
                value={query.macroSector ?? 'All'}
                onChange={(e) =>
                  setQuery((p) => ({
                    ...p,
                    macroSector: e.target.value,
                    sector: 'All',
                    industry: 'All',
                    page: 1,
                  }))
                }
                className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              >
                <option value="All">All Macro Sectors</option>
                {(data?.facets.macroSectors ?? []).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-[11px] text-nm-text-muted">
              <span>Industry</span>
              <select
                value={query.industry ?? 'All'}
                onChange={(e) =>
                  setQuery((p) => ({ ...p, industry: e.target.value, page: 1 }))
                }
                className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              >
                <option value="All">All Industries</option>
                {(data?.facets.industries ?? []).map((ind) => (
                  <option key={ind} value={ind}>{ind}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-[11px] text-nm-text-muted">
              <span>Market Cap Tier</span>
              <select
                value={query.mcapCategory ?? 'All'}
                onChange={(e) =>
                  setQuery((p) => ({
                    ...p,
                    mcapCategory: e.target.value as StockUniverseQuery['mcapCategory'],
                    page: 1,
                  }))
                }
                className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
              >
                <option value="All">All Caps</option>
                <option value="Large Cap">Large Cap (&ge; ₹20,000 Cr)</option>
                <option value="Mid Cap">Mid Cap (₹5,000–20,000 Cr)</option>
                <option value="Small Cap">Small Cap (₹500–5,000 Cr)</option>
                <option value="Micro Cap">Micro Cap (&lt; ₹500 Cr)</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[11px] text-nm-text-muted">
                <span>Max P/E (x)</span>
                <input
                  type="number"
                  placeholder="e.g. 25"
                  value={query.maxPe ?? ''}
                  onChange={(e) =>
                    setQuery((p) => ({
                      ...p,
                      maxPe: e.target.value ? Number(e.target.value) : undefined,
                      page: 1,
                    }))
                  }
                  className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                />
              </label>
              <label className="space-y-1 text-[11px] text-nm-text-muted">
                <span>Max P/B (x)</span>
                <input
                  type="number"
                  placeholder="e.g. 4"
                  value={query.maxPb ?? ''}
                  onChange={(e) =>
                    setQuery((p) => ({
                      ...p,
                      maxPb: e.target.value ? Number(e.target.value) : undefined,
                      page: 1,
                    }))
                  }
                  className="h-9 w-full rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Results Area */}
      {error ? (
        <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 text-xs text-nm-red">
          {error}
        </div>
      ) : loading && !data ? (
        <div className="h-72 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      ) : data && data.items.length === 0 ? (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-8 text-center space-y-2">
          <div className="text-sm font-medium text-nm-text-primary">No equities match your filters</div>
          <p className="text-xs text-nm-text-muted">
            Try clearing exchange, SME, or valuation bounds, or search by NSE symbol, BSE scrip code, or ISIN.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card List (< md) */}
          <div className="md:hidden space-y-2.5">
            {displayItems.map((item) => {
              const pct = item.changePercent;
              return (
                <Link
                  key={`mob-${item.isin}`}
                  to={`/stocks/${encodeURIComponent(item.primarySymbol)}`}
                  className="block rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2 hover:bg-nm-bg-elevated"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-nm-text-primary">
                          {item.primarySymbol}
                        </span>
                        <span className="font-mono text-[10px] text-nm-text-muted">
                          {item.exchanges === 'Both' ? 'NSE·BSE' : item.exchanges}
                          {item.marketSegment === 'SME' ? ' · SME' : ''}
                        </span>
                      </div>
                      <div className="truncate text-xs text-nm-text-secondary">{item.name}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-sm font-semibold text-nm-text-primary">
                        {item.price !== null ? formatINR(item.price, 2, numberFormat) : 'Unquoted'}
                      </div>
                      <div
                        className={cn(
                          'text-xs',
                          pct === null
                            ? 'text-nm-text-muted'
                            : pct >= 0
                              ? 'text-nm-green'
                              : 'text-nm-red'
                        )}
                      >
                        {pct !== null ? formatSignedPercent(pct) : '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-nm-border-subtle pt-2 text-[11px] text-nm-text-muted font-mono">
                    <span className="truncate max-w-[55%]">{item.industry}</span>
                    <span>
                      MCap {item.marketCapCr !== null ? formatCrores(item.marketCapCr, numberFormat) : '—'}
                      {' · '}P/E {item.pe !== null ? `${item.pe.toFixed(1)}x` : '—'}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Desktop Institutional Data Grid (>= md) */}
          <div className="hidden md:block rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary">
                  <th className="py-2.5 px-3"><SortHeader label="Symbol / Company" field="primarySymbol" /></th>
                  <th className="py-2.5 px-3"><SortHeader label="Exchange" field="exchange" /></th>
                  <th className="py-2.5 px-3"><SortHeader label="Industry" field="industry" /></th>
                  <th className="py-2.5 px-3 text-right"><SortHeader label="Price" field="price" align="right" /></th>
                  <th className="py-2.5 px-3 text-right"><SortHeader label="1D %" field="changePercent" align="right" /></th>
                  <th className="py-2.5 px-3 text-right"><SortHeader label="Market Cap" field="marketCapCr" align="right" /></th>
                  <th className="py-2.5 px-3 text-right"><SortHeader label="P/E" field="pe" align="right" /></th>
                  <th className="py-2.5 px-3 text-right"><SortHeader label="P/B" field="pb" align="right" /></th>
                  <th className="py-2.5 px-3 text-right text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">52W Range</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle text-xs">
                {displayItems.map((item) => {
                  const pct = item.changePercent;
                  return (
                    <tr key={item.isin} className="hover:bg-nm-bg-elevated/70 transition-colors">
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <Link
                          to={`/stocks/${encodeURIComponent(item.primarySymbol)}`}
                          className="group block"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-nm-text-primary group-hover:text-nm-green">
                              {item.primarySymbol}
                            </span>
                            {item.marketSegment === 'SME' && (
                              <span className="text-[10px] font-mono text-nm-amber">SME</span>
                            )}
                            {item.listingStatus === 'Surveillance' && (
                              <span className="text-[10px] font-mono text-nm-red">ASM/Z</span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-nm-text-secondary">{item.name}</div>
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-nm-text-secondary whitespace-nowrap">
                        {item.exchanges === 'Both' ? 'NSE · BSE' : item.exchanges}
                        {item.bseCode ? ` (${item.bseCode})` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-nm-text-secondary max-w-[200px] truncate">
                        <Link
                          to={`/markets/industries/${encodeURIComponent(item.industrySlug)}`}
                          className="hover:text-nm-blue"
                        >
                          {item.industry}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary whitespace-nowrap">
                        {item.price !== null ? formatINR(item.price, 2, numberFormat) : '—'}
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap',
                          pct === null
                            ? 'text-nm-text-muted'
                            : pct >= 0
                              ? 'text-nm-green'
                              : 'text-nm-red'
                        )}
                      >
                        {pct !== null ? formatSignedPercent(pct) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary whitespace-nowrap">
                        {item.marketCapCr !== null ? formatCrores(item.marketCapCr, numberFormat) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                        {item.pe !== null ? `${item.pe.toFixed(1)}x` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                        {item.pb !== null ? `${item.pb.toFixed(1)}x` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-nm-text-muted whitespace-nowrap">
                        {item.week52Low !== null && item.week52High !== null
                          ? `${formatIndianNumber(item.week52Low, 0)} – ${formatIndianNumber(item.week52High, 0)}`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Pagination Bar */}
      {data && data.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-nm-border-subtle bg-nm-bg-card px-4 py-2.5 text-xs">
          <span className="font-mono tabular-nums text-nm-text-muted">
            Page {data.page} of {fmtNum(data.totalPages)} · Showing {data.items.length} equities
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={data.page <= 1 || loading}
              onClick={() => setQuery((p) => ({ ...p, page: Math.max(1, (p.page ?? 1) - 1) }))}
              className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-3 h-9 md:h-7 text-xs text-nm-text-primary disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={data.page >= data.totalPages || loading}
              onClick={() =>
                setQuery((p) => ({ ...p, page: Math.min(data.totalPages, (p.page ?? 1) + 1) }))
              }
              className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-3 h-9 md:h-7 text-xs text-nm-text-primary disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
