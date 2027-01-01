import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, FolderPlus, Plus, Search, Trash2 } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import { isQuoteNewerOrEqual } from '../lib/liveQuotePipeline';
import {
  fetchGlobalStockResearchProfile,
  fetchStockResearchProfile,
  fetchStockUniverse,
} from '../hooks/useEquityData';
import type { IndianEquitySummary } from '../types/equity';
import {
  formatCrores,
  formatINR,
  formatSignedPercent,
} from '../utils/formatters';
import {
  formatCurrencyAmount,
  formatInrEquivalent,
} from '../utils/globalCalculations';
import { Sparkline } from '../components/ui/Sparkline';
import { EmptyStatePanel } from '../components/ui/StateViews';
import { cn } from '../utils/cn';

interface WatchlistRowItem {
  rawKey: string;
  symbol: string;
  name: string;
  subtitle: string;
  to: string;
  currency: string;
  price: number;
  priceInr: number | null;
  changePercent: number;
  marketCapCr: number;
  hasPrice: boolean;
  lastUpdated?: string | null;
}

export function WatchlistPage() {
  const { allConstituents, liveQuotesBySymbol, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;

  const [activeGroupId, setActiveGroupId] = useState(
    workspace.watchlists[0]?.id ?? 'core'
  );
  const [stockSearch, setStockSearch] = useState('');
  const [remoteCandidates, setRemoteCandidates] = useState<IndianEquitySummary[]>([]);
  const [extraTracked, setExtraTracked] = useState<Record<string, WatchlistRowItem>>({});
  const [newListName, setNewListName] = useState('');
  const [creatingList, setCreatingList] = useState(false);

  const activeGroup =
    workspace.watchlists.find((w) => w.id === activeGroupId) ??
    workspace.watchlists[0];

  // Resolve any watchlisted symbols outside NorthMan indices (Indian NSE/BSE OR Global GLOBAL:TICKER)
  useEffect(() => {
    if (!activeGroup) return;
    const constituentSet = new Set(allConstituents.map((c) => c.symbol.toUpperCase()));
    const missing = activeGroup.symbols.filter(
      (sym) => !constituentSet.has(sym.toUpperCase()) && !extraTracked[sym.toUpperCase()]
    );
    if (missing.length === 0) return;

    Promise.allSettled(
      missing.map(async (rawSym) => {
        const keyUpper = rawSym.toUpperCase();
        if (keyUpper.startsWith('GLOBAL:')) {
          const ticker = rawSym.slice(7);
          const profile = await fetchGlobalStockResearchProfile(ticker);
          return { keyUpper, kind: 'global' as const, rawSym, profile };
        }
        const profile = await fetchStockResearchProfile(rawSym);
        return { keyUpper, kind: 'india' as const, rawSym, profile };
      })
    ).then((results) => {
      const additions: Record<string, WatchlistRowItem> = {};
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        const val = r.value;
        if (val.kind === 'global') {
          const p = val.profile;
          additions[val.keyUpper] = {
            rawKey: val.rawSym,
            symbol: p.security.symbol,
            name: p.security.name,
            subtitle: `${p.security.exchange} · ${p.security.country}`,
            to: `/global/stocks/${encodeURIComponent(p.security.symbol)}`,
            currency: p.marketMetrics.reportingCurrency,
            price: p.marketMetrics.price ?? 0,
            priceInr: p.marketMetrics.priceInr,
            changePercent: p.marketMetrics.changePercent ?? 0,
            marketCapCr: p.marketMetrics.marketCapInrCr ?? 0,
            hasPrice: p.marketMetrics.price !== null,
          };
        } else {
          const p = val.profile;
          additions[val.keyUpper] = {
            rawKey: val.rawSym,
            symbol: p.security.primarySymbol,
            name: p.security.name,
            subtitle: `${p.security.exchanges === 'Both' ? 'NSE·BSE' : p.security.exchanges} · ${p.security.industry}`,
            to: `/stocks/${encodeURIComponent(p.security.primarySymbol)}`,
            currency: 'INR',
            price: p.marketMetrics.price ?? 0,
            priceInr: p.marketMetrics.price,
            changePercent: p.marketMetrics.changePercent ?? 0,
            marketCapCr: p.marketMetrics.marketCapCr ?? 0,
            hasPrice: p.marketMetrics.price !== null,
            lastUpdated: p.marketMetrics.lastUpdated,
          };
        }
      }
      if (Object.keys(additions).length > 0) {
        setExtraTracked((prev) => ({ ...prev, ...additions }));
      }
    });
  }, [activeGroup, allConstituents, extraTracked]);

  // Search full NSE/BSE universe in Add Securities panel
  useEffect(() => {
    const q = stockSearch.trim();
    if (q.length < 2) {
      setRemoteCandidates([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchStockUniverse({ q, pageSize: 8 }, controller.signal)
        .then((res) => setRemoteCandidates(res.items))
        .catch(() => {});
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [stockSearch]);

  const trackedRows = useMemo<WatchlistRowItem[]>(() => {
    if (!activeGroup) return [];
    const rows: WatchlistRowItem[] = [];
    for (const sym of activeGroup.symbols) {
      const constituent = allConstituents.find(
        (c) => c.symbol.toUpperCase() === sym.toUpperCase()
      );
      if (constituent) {
        rows.push({
          rawKey: sym,
          symbol: constituent.symbol,
          name: constituent.name,
          subtitle: `${constituent.indexId.toUpperCase()} Index · ${constituent.sector}`,
          to: `/stocks/${encodeURIComponent(constituent.symbol)}`,
          currency: 'INR',
          price: constituent.price,
          priceInr: constituent.price,
          changePercent: constituent.changePercent,
          marketCapCr: constituent.marketCapCr,
          hasPrice: true,
        });
      } else if (extraTracked[sym.toUpperCase()]) {
        const row = extraTracked[sym.toUpperCase()];
        const live = row.currency === 'INR' ? liveQuotesBySymbol[row.symbol.toUpperCase()] : undefined;
        if (live && isQuoteNewerOrEqual(row.lastUpdated, live)) {
          rows.push({
            ...row,
            price: live.price,
            priceInr: live.price,
            changePercent: live.changePercent ?? row.changePercent,
            hasPrice: true,
            lastUpdated: live.sourceTimestamp ?? row.lastUpdated,
          });
        } else {
          rows.push(row);
        }
      }
    }
    return rows;
  }, [activeGroup, allConstituents, extraTracked, liveQuotesBySymbol]);

  const addCandidates = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    const existing = new Set((activeGroup?.symbols ?? []).map((s) => s.toUpperCase()));
    if (q.length >= 2 && remoteCandidates.length > 0) {
      return remoteCandidates
        .filter((r) => !existing.has(r.primarySymbol.toUpperCase()))
        .map((r) => ({
          symbol: r.primarySymbol,
          name: r.name,
          key: r.isin,
        }));
    }
    return allConstituents
      .filter((c) => !existing.has(c.symbol.toUpperCase()))
      .filter(
        (c) =>
          !q ||
          c.symbol.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.sector.toLowerCase().includes(q)
      )
      .slice(0, 8)
      .map((c) => ({
        symbol: c.symbol,
        name: c.name,
        key: `${c.indexId}-${c.symbol}`,
      }));
  }, [allConstituents, remoteCandidates, activeGroup, stockSearch]);

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    const createdId = workspace.createWatchlistGroup(newListName);
    if (createdId) {
      setActiveGroupId(createdId);
      setNewListName('');
      setCreatingList(false);
    }
  };

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex flex-col gap-3 border-b border-nm-border-subtle pb-4 md:pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Watchlist
          </h1>
          <p className="mt-1 text-xs md:text-sm text-nm-text-secondary">
            Organise equity monitoring lists across NorthMan benchmarks and all NSE/BSE listed equities.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreatingList((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3.5 min-h-[44px] md:min-h-0 md:py-2 w-full sm:w-auto text-xs font-medium text-nm-text-primary hover:border-nm-green transition-colors cursor-pointer shrink-0"
        >
          <FolderPlus className="h-3.5 w-3.5 text-nm-green" />
          <span>New Watchlist</span>
        </button>
      </section>

      {/* Watchlist Group Tabs */}
      <section className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 md:flex-wrap md:overflow-visible md:pb-0">
          {workspace.watchlists.map((group) => {
            const active = group.id === activeGroup?.id;
            return (
              <div key={group.id} className="inline-flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveGroupId(group.id)}
                  className={cn(
                    'rounded-md px-3 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                    active
                      ? 'bg-nm-bg-elevated text-nm-green border border-nm-border'
                      : 'bg-nm-bg-secondary text-nm-text-secondary border border-nm-border-subtle hover:text-nm-text-primary'
                  )}
                >
                  {group.name} ({group.symbols.length})
                </button>
              </div>
            );
          })}
        </div>

        {workspace.watchlists.length > 1 && activeGroup && (
          <button
            type="button"
            onClick={() => {
              const fallback = workspace.watchlists.find((w) => w.id !== activeGroup.id);
              workspace.deleteWatchlistGroup(activeGroup.id);
              if (fallback) setActiveGroupId(fallback.id);
            }}
            className="text-xs text-nm-text-muted hover:text-nm-red cursor-pointer self-start sm:self-auto min-h-[36px] md:min-h-0"
          >
            Delete &ldquo;{activeGroup.name}&rdquo;
          </button>
        )}
      </section>

      {creatingList && (
        <form
          onSubmit={handleCreateList}
          className="flex flex-wrap items-center gap-2 rounded-md border border-nm-border bg-nm-bg-card p-3.5"
        >
          <input
            type="text"
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="Watchlist name (e.g. PSU Banks, Large Cap Compounders)..."
            aria-label="New watchlist name"
            className="h-11 md:h-8 flex-1 min-w-[200px] rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
          />
          <button
            type="submit"
            className="h-11 md:h-8 rounded-md bg-nm-green px-3.5 text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 cursor-pointer"
          >
            Create List
          </button>
          <button
            type="button"
            onClick={() => setCreatingList(false)}
            className="h-11 md:h-8 rounded-md border border-nm-border px-3 text-xs text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main Split: Watchlist List/Table + Quick Add Sidebar */}
      <section className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12 items-start">
        <div className="xl:col-span-8">
          {trackedRows.length === 0 ? (
            <EmptyStatePanel
              icon={<Eye className="h-5 w-5" />}
              title={`"${activeGroup?.name ?? 'Watchlist'}" has no stocks`}
              description="Use the quick-add search panel to add any NSE/BSE listed stock."
            />
          ) : (
            <>
              {/* Mobile Structured Watchlist Rows (< md) */}
              <div className="md:hidden rounded-md border border-nm-border-subtle bg-nm-bg-card divide-y divide-nm-border-subtle">
                {trackedRows.map((c) => {
                  const isPos = c.changePercent >= 0;
                  const mini = [
                    c.price * (1 - c.changePercent / 150),
                    c.price * (1 - c.changePercent / 220),
                    c.price * (1 - c.changePercent / 310),
                    c.price,
                  ];
                  return (
                    <div
                      key={`mob-${c.symbol}`}
                      className="flex items-center justify-between gap-2.5 p-3.5 min-h-[64px]"
                    >
                      <Link
                        to={c.to}
                        className="min-w-0 flex-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-nm-text-primary">
                            {c.symbol}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-nm-text-secondary">{c.name}</div>
                        <div className="text-[10px] font-mono text-nm-text-muted">
                          {c.marketCapCr > 0 ? `MCap ${formatCrores(c.marketCapCr, numFmt)}` : c.subtitle}
                        </div>
                      </Link>

                      {c.hasPrice && (
                        <div className="shrink-0 hidden sm:block">
                          <Sparkline
                            values={mini}
                            tone={isPos ? 'green' : 'red'}
                            height={22}
                            width={56}
                          />
                        </div>
                      )}

                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-semibold text-nm-text-primary">
                          {c.hasPrice
                            ? c.currency === 'INR'
                              ? formatINR(c.price, 2, numFmt)
                              : formatCurrencyAmount(c.price, c.currency, numFmt)
                            : '—'}
                        </div>
                        {c.currency !== 'INR' && c.priceInr !== null && (
                          <div className="text-[10px] text-nm-text-muted">
                            {formatInrEquivalent(c.priceInr, numFmt)}
                          </div>
                        )}
                        <div
                          className={cn(
                            'text-[11px] font-medium',
                            isPos ? 'text-nm-green' : 'text-nm-red'
                          )}
                        >
                          {c.hasPrice ? formatSignedPercent(c.changePercent) : '—'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          activeGroup &&
                          workspace.removeSymbolFromWatchlist(activeGroup.id, c.rawKey)
                        }
                        aria-label={`Remove ${c.symbol} from ${activeGroup?.name}`}
                        className="inline-flex h-11 w-11 -mr-1 items-center justify-center rounded border border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-red cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden md:block overflow-x-auto rounded-md border border-nm-border-subtle bg-nm-bg-card">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                      <th className="py-2.5 px-3.5">Symbol</th>
                      <th className="py-2.5 px-3.5">Company</th>
                      <th className="py-2.5 px-3.5 text-right">Price</th>
                      <th className="py-2.5 px-3.5 text-right">1D Change</th>
                      <th className="py-2.5 px-3.5 text-right">Market Cap (INR Cr)</th>
                      <th className="py-2.5 px-3.5 text-center">Trend</th>
                      <th className="py-2.5 px-3.5 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle text-[13px]">
                    {trackedRows.map((c) => {
                      const isPos = c.changePercent >= 0;
                      const mini = [
                        c.price * (1 - c.changePercent / 150),
                        c.price * (1 - c.changePercent / 220),
                        c.price * (1 - c.changePercent / 310),
                        c.price,
                      ];
                      return (
                        <tr key={c.rawKey} className="hover:bg-nm-bg-hover/70">
                          <td className="py-2.5 px-3.5">
                            <Link
                              to={c.to}
                              className="font-mono text-xs font-semibold text-nm-text-primary hover:text-nm-green"
                            >
                              {c.symbol}
                            </Link>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <div className="font-medium text-nm-text-primary">{c.name}</div>
                            <div className="text-[11px] text-nm-text-muted">{c.subtitle}</div>
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-nm-text-primary">
                            <div>
                              {c.hasPrice
                                ? c.currency === 'INR'
                                  ? formatINR(c.price, 2, numFmt)
                                  : formatCurrencyAmount(c.price, c.currency, numFmt)
                                : '—'}
                            </div>
                            {c.currency !== 'INR' && c.priceInr !== null && (
                              <div className="text-[10px] text-nm-text-muted">
                                {formatInrEquivalent(c.priceInr, numFmt)}
                              </div>
                            )}
                          </td>
                          <td
                            className={cn(
                              'py-2.5 px-3.5 text-right font-mono tabular-nums',
                              isPos ? 'text-nm-green' : 'text-nm-red'
                            )}
                          >
                            {c.hasPrice ? formatSignedPercent(c.changePercent) : '—'}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-nm-text-secondary">
                            {c.marketCapCr > 0 ? formatCrores(c.marketCapCr, numFmt) : '—'}
                          </td>
                          <td className="py-2.5 px-3.5 w-24">
                            {c.hasPrice && (
                              <Sparkline
                                values={mini}
                                tone={isPos ? 'green' : 'red'}
                                height={22}
                                width={72}
                              />
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                activeGroup &&
                                workspace.removeSymbolFromWatchlist(activeGroup.id, c.rawKey)
                              }
                              aria-label={`Remove ${c.symbol} from ${activeGroup?.name}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded border border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-red hover:border-nm-red/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Quick Add Panel */}
        <div className="xl:col-span-4 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-nm-text-primary">Add Securities</h2>
            <p className="text-xs text-nm-text-muted">
              Search across 5,500+ NSE &amp; BSE listed equities
            </p>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 md:left-2.5 top-1/2 h-4 w-4 md:h-3.5 md:w-3.5 -translate-y-1/2 text-nm-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={stockSearch}
              onChange={(e) => setStockSearch(e.target.value)}
              placeholder="Search ticker, BSE code, or ISIN..."
              aria-label="Search stocks to add"
              className="h-11 md:h-8 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-9 md:pl-8 pr-3 text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <div className="divide-y divide-nm-border-subtle">
            {addCandidates.length === 0 ? (
              <div className="py-6 text-center text-xs text-nm-text-muted">
                No additional matching stocks found.
              </div>
            ) : (
              addCandidates.map((c) => (
                <div
                  key={c.key}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-nm-text-primary">
                      {c.symbol}
                    </div>
                    <div className="truncate text-[11px] text-nm-text-muted">{c.name}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      activeGroup &&
                      workspace.addSymbolToWatchlist(activeGroup.id, c.symbol)
                    }
                    aria-label={`Add ${c.symbol} to ${activeGroup?.name}`}
                    className="inline-flex min-h-[40px] md:min-h-0 md:h-7 items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-3 md:px-2.5 text-xs md:text-[11px] font-medium text-nm-text-primary hover:border-nm-green hover:text-nm-green cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 md:h-3 md:w-3" />
                    <span>Add</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
