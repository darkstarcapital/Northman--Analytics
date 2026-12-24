import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Clock,
  Globe,
  Layers,
  Search,
  TrendingUp,
} from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import {
  fetchUnifiedResearchSearch,
  type UnifiedResearchSearchItem,
} from '../hooks/useEquityData';
import { formatCrores, formatINR, formatSignedPercent } from '../utils/formatters';
import { formatCurrencyAmount } from '../utils/globalCalculations';
import { StockResearchProfileView } from '../components/equity/StockResearchProfileView';
import { GlobalStockResearchProfileView } from '../components/equity/GlobalStockResearchProfileView';
import type { Constituent } from '../types/terminal';
import { cn } from '../utils/cn';

type ResearchMarketFilter = 'all' | 'india' | 'us' | 'other-intl';

interface RecentCompanyEntry {
  symbol: string;
  name: string;
  market: 'india' | 'global';
  exchange?: string;
  viewedAt: number;
}

const RECENT_STORAGE_KEY = 'northman_recent_companies_v1';
const MAX_RECENT = 8;

const MARKET_FILTERS: { id: ResearchMarketFilter; label: string }[] = [
  { id: 'all', label: 'All Markets' },
  { id: 'india', label: 'India' },
  { id: 'us', label: 'United States' },
  { id: 'other-intl', label: 'Other International' },
];

const GLOBAL_REFERENCE_LISTINGS = [
  { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', country: 'US' },
  { symbol: 'MSFT', name: 'Microsoft Corp.', exchange: 'NASDAQ', country: 'US' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ', country: 'US' },
  { symbol: 'NVDA', name: 'NVIDIA Corp.', exchange: 'NASDAQ', country: 'US' },
  { symbol: 'ASML.AS', name: 'ASML Holding NV', exchange: 'EURONEXT', country: 'NL' },
  { symbol: 'TSM', name: 'Taiwan Semiconductor', exchange: 'NYSE', country: 'TW' },
];

function readRecentCompanies(): RecentCompanyEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentCompanyEntry =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.symbol === 'string' &&
          (item.market === 'india' || item.market === 'global')
      )
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function saveRecentCompany(entry: Omit<RecentCompanyEntry, 'viewedAt'>): RecentCompanyEntry[] {
  const prev = readRecentCompanies().filter(
    (c) => !(c.symbol.toUpperCase() === entry.symbol.toUpperCase() && c.market === entry.market)
  );
  const next: RecentCompanyEntry[] = [{ ...entry, viewedAt: Date.now() }, ...prev].slice(
    0,
    MAX_RECENT
  );
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function CompanyResearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { allConstituents, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const urlSymbol = searchParams.get('symbol')?.trim() || null;
  const urlMarket = searchParams.get('market');

  const [marketFilter, setMarketFilter] = useState<ResearchMarketFilter>(() => {
    if (urlMarket === 'global') return 'all';
    if (urlMarket === 'india') return 'india';
    return 'all';
  });
  const [exchangeFilter, setExchangeFilter] = useState('All');
  const [industryFilter, setIndustryFilter] = useState('All');

  const [selectedMarket, setSelectedMarket] = useState<'india' | 'global'>(() =>
    urlMarket === 'global' ? 'global' : 'india'
  );
  // Neutral default: show discovery view when no ?symbol= query parameter is supplied
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(() => urlSymbol);

  const [recentCompanies, setRecentCompanies] = useState<RecentCompanyEntry[]>(() =>
    readRecentCompanies()
  );

  const [searchText, setSearchText] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [results, setResults] = useState<UnifiedResearchSearchItem[]>([]);
  const [exchangeFacets, setExchangeFacets] = useState<string[]>([]);
  const [industryFacets, setIndustryFacets] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  // Deduplicated Indian constituents sorted by Market Cap for neutral discovery
  const uniqueIndiaConstituents = useMemo<Constituent[]>(() => {
    const seen = new Map<string, Constituent>();
    for (const c of allConstituents) {
      const key = c.symbol.toUpperCase();
      if (!seen.has(key)) seen.set(key, c);
    }
    return Array.from(seen.values());
  }, [allConstituents]);

  const topByMarketCap = useMemo(
    () =>
      [...uniqueIndiaConstituents]
        .sort((a, b) => (b.marketCapCr || 0) - (a.marketCapCr || 0))
        .slice(0, 12),
    [uniqueIndiaConstituents]
  );

  const sectorGroups = useMemo(() => {
    const map = new Map<string, Constituent[]>();
    for (const c of uniqueIndiaConstituents) {
      const groupName = c.sector || 'Other';
      const arr = map.get(groupName) ?? [];
      arr.push(c);
      map.set(groupName, arr);
    }
    return Array.from(map.entries())
      .map(([sector, items]) => ({
        sector,
        items: items.sort((a, b) => (b.marketCapCr || 0) - (a.marketCapCr || 0)).slice(0, 4),
        count: items.length,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [uniqueIndiaConstituents]);

  // Sync URL ?symbol=... & ?market=... (auto-detect market if omitted)
  useEffect(() => {
    if (!urlSymbol) {
      setSelectedSymbol(null);
      return;
    }

    setSelectedSymbol(urlSymbol);
    if (urlMarket === 'global') {
      setSelectedMarket('global');
      return;
    }
    if (urlMarket === 'india') {
      setSelectedMarket('india');
      return;
    }

    const isKnownIndia = uniqueIndiaConstituents.some(
      (c) => c.symbol.toUpperCase() === urlSymbol.toUpperCase()
    );
    if (isKnownIndia) {
      setSelectedMarket('india');
      return;
    }

    const controller = new AbortController();
    fetchUnifiedResearchSearch({ q: urlSymbol, market: 'all', limit: 6 }, controller.signal)
      .then((res) => {
        const exact = res.items.find(
          (i) =>
            i.routeSymbol.toUpperCase() === urlSymbol.toUpperCase() ||
            i.symbol.toUpperCase() === urlSymbol.toUpperCase()
        );
        if (exact) {
          setSelectedMarket(exact.market);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [urlSymbol, urlMarket, uniqueIndiaConstituents]);

  // Track recently viewed company locally
  useEffect(() => {
    if (!selectedSymbol) return;
    const matchIn = uniqueIndiaConstituents.find(
      (c) => c.symbol.toUpperCase() === selectedSymbol.toUpperCase()
    );
    const matchGl = GLOBAL_REFERENCE_LISTINGS.find(
      (g) => g.symbol.toUpperCase() === selectedSymbol.toUpperCase()
    );
    const name = matchIn?.name ?? matchGl?.name ?? selectedSymbol;
    const exchange = selectedMarket === 'india' ? 'NSE' : matchGl?.exchange ?? 'Global';
    setRecentCompanies(
      saveRecentCompany({
        symbol: selectedSymbol,
        name,
        market: selectedMarket,
        exchange,
      })
    );
  }, [selectedSymbol, selectedMarket, uniqueIndiaConstituents]);

  // Unified India + Global Search & Filter Execution
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetchUnifiedResearchSearch(
        {
          q: searchText.trim() || undefined,
          market: marketFilter,
          exchange: exchangeFilter !== 'All' ? exchangeFilter : undefined,
          industry: industryFilter !== 'All' ? industryFilter : undefined,
          limit: 18,
        },
        controller.signal
      )
        .then((res) => {
          setResults(res.items);
          setExchangeFacets(res.facets.exchanges);
          setIndustryFacets(res.facets.industries);
        })
        .catch(() => {})
        .finally(() => setSearching(false));
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchText, marketFilter, exchangeFilter, industryFilter]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const selectCompany = (sym: string, mkt: 'india' | 'global', name?: string, exchange?: string) => {
    setSelectedSymbol(sym);
    setSelectedMarket(mkt);
    setSearchParams({ market: mkt, symbol: sym });
    setSearchText('');
    setDropdownOpen(false);
    setRecentCompanies(
      saveRecentCompany({
        symbol: sym,
        name: name ?? sym,
        market: mkt,
        exchange,
      })
    );
  };

  const clearSelection = () => {
    setSelectedSymbol(null);
    setSearchParams({});
  };

  const hasActiveScopeFilter =
    marketFilter !== 'all' || exchangeFilter !== 'All' || industryFilter !== 'All';

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Header + Unified India & Global Search */}
      <section className="space-y-2.5 border-b border-nm-border-subtle pb-3 md:pb-4">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            {selectedSymbol && (
              <button
                type="button"
                onClick={clearSelection}
                data-testid="company-back-to-discovery"
                className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-text-primary mb-1 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>All Companies</span>
              </button>
            )}
            <h1 className="text-lg md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              Company Research
            </h1>
            {!selectedSymbol && (
              <p className="mt-0.5 text-xs text-nm-text-secondary">
                <span className="sm:hidden">NSE/BSE &amp; global equities by ticker or ISIN.</span>
                <span className="hidden sm:inline">Search NSE/BSE and global listed equities by ticker, company name, ISIN, or CIK.</span>
              </p>
            )}
          </div>

          {/* Unified Search Input */}
          <div ref={searchWrapRef} className={cn('relative w-full', selectedSymbol ? 'lg:w-[420px]' : 'lg:w-[480px]')}>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-nm-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchText}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearchText(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder="Search India (NSE/BSE, ISIN) or Global/US (AAPL, MSFT, CIK)..."
              aria-label="Search Indian and international companies"
              className="h-11 md:h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 pr-3 text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-green focus:outline-none"
            />

            {dropdownOpen && (searchText.trim().length > 0 || searching) && (
              <div className="absolute right-0 left-0 top-full mt-1 z-30 rounded-md border border-nm-border bg-nm-bg-card shadow-2xl max-h-80 overflow-y-auto">
                {searching && results.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs text-nm-text-muted">
                    Searching Indian &amp; international equity universes...
                  </div>
                ) : results.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs text-nm-text-muted">
                    No matching company found under active market &amp; filter scope.
                  </div>
                ) : (
                  results.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectCompany(item.routeSymbol, item.market, item.name, item.exchange)}
                      className="flex w-full min-h-[48px] items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs hover:bg-nm-bg-hover border-b border-nm-border-subtle last:border-b-0 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono">
                          <span
                            className={cn(
                              'font-semibold',
                              item.market === 'india' ? 'text-nm-green' : 'text-nm-blue'
                            )}
                          >
                            {item.symbol}
                          </span>
                          <span className="text-nm-text-muted">
                            {item.exchange} · {item.regionLabel}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-nm-text-primary mt-0.5">{item.name}</div>
                        <div className="truncate text-[10px] text-nm-text-muted font-mono">
                          {item.industry} · {item.identifierTag}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-nm-text-primary">
                          {item.price !== null
                            ? formatCurrencyAmount(item.price, item.currency, numFmt)
                            : item.currency}
                        </div>
                        {item.changePercent !== null && (
                          <div
                            className={
                              item.changePercent >= 0 ? 'text-[11px] text-nm-green' : 'text-[11px] text-nm-red'
                            }
                          >
                            {formatSignedPercent(item.changePercent)}
                          </div>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Market Scope + Exchange + Industry Filters */}
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
          <div
            className="flex items-center gap-4 md:gap-1.5 overflow-x-auto no-scrollbar border-b border-nm-border-subtle md:border-b-0"
            role="tablist"
            aria-label="Company research market filter"
          >
            {MARKET_FILTERS.map((mf) => (
              <button
                key={mf.id}
                type="button"
                role="tab"
                aria-selected={marketFilter === mf.id}
                onClick={() => {
                  setMarketFilter(mf.id);
                  setExchangeFilter('All');
                  setIndustryFilter('All');
                }}
                className={cn(
                  'shrink-0 inline-flex items-center gap-1.5 border-b-2 md:border-b md:rounded-md md:border px-0.5 md:px-3 min-h-[38px] md:min-h-0 md:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors',
                  marketFilter === mf.id
                    ? 'border-nm-green md:border-nm-green/45 md:bg-nm-bg-elevated text-nm-green md:text-nm-text-primary'
                    : 'border-transparent md:border-nm-border-subtle md:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {mf.id === 'india' ? (
                  <TrendingUp className="hidden md:inline h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
                ) : (
                  <Globe className="hidden md:inline h-3.5 w-3.5 text-nm-blue" aria-hidden="true" />
                )}
                <span>{mf.label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exchangeFilter}
              onChange={(e) => setExchangeFilter(e.target.value)}
              aria-label="Filter companies by exchange"
              className="h-9 md:h-8 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
            >
              <option value="All">All Exchanges</option>
              {exchangeFacets.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>

            <select
              value={industryFilter}
              onChange={(e) => setIndustryFilter(e.target.value)}
              aria-label="Filter companies by industry"
              className="h-9 md:h-8 max-w-[220px] rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
            >
              <option value="All">All Industries</option>
              {industryFacets.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* ================= DISCOVERY LANDING STATE (when no symbol is selected) ================= */}
      {!selectedSymbol ? (
        <div className="space-y-6" data-testid="company-discovery-view">
          {/* Active Market / Exchange / Industry filtered results */}
          {hasActiveScopeFilter && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary">
                  Filtered Universe ({MARKET_FILTERS.find((m) => m.id === marketFilter)?.label})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setMarketFilter('all');
                    setExchangeFilter('All');
                    setIndustryFilter('All');
                  }}
                  className="text-xs text-nm-blue hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
              {searching && results.length === 0 ? (
                <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-xs text-nm-text-muted">
                  Loading matching companies...
                </div>
              ) : results.length === 0 ? (
                <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-xs text-nm-text-muted">
                  No companies matched this market/exchange/industry filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {results.slice(0, 12).map((item) => (
                    <button
                      key={`disc-${item.id}`}
                      type="button"
                      onClick={() => selectCompany(item.routeSymbol, item.market, item.name, item.exchange)}
                      className="flex items-start justify-between gap-3 rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 text-left hover:border-nm-green/50 hover:bg-nm-bg-hover/60 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          <span className={item.market === 'india' ? 'font-semibold text-nm-green' : 'font-semibold text-nm-blue'}>
                            {item.symbol}
                          </span>
                          <span className="text-[10px] text-nm-text-muted">{item.exchange}</span>
                        </div>
                        <div className="mt-0.5 truncate text-xs font-medium text-nm-text-primary">{item.name}</div>
                        <div className="mt-0.5 truncate text-[11px] text-nm-text-muted">{item.industry}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-semibold text-nm-text-primary">
                          {item.price !== null
                            ? formatCurrencyAmount(item.price, item.currency, numFmt)
                            : '—'}
                        </div>
                        {item.changePercent !== null && (
                          <div className={item.changePercent >= 0 ? 'text-[11px] text-nm-green' : 'text-[11px] text-nm-red'}>
                            {formatSignedPercent(item.changePercent)}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Recently Viewed (local browser history) */}
          {recentCompanies.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary">
                  <Clock className="h-3.5 w-3.5 text-nm-text-muted" />
                  <span>Recently Viewed</span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setRecentCompanies([]);
                    try {
                      window.localStorage.removeItem(RECENT_STORAGE_KEY);
                    } catch {
                      // Ignore
                    }
                  }}
                  className="text-[11px] text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
                >
                  Clear history
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {recentCompanies.map((entry) => (
                  <button
                    key={`recent-${entry.market}-${entry.symbol}`}
                    type="button"
                    onClick={() => selectCompany(entry.symbol, entry.market, entry.name, entry.exchange)}
                    className="rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 py-2.5 text-left hover:border-nm-blue/50 hover:bg-nm-bg-hover/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-xs">
                      <span className={entry.market === 'india' ? 'font-semibold text-nm-green' : 'font-semibold text-nm-blue'}>
                        {entry.symbol}
                      </span>
                      <span className="text-[10px] text-nm-text-muted">{entry.exchange ?? entry.market.toUpperCase()}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-nm-text-secondary">{entry.name}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Neutral Indian Large-Cap Snapshot (sorted strictly by market cap) */}
          {topByMarketCap.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary">
                  <Building2 className="h-3.5 w-3.5 text-nm-green" />
                  <span>Indian Tracked Universe · By Market Cap</span>
                </h2>
                <span className="text-[11px] text-nm-text-muted">
                  Reference constituents across tracked indices
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {topByMarketCap.map((c) => (
                  <button
                    key={`mcap-${c.symbol}`}
                    type="button"
                    onClick={() => selectCompany(c.symbol, 'india', c.name, 'NSE')}
                    className="flex flex-col justify-between gap-2 rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 text-left hover:border-nm-green/50 hover:bg-nm-bg-hover/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-nm-green">{c.symbol}</div>
                        <div className="mt-0.5 truncate text-xs font-medium text-nm-text-primary">{c.name}</div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-semibold text-nm-text-primary">
                          {formatINR(c.price, 2, numFmt)}
                        </div>
                        <div className={c.changePercent >= 0 ? 'text-[11px] text-nm-green' : 'text-[11px] text-nm-red'}>
                          {formatSignedPercent(c.changePercent)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-nm-border-subtle pt-2 text-[11px] text-nm-text-muted">
                      <span className="truncate">{c.sector}</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatCrores(c.marketCapCr, numFmt)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Sector Groups from actual tracked constituents */}
          {sectorGroups.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary">
                <Layers className="h-3.5 w-3.5 text-nm-blue" />
                <span>Browse by Sector</span>
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {sectorGroups.map((group) => (
                  <div
                    key={group.sector}
                    className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-nm-text-primary truncate">{group.sector}</h3>
                      <span className="font-mono text-[10px] text-nm-text-muted shrink-0">
                        {group.count} tracked
                      </span>
                    </div>
                    <div className="divide-y divide-nm-border-subtle">
                      {group.items.map((c) => (
                        <button
                          key={`sec-${group.sector}-${c.symbol}`}
                          type="button"
                          onClick={() => selectCompany(c.symbol, 'india', c.name, 'NSE')}
                          className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-xs hover:text-nm-green transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-semibold text-nm-text-primary mr-2">{c.symbol}</span>
                            <span className="text-[11px] text-nm-text-muted">{c.name}</span>
                          </div>
                          <span
                            className={cn(
                              'font-mono text-[11px] tabular-nums shrink-0',
                              c.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                            )}
                          >
                            {formatSignedPercent(c.changePercent)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Selected Global Listings */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary">
                <Globe className="h-3.5 w-3.5 text-nm-blue" />
                <span>Selected Global Listings</span>
              </h2>
              <span className="text-[11px] text-nm-text-muted">Use search above for full US &amp; international universe</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {GLOBAL_REFERENCE_LISTINGS.map((g) => (
                <button
                  key={g.symbol}
                  type="button"
                  onClick={() => selectCompany(g.symbol, 'global', g.name, g.exchange)}
                  className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 text-left hover:border-nm-blue/50 hover:bg-nm-bg-hover/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-xs">
                    <span className="font-semibold text-nm-blue">{g.symbol}</span>
                    <span className="text-[10px] text-nm-text-muted">{g.country}</span>
                  </div>
                  <div className="mt-1 truncate text-[11px] text-nm-text-secondary">{g.name}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-nm-text-muted">{g.exchange}</div>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        /* ================= SELECTED COMPANY RESEARCH PROFILE ================= */
        <div className="space-y-4">
          {selectedMarket === 'global' ? (
            <GlobalStockResearchProfileView
              symbol={selectedSymbol}
              showBackBar={false}
              onSelectPeerSymbol={(peerSym) => selectCompany(peerSym, 'global')}
            />
          ) : (
            <StockResearchProfileView symbolOrIsin={selectedSymbol} showBackBar={false} />
          )}
        </div>
      )}
    </div>
  );
}
