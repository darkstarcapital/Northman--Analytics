import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, Globe, Layers, LineChart, SearchCheck, TrendingUp } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import { isQuoteNewerOrEqual } from '../lib/liveQuotePipeline';
import { fetchIndianMarketOverview } from '../hooks/useEquityData';
import type { IndianMarketOverviewData, StockUniverseQuery } from '../types/equity';
import {
  formatIndianNumber,
  formatINR,
  formatSignedPercent,
} from '../utils/formatters';
import { computeMarketBreadth, computeTopMovers } from '../utils/marketMath';
import { useSsrData } from '../context/SsrDataContext';
import { cn } from '../utils/cn';
import { MarketOverviewTab } from '../components/equity/MarketOverviewTab';
import { AllStocksDirectoryTab } from '../components/equity/AllStocksDirectoryTab';
import { IndustryExplorerTab } from '../components/equity/IndustryExplorerTab';
import { IndianIndexExplorerTab } from '../components/equity/IndianIndexExplorerTab';
import { GlobalMarketsSection } from '../components/equity/GlobalMarketsSection';

type IndiaSubTab = 'overview' | 'stocks' | 'industries' | 'indices';

export function MarketsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const region = searchParams.get('region') === 'global' ? 'global' : 'india';
  const rawTab = searchParams.get('tab');
  const activeTab: IndiaSubTab =
    rawTab === 'stocks' || rawTab === 'industries' || rawTab === 'indices'
      ? rawTab
      : 'overview';

  const ssrData = useSsrData();
  const ssrIndiaOverview =
    ssrData?.path === '/markets' ? (ssrData.indianMarketOverview ?? null) : null;

  const { allConstituents, liveQuotesBySymbol, feedStatus: globalFeedStatus, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const [indiaOverview, setIndiaOverview] = useState<IndianMarketOverviewData | null>(ssrIndiaOverview);
  const [indiaLoading, setIndiaLoading] = useState(!ssrIndiaOverview);
  const [indiaError, setIndiaError] = useState<string | null>(null);
  const [stocksPreset, setStocksPreset] = useState<Partial<StockUniverseQuery> | undefined>(undefined);

  useEffect(() => {
    if (region !== 'india') return;
    let active = true;
    if (!ssrIndiaOverview) {
      setIndiaLoading(true);
    }
    setIndiaError(null);
    fetchIndianMarketOverview()
      .then((res) => {
        if (active) setIndiaOverview(res);
      })
      .catch(() => {
        if (active) {
          setIndiaError('Indian equity overview feed temporarily unavailable.');
        }
      })
      .finally(() => {
        if (active) setIndiaLoading(false);
      });
    return () => {
      active = false;
    };
  }, [region]);

  const liveIndiaOverview = useMemo<IndianMarketOverviewData | null>(() => {
    if (!indiaOverview) return null;
    const overlayList = (list: IndianMarketOverviewData['topGainers']) =>
      list.map((item) => {
        const tick = liveQuotesBySymbol[(item.nseSymbol ?? item.primarySymbol).toUpperCase()];
        if (!tick || !isQuoteNewerOrEqual(item.quoteUpdatedAt, tick)) return item;
        return {
          ...item,
          price: tick.price,
          previousClose: tick.previousClose ?? item.previousClose,
          changeAbs: tick.changeAbs ?? item.changeAbs,
          changePercent: tick.changePercent ?? item.changePercent,
          quoteUpdatedAt: tick.sourceTimestamp ?? item.quoteUpdatedAt,
        };
      });
    return {
      ...indiaOverview,
      feedStatus: globalFeedStatus === 'live' ? 'live' : indiaOverview.feedStatus,
      topGainers: overlayList(indiaOverview.topGainers),
      topLosers: overlayList(indiaOverview.topLosers),
      mostActive: overlayList(indiaOverview.mostActive),
    };
  }, [indiaOverview, liveQuotesBySymbol, globalFeedStatus]);

  const breadth = computeMarketBreadth(allConstituents);
  const { gainers, losers } = computeTopMovers(allConstituents, 5);

  const selectIndiaTab = (tab: IndiaSubTab, preset?: Partial<StockUniverseQuery>) => {
    if (preset) setStocksPreset(preset);
    else if (tab !== 'stocks') setStocksPreset(undefined);
    setSearchParams(tab === 'overview' ? {} : { tab });
  };

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header Region Bar */}
      <section className="flex flex-col gap-2.5 border-b border-nm-border-subtle pb-3 md:pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-lg md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            {region === 'global' ? 'International Markets' : 'Indian Markets'}
          </h1>
          <p className="mt-0.5 text-xs md:text-sm text-nm-text-secondary">
            {region === 'global' ? (
              <>
                <span className="sm:hidden">US, European &amp; Asian equities in native &amp; INR.</span>
                <span className="hidden sm:inline">US, European, Asian &amp; international equities with dual-currency native &amp; indicative INR pricing.</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">NSE &amp; BSE equities, indices &amp; market breadth.</span>
                <span className="hidden sm:inline">Complete NSE &amp; BSE ordinary equity universe, Indian index explorer, market breadth, and company fundamentals.</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="inline-flex w-full sm:w-auto rounded-lg md:rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-1">
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className={cn(
                'flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md md:rounded px-3 min-h-[40px] md:min-h-0 md:py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                region === 'india'
                  ? 'bg-nm-bg-card md:bg-nm-bg-elevated text-nm-green border border-nm-border shadow-2xs md:shadow-none'
                  : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
              )}
            >
              <TrendingUp className="h-3.5 w-3.5 shrink-0" />
              <span>Indian Markets</span>
            </button>
            <button
              type="button"
              onClick={() => setSearchParams({ region: 'global' })}
              className={cn(
                'flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-md md:rounded px-3 min-h-[40px] md:min-h-0 md:py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                region === 'global'
                  ? 'bg-nm-bg-card md:bg-nm-bg-elevated text-nm-blue border border-nm-border shadow-2xs md:shadow-none'
                  : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
              )}
            >
              <Globe className="h-3.5 w-3.5 shrink-0" />
              <span>International</span>
            </button>
          </div>
        </div>
      </section>

      {region === 'india' ? (
        <>
          {/* Indian Equity Sub-Navigation Tabs (clean underline bar on mobile, existing chips on desktop) */}
          <div className="flex items-center gap-4 md:gap-2 overflow-x-auto no-scrollbar border-b border-nm-border-subtle md:pb-2">
            <button
              type="button"
              onClick={() => selectIndiaTab('overview')}
              className={cn(
                'inline-flex items-center gap-1.5 md:gap-2 border-b-2 md:border-b md:rounded-md md:border px-0.5 md:px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                activeTab === 'overview'
                  ? 'border-nm-green md:border-nm-green/40 md:bg-nm-bg-elevated text-nm-green'
                  : 'border-transparent md:border-nm-border-subtle md:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              <Building2 className="h-3.5 w-3.5 shrink-0 hidden md:inline" />
              <span><span className="hidden md:inline">Market </span>Overview</span>
            </button>

            <button
              type="button"
              onClick={() => selectIndiaTab('indices')}
              className={cn(
                'inline-flex items-center gap-1.5 md:gap-2 border-b-2 md:border-b md:rounded-md md:border px-0.5 md:px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                activeTab === 'indices'
                  ? 'border-nm-green md:border-nm-green/40 md:bg-nm-bg-elevated text-nm-green'
                  : 'border-transparent md:border-nm-border-subtle md:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              <LineChart className="h-3.5 w-3.5 shrink-0 hidden md:inline" />
              <span><span className="hidden md:inline">Indian </span>Indices</span>
            </button>

            <button
              type="button"
              onClick={() => selectIndiaTab('stocks')}
              className={cn(
                'inline-flex items-center gap-1.5 md:gap-2 border-b-2 md:border-b md:rounded-md md:border px-0.5 md:px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                activeTab === 'stocks'
                  ? 'border-nm-green md:border-nm-green/40 md:bg-nm-bg-elevated text-nm-green'
                  : 'border-transparent md:border-nm-border-subtle md:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              <SearchCheck className="h-3.5 w-3.5 shrink-0 hidden md:inline" />
              <span>
                All Stocks
                {indiaOverview ? (
                  <span className="hidden md:inline">
                    {` (${formatIndianNumber(indiaOverview.universeStats.totalListedCompanies, 0)})`}
                  </span>
                ) : null}
              </span>
            </button>

            <button
              type="button"
              onClick={() => selectIndiaTab('industries')}
              className={cn(
                'inline-flex items-center gap-1.5 md:gap-2 border-b-2 md:border-b md:rounded-md md:border px-0.5 md:px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                activeTab === 'industries'
                  ? 'border-nm-green md:border-nm-green/40 md:bg-nm-bg-elevated text-nm-green'
                  : 'border-transparent md:border-nm-border-subtle md:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              <Layers className="h-3.5 w-3.5 shrink-0 hidden md:inline" />
              <span>Industries</span>
            </button>
          </div>

          {activeTab === 'overview' && (
            <>
              <MarketOverviewTab
                data={liveIndiaOverview}
                loading={indiaLoading}
                error={indiaError}
                numberFormat={numFmt}
                onOpenAllStocks={(preset) => selectIndiaTab('stocks', preset)}
                onOpenIndustries={() => selectIndiaTab('industries')}
              />

              {!indiaOverview && !indiaLoading && (
                <section className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-12">
                  <div className="lg:col-span-6 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
                    <div className="border-b border-nm-border-subtle pb-2.5 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-nm-text-primary">
                        Top Advancing Constituents
                      </h2>
                      <span className="font-mono text-xs text-nm-green">
                        {breadth.advances} / {allConstituents.length} Advancing
                      </span>
                    </div>
                    <div className="divide-y divide-nm-border-subtle">
                      {gainers.map((g) => (
                        <Link
                          key={`${g.indexId}-${g.symbol}`}
                          to={`/stocks/${encodeURIComponent(g.symbol)}`}
                          className="flex items-center justify-between gap-2 py-2.5 text-xs hover:bg-nm-bg-hover/70 px-2 rounded"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-nm-text-primary">{g.symbol}</span>
                            <span className="ml-2 text-nm-text-secondary truncate">{g.name}</span>
                          </div>
                          <div className="font-mono tabular-nums text-right">
                            <span className="text-nm-text-primary mr-3">{formatINR(g.price, 2, numFmt)}</span>
                            <span className="text-nm-green">{formatSignedPercent(g.changePercent)}</span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                  <div className="lg:col-span-6 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
                    <div className="border-b border-nm-border-subtle pb-2.5 flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-nm-text-primary">
                        Top Declining Constituents
                      </h2>
                      <span className="font-mono text-xs text-nm-red">
                        {breadth.declines} / {allConstituents.length} Declining
                      </span>
                    </div>
                    <div className="divide-y divide-nm-border-subtle">
                      {losers.map((l) => (
                        <Link
                          key={`${l.indexId}-${l.symbol}`}
                          to={`/stocks/${encodeURIComponent(l.symbol)}`}
                          className="flex items-center justify-between gap-2 py-2.5 text-xs hover:bg-nm-bg-hover/70 px-2 rounded"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-nm-text-primary">{l.symbol}</span>
                            <span className="ml-2 text-nm-text-secondary truncate">{l.name}</span>
                          </div>
                          <div className="font-mono tabular-nums text-right">
                            <span className="text-nm-text-primary mr-3">{formatINR(l.price, 2, numFmt)}</span>
                            <span className="text-nm-red">{formatSignedPercent(l.changePercent)}</span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                </section>
              )}
            </>
          )}

          {activeTab === 'indices' && <IndianIndexExplorerTab numberFormat={numFmt} />}

          {activeTab === 'stocks' && (
            <AllStocksDirectoryTab
              numberFormat={numFmt}
              initialQuery={stocksPreset}
            />
          )}

          {activeTab === 'industries' && (
            <IndustryExplorerTab numberFormat={numFmt} />
          )}
        </>
      ) : (
        <GlobalMarketsSection />
      )}
    </div>
  );
}
