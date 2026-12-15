import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Globe, Search, TrendingUp } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import {
  fetchUnifiedResearchSearch,
  type UnifiedResearchSearchItem,
} from '../hooks/useEquityData';
import { formatSignedPercent } from '../utils/formatters';
import { formatCurrencyAmount } from '../utils/globalCalculations';
import { StockResearchProfileView } from '../components/equity/StockResearchProfileView';
import { GlobalStockResearchProfileView } from '../components/equity/GlobalStockResearchProfileView';
import { cn } from '../utils/cn';

type ResearchMarketFilter = 'all' | 'india' | 'us' | 'other-intl';

const MARKET_FILTERS: { id: ResearchMarketFilter; label: string }[] = [
  { id: 'all', label: 'All Markets' },
  { id: 'india', label: 'India' },
  { id: 'us', label: 'United States' },
  { id: 'other-intl', label: 'Other International Markets' },
];

const QUICK_GLOBAL_LEADERS = [
  { symbol: 'AAPL', label: 'AAPL', country: 'US' },
  { symbol: 'NVDA', label: 'NVDA', country: 'US' },
  { symbol: 'MSFT', label: 'MSFT', country: 'US' },
  { symbol: 'GOOGL', label: 'GOOGL', country: 'US' },
  { symbol: 'ASML.AS', label: 'ASML', country: 'NL' },
  { symbol: 'TSM', label: 'TSM', country: 'TW' },
];

export function CompanyResearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { allConstituents, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const urlSymbol = searchParams.get('symbol');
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
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => urlSymbol ?? allConstituents[0]?.symbol ?? 'HAL'
  );

  const [searchText, setSearchText] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [results, setResults] = useState<UnifiedResearchSearchItem[]>([]);
  const [exchangeFacets, setExchangeFacets] = useState<string[]>([]);
  const [industryFacets, setIndustryFacets] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  // Sync URL ?symbol=... & ?market=... (auto-detect market if omitted)
  useEffect(() => {
    if (!urlSymbol) return;
    setSelectedSymbol(urlSymbol);
    if (urlMarket === 'global') {
      setSelectedMarket('global');
      return;
    }
    if (urlMarket === 'india') {
      setSelectedMarket('india');
      return;
    }

    const isKnownIndia = allConstituents.some(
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
  }, [urlSymbol, urlMarket, allConstituents]);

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
          limit: 16,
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

  const selectCompany = (sym: string, mkt: 'india' | 'global') => {
    setSelectedSymbol(sym);
    setSelectedMarket(mkt);
    setSearchParams({ market: mkt, symbol: sym });
    setSearchText('');
    setDropdownOpen(false);
  };

  const showScopedDirectoryList = useMemo(
    () =>
      marketFilter !== 'all' ||
      exchangeFilter !== 'All' ||
      industryFilter !== 'All',
    [marketFilter, exchangeFilter, industryFilter]
  );

  return (
    <div className="space-y-4 md:space-y-5">
      {/* Header + Unified India & Global Search */}
      <section className="space-y-3.5 border-b border-nm-border-subtle pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
              Company Research
            </h1>
            <p className="mt-1 text-xs md:text-sm text-nm-text-secondary">
              Comprehensive equity research across Indian and global markets.
            </p>
          </div>

          {/* Unified Search Input */}
          <div ref={searchWrapRef} className="relative w-full lg:w-[440px]">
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
              placeholder="Search India (NSE/BSE, ISIN) or Global/US (AAPL, NVDA, CIK)..."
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
                      onClick={() => selectCompany(item.routeSymbol, item.market)}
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
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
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
                  'shrink-0 inline-flex items-center gap-1.5 rounded-md border px-3 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors',
                  marketFilter === mf.id
                    ? 'border-nm-green/45 bg-nm-bg-elevated text-nm-text-primary'
                    : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {mf.id === 'india' ? (
                  <TrendingUp className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
                ) : (
                  <Globe className="h-3.5 w-3.5 text-nm-blue" aria-hidden="true" />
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
              className="h-10 md:h-8 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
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
              className="h-10 md:h-8 max-w-[220px] rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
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

      {/* Filtered Universe Quick-Discovery Shelf (when user narrows Market/Exchange/Industry) */}
      {showScopedDirectoryList && results.length > 0 && (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-nm-text-muted">
            <span>
              Matching Companies ({MARKET_FILTERS.find((m) => m.id === marketFilter)?.label})
            </span>
            <span>Click to inspect full research profile</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {results.slice(0, 12).map((item) => {
              const active =
                item.routeSymbol.toUpperCase() === selectedSymbol.toUpperCase() &&
                item.market === selectedMarket;
              return (
                <button
                  key={`shelf-${item.id}`}
                  type="button"
                  onClick={() => selectCompany(item.routeSymbol, item.market)}
                  className={cn(
                    'shrink-0 inline-flex items-center gap-2 rounded-md border px-2.5 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-mono cursor-pointer whitespace-nowrap',
                    active
                      ? 'border-nm-green/50 bg-nm-bg-elevated text-nm-text-primary'
                      : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  <span className={item.market === 'india' ? 'text-nm-green font-semibold' : 'text-nm-blue font-semibold'}>
                    {item.symbol}
                  </span>
                  <span className="text-[11px] font-sans text-nm-text-muted max-w-[110px] truncate">
                    {item.name}
                  </span>
                  {item.changePercent !== null && (
                    <span className={item.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'}>
                      {formatSignedPercent(item.changePercent)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick Unified India + Global Leaders Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {allConstituents.slice(0, 8).map((c) => {
          const active =
            selectedMarket === 'india' &&
            c.symbol.toLowerCase() === selectedSymbol.toLowerCase();
          return (
            <button
              key={`in-${c.indexId}-${c.symbol}`}
              type="button"
              onClick={() => selectCompany(c.symbol, 'india')}
              className={cn(
                'shrink-0 inline-flex items-center gap-1.5 rounded-md border px-2.5 min-h-[38px] md:min-h-0 md:h-7 text-[11px] font-mono cursor-pointer whitespace-nowrap',
                active
                  ? 'border-nm-green/50 bg-nm-bg-elevated text-nm-green'
                  : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              <span className="font-semibold">{c.symbol}</span>
              <span className={c.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'}>
                {formatSignedPercent(c.changePercent)}
              </span>
            </button>
          );
        })}

        <span className="text-nm-border px-0.5 select-none" aria-hidden="true">
          |
        </span>

        {QUICK_GLOBAL_LEADERS.map((g) => {
          const active =
            selectedMarket === 'global' &&
            g.symbol.toLowerCase() === selectedSymbol.toLowerCase();
          return (
            <button
              key={`gl-${g.symbol}`}
              type="button"
              onClick={() => selectCompany(g.symbol, 'global')}
              className={cn(
                'shrink-0 inline-flex items-center gap-1.5 rounded-md border px-2.5 min-h-[38px] md:min-h-0 md:h-7 text-[11px] font-mono cursor-pointer whitespace-nowrap',
                active
                  ? 'border-nm-blue/50 bg-nm-bg-elevated text-nm-blue'
                  : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              <span className="font-semibold">{g.label}</span>
              <span className="text-[10px] text-nm-text-muted">{g.country}</span>
            </button>
          );
        })}
      </div>

      {/* Unified Research Profile Output */}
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
  );
}
