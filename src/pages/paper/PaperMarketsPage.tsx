import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowDownRight, ArrowUpRight, Database, Search } from 'lucide-react';
import { usePaperTrading, type PaperMarketOverviewData } from '../../hooks/usePaperTrading';
import type { USSecurityRecord, USSecurityType } from '../../types/paper';
import { SimulatedTradingBanner, formatUsd } from '../../components/paper/SimulatedTradingBanner';
import { cn } from '../../utils/cn';

export function PaperMarketsPage() {
  const navigate = useNavigate();
  const { searchSecurities, fetchMarketOverview, workspace } = usePaperTrading();

  const [overview, setOverview] = useState<PaperMarketOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  const [q, setQ] = useState('');
  const [exchange, setExchange] = useState('All');
  const [securityType, setSecurityType] = useState<'EQUITIES_ONLY' | 'All' | USSecurityType>('EQUITIES_ONLY');
  const [includeDelisted, setIncludeDelisted] = useState(false);
  const [results, setResults] = useState<USSecurityRecord[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    setLoadingOverview(true);
    fetchMarketOverview()
      .then((d) => setOverview(d))
      .finally(() => setLoadingOverview(false));
  }, [fetchMarketOverview]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearching(true);
      searchSecurities({
        q: q || undefined,
        exchange,
        securityType,
        includeDelisted,
        limit: 40,
      })
        .then((res) => {
          setResults(res.items);
          setTotalMatching(res.totalMatching);
        })
        .finally(() => setSearching(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [q, exchange, securityType, includeDelisted, searchSecurities]);

  const openInTerminal = (ticker: string) => {
    navigate(`/paper/terminal?symbol=${encodeURIComponent(ticker)}`);
  };

  const renderMoverTable = (title: string, rows: USSecurityRecord[]) => (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">{title}</h3>
      <div className="divide-y divide-nm-border-subtle">
        {rows.length === 0 ? (
          <div className="py-4 text-xs text-nm-text-muted">No quoted records in this bucket yet.</div>
        ) : (
          rows.map((r) => (
            <button
              key={r.ticker}
              type="button"
              onClick={() => openInTerminal(r.ticker)}
              className="w-full py-2 px-1 flex items-center justify-between gap-2 text-left hover:bg-nm-bg-hover rounded cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-nm-blue">{r.displayTicker}</span>
                  <span className="text-[10px] font-mono text-nm-text-muted">{r.exchange}</span>
                </div>
                <div className="truncate text-[11px] text-nm-text-secondary">{r.companyName}</div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-xs text-nm-text-primary">{r.price !== null ? `$${r.price.toFixed(2)}` : '—'}</div>
                {r.changePercent !== null && (
                  <div
                    className={cn(
                      'inline-flex items-center gap-0.5 text-[11px] font-semibold',
                      r.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                    )}
                  >
                    {r.changePercent >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                    {r.changePercent >= 0 ? '+' : ''}
                    {r.changePercent.toFixed(2)}%
                  </div>
                )}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );

  const prov = workspace?.providerStatus;

  return (
    <div className="space-y-4">
      <SimulatedTradingBanner />

      {/* Header & Free Data Architecture Banner */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-base font-semibold text-nm-text-primary">US Market Overview & Security Master</h1>
          <p className="text-xs text-nm-text-secondary">
            Search and trade simulated US equities, share classes, ADRs, and segregated ETFs across{' '}
            {overview?.totalActiveSecurities?.toLocaleString('en-US') ?? 'SEC-registered'} US listed companies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="inline-flex items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-2.5 py-1 text-nm-text-secondary">
            <Database className="h-3.5 w-3.5 text-nm-green" />
            <span>SEC EDGAR Master: ACTIVE ($0)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-2.5 py-1 text-nm-text-secondary">
            <Activity className="h-3.5 w-3.5 text-nm-blue" />
            <span>
              {prov?.alpacaConfigured ? 'Alpaca Basic (IEX-ONLY)' : 'Public Delayed + Replay ($0)'}
            </span>
          </span>
        </div>
      </div>

      {/* Market Breadth & Sector Performance */}
      {!loadingOverview && overview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-4 rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
              Tracked US Equities Breadth
            </h2>
            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center">
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2">
                <div className="text-[10px] text-nm-text-muted">ADVANCES</div>
                <div className="text-base font-bold text-nm-green">{overview.breadth.advances}</div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2">
                <div className="text-[10px] text-nm-text-muted">DECLINES</div>
                <div className="text-base font-bold text-nm-red">{overview.breadth.declines}</div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2">
                <div className="text-[10px] text-nm-text-muted">FLAT</div>
                <div className="text-base font-bold text-nm-text-secondary">{overview.breadth.unchanged}</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-nm-text-muted">
                Sector Performance
              </div>
              {overview.sectors.slice(0, 8).map((s) => (
                <div key={s.sector} className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-sans text-nm-text-secondary truncate">{s.sector}</span>
                  <span className={cn('font-semibold', s.avgChangePercent >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                    {s.avgChangePercent >= 0 ? '+' : ''}
                    {s.avgChangePercent.toFixed(2)}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {renderMoverTable('Top US Gainers', overview.gainers)}
            {renderMoverTable('Top US Losers', overview.losers)}
            {renderMoverTable('Most Active Volume', overview.mostActive)}
          </div>
        </div>
      )}

      {/* Segregated ETFs Strip */}
      {overview && overview.etfs.length > 0 && (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
              Major US Benchmark & Sector ETFs (Segregated Category)
            </h2>
            <span className="text-[11px] text-nm-text-muted">Click any ETF to launch terminal</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {overview.etfs.slice(0, 14).map((e) => (
              <button
                key={e.ticker}
                type="button"
                onClick={() => openInTerminal(e.ticker)}
                className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 text-left hover:border-nm-blue transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-nm-text-primary">{e.displayTicker}</span>
                  <span className="text-[9px] text-nm-blue">ETF</span>
                </div>
                <div className="mt-1 font-mono text-xs tabular-nums text-nm-text-primary">
                  {e.price !== null ? `$${e.price.toFixed(2)}` : '—'}
                </div>
                {e.changePercent !== null && (
                  <div
                    className={cn(
                      'font-mono text-[10px] tabular-nums',
                      e.changePercent >= 0 ? 'text-nm-green' : 'text-nm-red'
                    )}
                  >
                    {e.changePercent >= 0 ? '+' : ''}
                    {e.changePercent.toFixed(2)}%
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Full Searchable US Security Master Directory */}
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
              Complete US Equity Security Screener ({totalMatching.toLocaleString('en-US')} Matches)
            </h2>
            <p className="text-[11px] text-nm-text-muted">
              Supports Common Stocks, Share Classes (BRK.A/B, GOOG/L, FOX/A), US-listed ADRs, segregated ETFs & non-tradable Delisted records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-nm-text-muted" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search symbol, company, CIK..."
                className="h-8 w-56 rounded border border-nm-border bg-nm-bg-secondary pl-8 pr-2 text-xs text-nm-text-primary focus:border-nm-green focus:outline-none"
              />
            </div>

            <select
              value={exchange}
              onChange={(e) => setExchange(e.target.value)}
              className="h-8 rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-secondary"
            >
              <option value="All">All Exchanges</option>
              <option value="NASDAQ">NASDAQ</option>
              <option value="NYSE">NYSE</option>
              <option value="NYSE AMERICAN">NYSE American</option>
              <option value="NYSE ARCA">NYSE Arca</option>
              <option value="US OTC / SEC">SEC Filers</option>
            </select>

            <select
              value={securityType}
              onChange={(e) => setSecurityType(e.target.value as 'EQUITIES_ONLY' | 'All' | USSecurityType)}
              className="h-8 rounded border border-nm-border bg-nm-bg-secondary px-2 text-xs text-nm-text-secondary"
            >
              <option value="EQUITIES_ONLY">Equities Only (No ETFs)</option>
              <option value="Common Stock">Common Stock</option>
              <option value="Share Class">Share Classes</option>
              <option value="ADR">US ADRs</option>
              <option value="ETF">ETFs Only</option>
              <option value="All">All Securities</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={includeDelisted}
                onChange={(e) => setIncludeDelisted(e.target.checked)}
                className="accent-nm-green"
              />
              <span>Show Delisted</span>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-nm-border-subtle text-nm-text-muted text-left">
                <th className="py-2 pr-3">Ticker</th>
                <th className="py-2 pr-3">Company / Issuer</th>
                <th className="py-2 pr-3">Exchange</th>
                <th className="py-2 pr-3">Class / Type</th>
                <th className="py-2 pr-3">Sector</th>
                <th className="py-2 pr-3 text-right">Last Price</th>
                <th className="py-2 pr-3 text-right">Change %</th>
                <th className="py-2 pr-3 text-right">Market Cap</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {searching && results.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-nm-text-muted">
                    Searching US Security Master...
                  </td>
                </tr>
              ) : (
                results.map((r) => (
                  <tr key={r.ticker} className="hover:bg-nm-bg-hover">
                    <td className="py-2 pr-3 font-mono font-semibold text-nm-text-primary">{r.displayTicker}</td>
                    <td className="py-2 pr-3 text-nm-text-secondary max-w-[260px] truncate">{r.companyName}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-nm-text-secondary">{r.exchange}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px]',
                          r.listingStatus === 'Delisted'
                            ? 'bg-nm-red/15 text-nm-red'
                            : r.securityType === 'ADR'
                              ? 'bg-nm-blue/15 text-nm-blue'
                              : 'bg-nm-bg-elevated text-nm-text-secondary'
                        )}
                      >
                        {r.listingStatus === 'Delisted' ? 'Delisted' : r.shareClassLabel ?? r.securityType}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-nm-text-muted">{r.sector}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {r.price !== null ? `$${r.price.toFixed(2)}` : '—'}
                    </td>
                    <td
                      className={cn(
                        'py-2 pr-3 text-right font-mono tabular-nums font-semibold',
                        r.changePercent === null
                          ? 'text-nm-text-muted'
                          : r.changePercent >= 0
                            ? 'text-nm-green'
                            : 'text-nm-red'
                      )}
                    >
                      {r.changePercent !== null ? `${r.changePercent >= 0 ? '+' : ''}${r.changePercent.toFixed(2)}%` : '—'}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {formatUsd(r.marketCap, true)}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => openInTerminal(r.ticker)}
                        className="rounded border border-nm-border bg-nm-bg-secondary px-2.5 py-1 text-[11px] font-medium text-nm-green hover:border-nm-green cursor-pointer"
                      >
                        {r.tradable ? 'Trade' : 'Inspect'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
