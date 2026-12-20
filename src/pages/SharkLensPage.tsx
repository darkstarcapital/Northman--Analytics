import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  Bell,
  Building2,
  ExternalLink,
  Filter,
  Globe,
  Landmark,
  Layers,
  Radar,
  Search,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  ChangeClassification,
  EvidenceClass,
  SharkLensOverviewResponse,
} from '../types/sharkLens';
import { filterMovements } from '../utils/sharkLensEngine';
import { AvailabilityBadge, ChangeTypeBadge, EvidenceClassBadge } from '../components/sharklens/EvidenceBadges';
import { InstitutionProfileView } from '../components/sharklens/InstitutionProfileView';
import { StockInstitutionalActivityPanel } from '../components/sharklens/StockInstitutionalActivityPanel';
import { AskNorthManAiButton } from '../components/ai/AskNorthManAiButton';
import { LearnTermButton } from '../components/learning/LearnTermButton';
import { cn } from '../utils/cn';

type SharkLensTab = 'overview' | 'movements' | 'india' | 'us' | 'consensus' | 'global';

const TABS: Array<{ id: SharkLensTab; label: string }> = [
  { id: 'overview', label: 'Institutional Overview' },
  { id: 'movements', label: 'Movements & Signals' },
  { id: 'india', label: 'India (FII/DII · AMFI · Deals)' },
  { id: 'us', label: 'US (SEC 13F · Insiders)' },
  { id: 'consensus', label: 'Consensus Tracker' },
  { id: 'global', label: 'Global Coverage Matrix' },
];

function formatUsdCompact(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${Math.round(v).toLocaleString('en-US')}`;
}

export function SharkLensPage() {
  const { institutionId } = useParams<{ institutionId?: string }>();
  const [data, setData] = useState<SharkLensOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SharkLensTab>('overview');

  // Module 9 Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [marketFilter, setMarketFilter] = useState<'All' | 'US' | 'India'>('All');
  const [sectorFilter, setSectorFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [evidenceFilter, setEvidenceFilter] = useState<'All' | EvidenceClass>('All');
  const [changeFilter, setChangeFilter] = useState<'All' | ChangeClassification>('All');

  // Direct Insider / 13D Stock Inspector (Module 4 US Insiders & Module 8 Bridge)
  const [insiderMarket, setInsiderMarket] = useState<'global' | 'india'>('global');
  const [insiderSymbol, setInsiderSymbol] = useState('AAPL');
  const [inspectedStock, setInspectedStock] = useState<{ market: 'global' | 'india'; symbol: string }>({
    market: 'global',
    symbol: 'AAPL',
  });

  useEffect(() => {
    if (institutionId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch('/api/shark-lens/overview', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load Shark Lens intelligence engine.');
        return res.json() as Promise<SharkLensOverviewResponse>;
      })
      .then((json) => setData(json))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError((err as Error).message || 'Shark Lens upstream sync error.');
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [institutionId]);

  const sectors = useMemo(() => {
    if (!data) return ['All'];
    const set = new Set<string>();
    for (const m of data.movements) {
      if (m.sector) set.add(m.sector);
    }
    return ['All', ...Array.from(set).sort()];
  }, [data]);

  const filteredMovements = useMemo(() => {
    if (!data) return [];
    return filterMovements(data.movements, {
      q: searchQuery,
      market: marketFilter,
      sector: sectorFilter,
      category: categoryFilter,
      evidenceClass: evidenceFilter,
      changeType: changeFilter,
    });
  }, [data, searchQuery, marketFilter, sectorFilter, categoryFilter, evidenceFilter, changeFilter]);

  if (institutionId) {
    return <InstitutionProfileView institutionId={institutionId} />;
  }

  return (
    <div className="space-y-5">
      {/* Page Hero Banner */}
      <header className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="inline-flex items-center gap-1.5 rounded border border-nm-green/40 bg-nm-green/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.06em] text-nm-green">
                <Radar className="h-3.5 w-3.5" />
                <span>SHARK LENS</span>
              </span>
              <span className="text-nm-text-muted">·</span>
              <span className="text-nm-text-secondary">Public Institutional &amp; Regulatory Disclosures</span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-nm-text-primary">
              SHARK LENS
            </h1>
            <p className="text-xs sm:text-sm text-nm-text-secondary">
              Follow Institutional Capital. Understand Market Movements.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-nm-text-muted">
            {data && (
              <span>
                Retrieved {data.retrievedAt.slice(0, 16).replace('T', ' ')} UTC
              </span>
            )}
            <AskNorthManAiButton
              context={{
                sourcePage: 'Shark Lens',
                assetClass: 'shark_lens',
                market: inspectedStock.market,
                symbolOrId: inspectedStock.symbol,
                label: `Shark Lens · ${inspectedStock.symbol}`,
                suggestedPrompt: `Investigate Shark Lens institutional flows, FII/DII/13F filings, and insider disclosures for ${inspectedStock.symbol}.`,
              }}
            />
          </div>
        </div>

        {/* 4 Evidence Category Legend (Module 10 Transparency Standard) */}
        <details className="sm:hidden border-t border-nm-border-subtle pt-2.5 group">
          <summary className="flex min-h-[36px] cursor-pointer list-none items-center justify-between text-[11.5px] font-medium text-nm-text-secondary">
            <span>Evidence Classification Legend (4 Categories)</span>
            <span className="text-nm-text-muted group-open:hidden">Show</span>
            <span className="text-nm-text-muted hidden group-open:inline">Hide</span>
          </summary>
          <div className="mt-2 grid grid-cols-1 gap-2">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
              <EvidenceClassBadge evidenceClass="CONFIRMED DISCLOSED TRANSACTION" />
              <div className="text-[11px] text-nm-text-muted">
                SEC Form 4 insider trades, Bulk/Block deals, SC 13D/13G filings.
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
              <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
              <div className="text-[11px] text-nm-text-muted">
                Periodic SEC Form 13F-HR &amp; Mutual Fund scheme ownership updates (lagged).
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
              <EvidenceClassBadge evidenceClass="AGGREGATE MARKET FLOW" />
              <div className="text-[11px] text-nm-text-muted">
                NSE/BSE/NSDL exchange-level FII/FPI vs DII market cash-flow summaries.
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
              <EvidenceClassBadge evidenceClass="DERIVED INSTITUTIONAL SIGNAL" />
              <div className="text-[11px] text-nm-text-muted">
                Multi-filing consensus computed from verified regulatory disclosures.
              </div>
            </div>
          </div>
        </details>

        <div className="hidden sm:grid sm:grid-cols-2 xl:grid-cols-4 gap-2 pt-2 border-t border-nm-border-subtle">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
            <EvidenceClassBadge evidenceClass="CONFIRMED DISCLOSED TRANSACTION" />
            <div className="text-[11px] text-nm-text-muted">
              SEC Form 4 insider trades, Bulk/Block deals, SC 13D/13G filings.
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
            <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
            <div className="text-[11px] text-nm-text-muted">
              Periodic SEC Form 13F-HR &amp; Mutual Fund scheme ownership updates (lagged).
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
            <EvidenceClassBadge evidenceClass="AGGREGATE MARKET FLOW" />
            <div className="text-[11px] text-nm-text-muted">
              NSE/BSE/NSDL exchange-level FII/FPI vs DII market cash-flow summaries.
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1">
            <EvidenceClassBadge evidenceClass="DERIVED INSTITUTIONAL SIGNAL" />
            <div className="text-[11px] text-nm-text-muted">
              Multi-filing consensus computed from verified regulatory disclosures.
            </div>
          </div>
        </div>
      </header>

      {/* Module Tabs */}
      <nav
        aria-label="Shark Lens intelligence modules"
        className="flex items-center gap-4 md:gap-2 overflow-x-auto no-scrollbar border-b border-nm-border-subtle md:pb-2"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={cn(
              'border-b-2 md:border-b md:rounded-md md:border px-0.5 md:px-3.5 min-h-[42px] md:min-h-0 md:py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
              activeTab === t.id
                ? 'border-nm-green md:border-nm-green/40 md:bg-nm-bg-elevated text-nm-green'
                : 'border-transparent md:border-nm-border-subtle md:bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="h-56 animate-pulse rounded-md border border-nm-border-subtle bg-nm-bg-card" />
            <div className="h-56 animate-pulse rounded-md border border-nm-border-subtle bg-nm-bg-card" />
          </div>
          <div className="h-80 animate-pulse rounded-md border border-nm-border-subtle bg-nm-bg-card" />
        </div>
      ) : error || !data ? (
        <div className="rounded-md border border-nm-red/40 bg-nm-bg-card p-6 text-xs text-nm-red">
          {error ?? 'Shark Lens service temporarily unavailable.'}
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Two-Column India vs US Overview */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* India FII/DII + AMFI Card */}
                <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                      <Activity className="h-4 w-4 text-nm-amber" />
                      <span>India Institutional Flows (FII/FPI vs DII &amp; AMFI)</span>
                      <LearnTermButton term="FII Flows" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <EvidenceClassBadge evidenceClass="AGGREGATE MARKET FLOW" />
                      <AvailabilityBadge status={data.india.fiiDiiStatus} />
                    </div>
                  </div>

                  {data.india.fiiDiiRows.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-nm-border-subtle text-[10px] uppercase text-nm-text-muted">
                            <th className="py-1.5 pr-2">Category</th>
                            <th className="py-1.5 px-2">Date</th>
                            <th className="py-1.5 px-2 text-right">Gross Buy (₹ Cr)</th>
                            <th className="py-1.5 px-2 text-right">Gross Sell (₹ Cr)</th>
                            <th className="py-1.5 pl-2 text-right">Net (₹ Cr)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                          {data.india.fiiDiiRows.map((r, i) => (
                            <tr key={`${r.category}-${i}`}>
                              <td className="py-2 pr-2 font-sans font-semibold text-nm-text-primary">{r.category}</td>
                              <td className="py-2 px-2 text-nm-text-secondary">{r.date}</td>
                              <td className="py-2 px-2 text-right text-nm-text-primary">{r.buyValueCr?.toLocaleString('en-IN') ?? '—'}</td>
                              <td className="py-2 px-2 text-right text-nm-text-primary">{r.sellValueCr?.toLocaleString('en-IN') ?? '—'}</td>
                              <td className={cn('py-2 pl-2 text-right font-semibold', (r.netValueCr ?? 0) >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                                {r.netValueCr !== null ? `${r.netValueCr >= 0 ? '+' : ''}${r.netValueCr.toLocaleString('en-IN')}` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="rounded border border-nm-amber/30 bg-nm-bg-secondary p-3.5 space-y-2 text-xs">
                      <div className="font-semibold text-nm-amber">NSE / BSE Daily Cash Flow Notice</div>
                      <p className="text-[11px] text-nm-text-secondary leading-relaxed">{data.india.fiiDiiNotice}</p>
                      <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
                        <a
                          href="https://www.nseindia.com/reports/fii-dii"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                        >
                          <span>NSE FII/DII Official</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <a
                          href="https://www.fpi.nsdl.co.in/web/Reports/Latest.aspx"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                        >
                          <span>NSDL FPI Daily Stats</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-nm-text-muted">AMFI Live Registry:</span>{' '}
                      <span className="font-mono font-semibold text-nm-green">
                        {data.india.amfi.totalAmcCount} AMCs · {data.india.amfi.totalSchemesParsed.toLocaleString('en-IN')} schemes
                      </span>
                      {data.india.amfi.latestNavDate && (
                        <span className="text-nm-text-muted font-mono ml-2">
                          (NAV date: {data.india.amfi.latestNavDate})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('india')}
                      className="text-xs text-nm-blue hover:underline cursor-pointer"
                    >
                      Explore India Module →
                    </button>
                  </div>
                </section>

                {/* US SEC 13F-HR Overview Card */}
                <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                      <Landmark className="h-4 w-4 text-nm-blue" />
                      <span>Global / US SEC EDGAR (13F-HR Filers)</span>
                      <LearnTermButton term="13F" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
                      <AvailabilityBadge status={data.us.secStatus} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.us.institutionsTracked.slice(0, 6).map((inst) => (
                      <Link
                        key={inst.id}
                        to={`/shark-lens/institutions/${encodeURIComponent(inst.id)}`}
                        className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 hover:border-nm-green/50 transition-colors block"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-semibold text-nm-text-primary">{inst.name}</span>
                          <span className="font-mono text-[10px] text-nm-blue shrink-0">
                            {formatUsdCompact(inst.officialTotalValueUsd)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono text-nm-text-muted">
                          <span className="whitespace-nowrap">Period {inst.latestReportPeriod ?? '—'}</span>
                          <span className="text-nm-green whitespace-nowrap">
                            +{inst.counts.newPositions} New · {inst.counts.increased} Inc
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-1 text-[11px] text-nm-text-muted">
                    <span>Quarterly 13F-HR snapshots include mandatory 45-day SEC reporting lag notice.</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('us')}
                      className="text-xs text-nm-blue hover:underline shrink-0 cursor-pointer"
                    >
                      All Filers &amp; Form 4 →
                    </button>
                  </div>
                </section>
              </div>

              {/* Consensus Highlights + Recent High-Conviction Movements */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <section className="xl:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary whitespace-nowrap">
                      Institutional Consensus
                    </h2>
                    <EvidenceClassBadge evidenceClass="DERIVED INSTITUTIONAL SIGNAL" />
                  </div>

                  {data.consensus.length === 0 ? (
                    <div className="py-6 text-xs text-nm-text-muted">No multi-institution overlap in current period.</div>
                  ) : (
                    <div className="space-y-2">
                      {data.consensus.slice(0, 7).map((c) => (
                        <div
                          key={`${c.market}:${c.symbol}`}
                          className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Link
                                to={
                                  c.market === 'India'
                                    ? `/stocks/${encodeURIComponent(c.symbol)}`
                                    : `/global/stocks/${encodeURIComponent(c.symbol)}`
                                }
                                className="font-mono text-xs font-bold text-nm-blue hover:underline"
                              >
                                {c.symbol}
                              </Link>
                              <span className="truncate text-xs text-nm-text-primary">{c.companyName}</span>
                            </div>
                            <div className="mt-1 text-[11px] text-nm-text-muted truncate">
                              {c.bullishInstitutionsCount} accumulating · {c.bearishInstitutionsCount} trimming
                            </div>
                          </div>
                          <span
                            className={cn(
                              'rounded border px-2 py-0.5 font-mono text-[10px] font-semibold shrink-0',
                              c.direction === 'NET ACCUMULATION'
                                ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                                : c.direction === 'NET DISTRIBUTION'
                                  ? 'border-nm-red/40 bg-nm-red/10 text-nm-red'
                                  : 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                            )}
                          >
                            {c.direction}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="xl:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
                      Latest Institutional Holding Changes
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('movements')}
                      className="text-xs text-nm-green hover:underline cursor-pointer"
                    >
                      Filter All ({data.movements.length}) →
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-nm-border-subtle text-[10px] uppercase text-nm-text-muted">
                          <th className="py-1.5 pr-2">Ticker</th>
                          <th className="py-1.5 px-2">Institution / Fund</th>
                          <th className="py-1.5 px-2">Change</th>
                          <th className="py-1.5 px-2 text-right">Value / Weight</th>
                          <th className="py-1.5 pl-2 text-right">Filed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nm-border-subtle">
                        {data.movements.slice(0, 9).map((m, idx) => (
                          <tr key={`${m.id}-${idx}`} className="hover:bg-nm-bg-elevated/50">
                            <td className="py-2 pr-2 font-mono font-semibold text-nm-blue">
                              <Link
                                to={
                                  m.market === 'India'
                                    ? `/stocks/${encodeURIComponent(m.symbol)}`
                                    : `/global/stocks/${encodeURIComponent(m.symbol)}`
                                }
                                className="hover:underline"
                              >
                                {m.symbol}
                              </Link>
                            </td>
                            <td className="py-2 px-2 text-nm-text-primary truncate max-w-[200px]">
                              {m.institutionId ? (
                                <Link
                                  to={`/shark-lens/institutions/${encodeURIComponent(m.institutionId)}`}
                                  className="hover:text-nm-green hover:underline"
                                >
                                  {m.institutionName}
                                </Link>
                              ) : (
                                m.institutionName
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <ChangeTypeBadge changeType={m.changeType} />
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-nm-text-primary">
                              {m.valueDisplay ?? '—'}
                            </td>
                            <td className="py-2 pl-2 text-right font-mono text-[11px] text-nm-text-muted">
                              {m.meta.filingDate ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: MOVEMENTS & SIGNAL ALERTS (MODULES 2 & 9) */}
          {activeTab === 'movements' && (
            <div className="space-y-4">
              {/* Informational Signal Summary Banner (Module 9 Alerts - Strictly Not Real-Time Deceptive) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    label: 'New Positions',
                    count: data.movements.filter((m) => m.changeType === 'NEW_POSITION').length,
                    filter: 'NEW_POSITION' as const,
                    icon: <TrendingUp className="h-4 w-4 text-nm-green" />,
                  },
                  {
                    label: 'Increased Holdings',
                    count: data.movements.filter((m) => m.changeType === 'INCREASED').length,
                    filter: 'INCREASED' as const,
                    icon: <Layers className="h-4 w-4 text-nm-blue" />,
                  },
                  {
                    label: 'Reduced Holdings',
                    count: data.movements.filter((m) => m.changeType === 'REDUCED').length,
                    filter: 'REDUCED' as const,
                    icon: <TrendingDown className="h-4 w-4 text-nm-amber" />,
                  },
                  {
                    label: 'Reported Exits',
                    count: data.movements.filter((m) => m.changeType === 'REPORTED_EXIT').length,
                    filter: 'REPORTED_EXIT' as const,
                    icon: <Bell className="h-4 w-4 text-nm-red" />,
                  },
                ].map((card) => (
                  <button
                    key={card.filter}
                    type="button"
                    onClick={() =>
                      setChangeFilter((prev) => (prev === card.filter ? 'All' : card.filter))
                    }
                    className={cn(
                      'rounded-md border p-3.5 text-left transition-colors cursor-pointer',
                      changeFilter === card.filter
                        ? 'border-nm-green/50 bg-nm-bg-elevated'
                        : 'border-nm-border-subtle bg-nm-bg-card hover:border-nm-border'
                    )}
                  >
                    <div className="flex items-center justify-between text-xs text-nm-text-secondary">
                      <span>{card.label}</span>
                      {card.icon}
                    </div>
                    <div className="mt-1 font-mono text-xl font-bold text-nm-text-primary">
                      {card.count}
                    </div>
                  </button>
                ))}
              </div>

              {/* Search & Multi-Facet Filter Bar */}
              <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-nm-text-primary">
                  <Filter className="h-3.5 w-3.5 text-nm-green" />
                  <span>Filter Institutional Disclosures (Periodic &amp; Event-Driven Filings)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                  <div className="lg:col-span-2 flex items-center gap-2 rounded border border-nm-border bg-nm-bg-secondary px-2.5 h-10 md:h-9">
                    <Search className="h-3.5 w-3.5 text-nm-text-muted shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Ticker, company, institution, AMC..."
                      className="w-full bg-transparent text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:outline-none"
                    />
                  </div>

                  <select
                    value={marketFilter}
                    onChange={(e) => setMarketFilter(e.target.value as 'All' | 'US' | 'India')}
                    className="h-10 md:h-9 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                  >
                    <option value="All">All Markets</option>
                    <option value="US">United States</option>
                    <option value="India">India</option>
                  </select>

                  <select
                    value={sectorFilter}
                    onChange={(e) => setSectorFilter(e.target.value)}
                    className="h-10 md:h-9 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                  >
                    {sectors.map((s) => (
                      <option key={s} value={s}>
                        {s === 'All' ? 'All Sectors' : s}
                      </option>
                    ))}
                  </select>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="h-10 md:h-9 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                  >
                    <option value="All">All Investor Categories</option>
                    <option value="Institutional Manager">Institutional Manager</option>
                    <option value="Hedge Fund">Hedge Fund</option>
                    <option value="Mutual Fund">Mutual Fund</option>
                  </select>

                  <select
                    value={evidenceFilter}
                    onChange={(e) => setEvidenceFilter(e.target.value as 'All' | EvidenceClass)}
                    className="h-10 md:h-9 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                  >
                    <option value="All">All Evidence Classes</option>
                    <option value="REPORTED HOLDING CHANGE">REPORTED HOLDING CHANGE</option>
                    <option value="CONFIRMED DISCLOSED TRANSACTION">CONFIRMED DISCLOSED TRANSACTION</option>
                    <option value="AGGREGATE MARKET FLOW">AGGREGATE MARKET FLOW</option>
                    <option value="DERIVED INSTITUTIONAL SIGNAL">DERIVED INSTITUTIONAL SIGNAL</option>
                  </select>
                </div>
              </div>

              {/* Results Table */}
              <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-nm-border-subtle text-[10px] uppercase tracking-[0.05em] text-nm-text-muted">
                      <th className="py-2 pr-3">Security</th>
                      <th className="py-2 px-3">Institution / Fund</th>
                      <th className="py-2 px-3">Market · Category</th>
                      <th className="py-2 px-3">Classification</th>
                      <th className="py-2 px-3 text-right">Shares Delta / %</th>
                      <th className="py-2 px-3 text-right">Position Value</th>
                      <th className="py-2 px-3">Evidence Class</th>
                      <th className="py-2 pl-3 text-right">Period / Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle">
                    {filteredMovements.slice(0, 100).map((m) => (
                      <tr key={m.id} className="hover:bg-nm-bg-elevated/60">
                        <td className="py-2.5 pr-3">
                          <Link
                            to={
                              m.market === 'India'
                                ? `/stocks/${encodeURIComponent(m.symbol)}`
                                : `/global/stocks/${encodeURIComponent(m.symbol)}`
                            }
                            className="font-mono font-semibold text-nm-blue hover:underline"
                          >
                            {m.symbol}
                          </Link>
                          <div className="text-[11px] text-nm-text-secondary truncate max-w-[160px]">{m.companyName}</div>
                        </td>
                        <td className="py-2.5 px-3 text-nm-text-primary">
                          {m.institutionId ? (
                            <Link
                              to={`/shark-lens/institutions/${encodeURIComponent(m.institutionId)}`}
                              className="font-medium hover:text-nm-green hover:underline"
                            >
                              {m.institutionName}
                            </Link>
                          ) : (
                            <span>{m.institutionName}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-nm-text-secondary">
                          {m.market} · {m.investorCategory}
                        </td>
                        <td className="py-2.5 px-3">
                          <ChangeTypeBadge changeType={m.changeType} />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                          {m.pctChange !== null
                            ? `${m.pctChange >= 0 ? '+' : ''}${m.pctChange.toFixed(1)}%`
                            : m.sharesDelta !== null
                              ? `${m.sharesDelta >= 0 ? '+' : ''}${Math.round(m.sharesDelta).toLocaleString('en-US')}`
                              : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                          {m.valueDisplay ?? '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <EvidenceClassBadge evidenceClass={m.meta.evidenceClass} />
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono text-[11px]">
                          <div className="text-nm-text-secondary">{m.meta.reportingPeriod ?? '—'}</div>
                          <a
                            href={m.meta.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-nm-blue hover:underline font-sans"
                          >
                            <span>Source</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: INDIA INSTITUTIONAL TRACKER (MODULE 3) */}
          {activeTab === 'india' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* FII/DII Panel */}
                <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
                    <h2 className="text-sm font-semibold text-nm-text-primary">
                      NSE / BSE Daily FII/FPI vs DII Cash Activity
                    </h2>
                    <AvailabilityBadge status={data.india.fiiDiiStatus} />
                  </div>
                  <p className="text-xs text-nm-text-secondary">{data.india.fiiDiiNotice}</p>
                  <div className="flex flex-wrap gap-2 pt-1 text-xs">
                    <a
                      href="https://www.nseindia.com/reports/fii-dii"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-nm-blue hover:border-nm-blue"
                    >
                      <span>NSE FII/DII Official Portal</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href="https://www.fpi.nsdl.co.in/web/Reports/Latest.aspx"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-nm-blue hover:border-nm-blue"
                    >
                      <span>NSDL FPI Daily Equity Flow</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </section>

                {/* Bulk vs Block Deals Panel */}
                <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
                    <h2 className="text-sm font-semibold text-nm-text-primary">
                      NSE &amp; BSE Bulk Deals / Block Deals
                    </h2>
                    <AvailabilityBadge status={data.india.bulkBlockStatus} />
                  </div>
                  <p className="text-xs text-nm-text-secondary">{data.india.bulkBlockNotice}</p>
                  <div className="flex flex-wrap gap-2 pt-1 text-xs">
                    <a
                      href="https://www.nseindia.com/market-data/large-deals"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-nm-blue hover:border-nm-blue"
                    >
                      <span>NSE Large Deals Archive</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href="https://www.bseindia.com/markets/equity/EQReports/bulk_deals.aspx"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-nm-blue hover:border-nm-blue"
                    >
                      <span>BSE Bulk / Block Deals</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </section>
              </div>

              {/* Live AMFI India Mutual Fund Registry */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                    <Building2 className="h-4 w-4 text-nm-green" />
                    <span>
                      AMFI India Mutual Fund Scheme Registry ({data.india.amfi.totalAmcCount} AMCs · {data.india.amfi.totalSchemesParsed.toLocaleString('en-IN')} Schemes)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <AvailabilityBadge status={data.india.amfi.status} />
                    <a
                      href={data.india.amfi.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-nm-blue hover:underline"
                    >
                      <span>Official AMFI NAV Feed</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <p className="text-[11px] text-nm-text-secondary">{data.india.amfi.coverageNote}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {data.india.amfi.topAmcs.map((amc) => (
                    <div key={amc.amcName} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-nm-text-primary truncate">{amc.amcName}</span>
                        <span className="font-mono text-[10px] text-nm-green shrink-0">
                          {amc.schemeCount} schemes
                        </span>
                      </div>
                      <div className="space-y-1 text-[11px]">
                        {amc.sampleSchemes.map((s) => (
                          <div key={s.schemeCode} className="flex justify-between gap-2 text-nm-text-secondary">
                            <span className="truncate">{s.schemeName}</span>
                            <span className="font-mono text-nm-text-primary shrink-0">₹{s.nav.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: US INSTITUTIONAL & INSIDERS (MODULE 4) */}
          {activeTab === 'us' && (
            <div className="space-y-5">
              {/* Institutional Managers Directory */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                    <Landmark className="h-4 w-4 text-nm-blue" />
                    <span>Tracked SEC Form 13F-HR Institutional Managers</span>
                  </div>
                  <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {data.us.institutionsTracked.map((inst) => (
                    <Link
                      key={inst.id}
                      to={`/shark-lens/institutions/${encodeURIComponent(inst.id)}`}
                      className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5 space-y-2 hover:border-nm-green/50 transition-colors"
                    >
                      <div className="text-xs font-semibold text-nm-text-primary line-clamp-2">{inst.name}</div>
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-nm-text-muted">{inst.investorCategory}</span>
                        <span className="text-nm-blue font-semibold">
                          {formatUsdCompact(inst.officialTotalValueUsd)}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-nm-text-secondary">
                        Period {inst.latestReportPeriod ?? '—'} · {inst.officialPositionsCount ?? 0} pos
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-mono">
                        <span className="text-nm-green">+{inst.counts.newPositions} New</span>
                        <span className="text-nm-blue">+{inst.counts.increased} Inc</span>
                        <span className="text-nm-amber">-{inst.counts.reduced} Red</span>
                        <span className="text-nm-red">×{inst.counts.exited} Exit</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>

              {/* Live Form 4 Corporate Insider & Stock Activity Lookup */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-nm-border-subtle pb-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                      <ShieldAlert className="h-4 w-4 text-nm-amber" />
                      <span>Corporate Insiders (SEC Form 4 / SEBI PIT) &amp; Stock Institutional Lookup</span>
                      <LearnTermButton term="Form 4" />
                    </div>
                    <p className="text-[11px] text-nm-text-muted">
                      Inspect real SEC Form 4 executive transactions, SC 13D/13G filings, and fund ownership for any US or Indian ticker.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!insiderSymbol.trim()) return;
                      setInspectedStock({
                        market: insiderMarket,
                        symbol: insiderSymbol.trim().toUpperCase(),
                      });
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <select
                      value={insiderMarket}
                      onChange={(e) => setInsiderMarket(e.target.value as 'global' | 'india')}
                      className="h-9 rounded border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary"
                    >
                      <option value="global">US / Global</option>
                      <option value="india">India (NSE/BSE)</option>
                    </select>
                    <input
                      type="text"
                      value={insiderSymbol}
                      onChange={(e) => setInsiderSymbol(e.target.value.toUpperCase())}
                      placeholder="AAPL, NVDA, RELIANCE..."
                      className="h-9 w-36 rounded border border-nm-border bg-nm-bg-secondary px-2.5 font-mono text-xs text-nm-text-primary uppercase"
                    />
                    <button
                      type="submit"
                      className="h-9 rounded bg-nm-green px-3.5 text-xs font-semibold text-white dark:text-nm-bg-primary cursor-pointer"
                    >
                      Inspect Filings
                    </button>
                  </form>
                </div>

                <StockInstitutionalActivityPanel
                  market={inspectedStock.market}
                  symbol={inspectedStock.symbol}
                />
              </section>
            </div>
          )}

          {/* TAB 5: INSTITUTIONAL CONSENSUS (MODULE 7) */}
          {activeTab === 'consensus' && (
            <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
                <div>
                  <h2 className="text-sm font-semibold text-nm-text-primary">
                    Multi-Institution Consensus &amp; Net Positioning
                  </h2>
                  <p className="text-[11px] text-nm-text-muted">
                    Securities held and adjusted across two or more tracked regulatory disclosures.
                  </p>
                </div>
                <EvidenceClassBadge evidenceClass="DERIVED INSTITUTIONAL SIGNAL" />
              </div>

              {data.consensus.length === 0 ? (
                <div className="py-8 text-xs text-nm-text-muted">
                  No overlapping multi-institution disclosures matched in this period.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.consensus.map((item) => (
                    <div
                      key={`${item.market}:${item.symbol}`}
                      className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            to={
                              item.market === 'India'
                                ? `/stocks/${encodeURIComponent(item.symbol)}`
                                : `/global/stocks/${encodeURIComponent(item.symbol)}`
                            }
                            className="font-mono text-sm font-bold text-nm-blue hover:underline"
                          >
                            {item.symbol}
                          </Link>
                          <div className="text-xs text-nm-text-primary">{item.companyName}</div>
                          <div className="text-[11px] text-nm-text-muted">
                            {item.country} · {item.sector}
                          </div>
                        </div>
                        <span
                          className={cn(
                            'rounded border px-2 py-0.5 font-mono text-[10px] font-semibold',
                            item.direction === 'NET ACCUMULATION'
                              ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                              : item.direction === 'NET DISTRIBUTION'
                                ? 'border-nm-red/40 bg-nm-red/10 text-nm-red'
                                : 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                          )}
                        >
                          {item.direction}
                        </span>
                      </div>

                      <div className="text-[11px] text-nm-text-secondary">{item.basisNote}</div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2">
                          <div className="text-nm-green font-semibold">
                            Accumulating ({item.bullishInstitutionsCount})
                          </div>
                          <div className="mt-1 text-nm-text-secondary line-clamp-2">
                            {item.institutionsBuying.join(', ') || 'None'}
                          </div>
                        </div>
                        <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2">
                          <div className="text-nm-red font-semibold">
                            Reducing / Exiting ({item.bearishInstitutionsCount})
                          </div>
                          <div className="mt-1 text-nm-text-secondary line-clamp-2">
                            {item.institutionsSelling.join(', ') || 'None'}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 6: GLOBAL COUNTRY REGULATORY TRANSPARENCY MATRIX (MODULE 5) */}
          {activeTab === 'global' && (
            <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
                  <Globe className="h-4 w-4 text-nm-blue" />
                  <span>Global Institutional Disclosure Matrix &amp; Regulatory Transparency</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.globalSources.map((src) => (
                  <div key={src.code} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-nm-text-primary">{src.country}</h3>
                        <div className="text-[11px] text-nm-blue">{src.regulator}</div>
                      </div>
                      <AvailabilityBadge status={src.availabilityStatus} />
                    </div>

                    <div className="space-y-1 text-[11px]">
                      <div>
                        <span className="text-nm-text-muted">Primary Filings: </span>
                        <span className="text-nm-text-primary">{src.primaryFilings}</span>
                      </div>
                      <div>
                        <span className="text-nm-text-muted">Cadence &amp; Lag: </span>
                        <span className="text-nm-text-secondary">
                          {src.reportingFrequency} — {src.typicalFilingLag}
                        </span>
                      </div>
                      <div>
                        <span className="text-nm-text-muted">Investor Scope: </span>
                        <span className="text-nm-text-secondary">{src.investorTypesCovered}</span>
                      </div>
                      <div>
                        <span className="text-nm-amber">Known Limitations: </span>
                        <span className="text-nm-text-secondary">{src.limitations}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {src.officialLinks.map((lnk) => (
                        <a
                          key={lnk.url}
                          href={lnk.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 py-1 text-[11px] text-nm-blue hover:border-nm-blue"
                        >
                          <span>{lnk.label}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
