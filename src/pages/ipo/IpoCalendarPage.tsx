import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Search } from 'lucide-react';
import type { IpoListSummary, IpoMarketSegment, IpoYearCoverageEntry } from '../../types/ipo';
import { formatIpoDateIST } from '../../utils/ipoCalculations';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import { IpoCompletenessBadge, IpoStatusBadge } from '../../components/ipo/IpoStatusBadge';
import { cn } from '../../utils/cn';

interface IssuesResponse {
  totalRecords: number;
  totalMatching: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: IpoListSummary[];
  facets: {
    industries: string[];
    years: string[];
    yearWiseCoverage?: IpoYearCoverageEntry[];
  };
}

type PipelineFilter = 'all' | 'upcoming' | 'rhp' | 'drhp' | 'open';

export function IpoCalendarPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStage = (searchParams.get('stage') as PipelineFilter) || 'all';

  const [pipelineTab, setPipelineTab] = useState<PipelineFilter>(
    ['all', 'upcoming', 'rhp', 'drhp', 'open'].includes(initialStage) ? initialStage : 'all'
  );
  const [segment, setSegment] = useState<'all' | IpoMarketSegment>('all');
  const [year, setYear] = useState(searchParams.get('year') || '');
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1));
  const [data, setData] = useState<IssuesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', '25');
      if (pipelineTab === 'open') {
        params.set('category', 'open');
      } else if (pipelineTab === 'upcoming') {
        params.set('category', 'upcoming');
      } else if (pipelineTab === 'rhp') {
        params.set('category', 'rhp_filed');
      } else if (pipelineTab === 'drhp') {
        params.set('category', 'pipeline');
        params.set('stage', 'drhp');
      } else {
        params.set('category', 'pipeline');
      }
      if (query.trim()) params.set('q', query.trim());
      if (segment !== 'all') params.set('segment', segment);
      if (year) params.set('year', year);

      const res = await fetch(`/api/ipo/issues?${params.toString()}`);
      if (!res.ok) throw new Error(`Failed to load IPO pipeline (HTTP ${res.status})`);
      setData((await res.json()) as IssuesResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load open & upcoming IPOs.');
    } finally {
      setLoading(false);
    }
  }, [pipelineTab, query, segment, year, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadIssues();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadIssues]);

  const selectTab = (tab: PipelineFilter) => {
    setPipelineTab(tab);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    next.set('stage', tab);
    next.set('page', '1');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="font-mono text-[10px] uppercase tracking-wider text-nm-blue">
          IPO Intelligence Centre · Current &amp; Filing Pipeline
        </div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
          Open, Confirmed Upcoming &amp; Filing Pipeline
        </h1>
        <p className="max-w-3xl text-xs sm:text-sm text-nm-text-secondary">
          Strict stage separation: DRHP draft filings are never classified as upcoming IPOs, and undated RHP filings remain separate from confirmed upcoming bidding windows. Dates are never guessed.
        </p>
      </header>

      <IpoShellNav />

      {/* Live Official Verification Links */}
      <section className="rounded-md border border-nm-blue/30 bg-nm-blue/[0.06] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5 text-nm-text-secondary">
          <div className="font-semibold text-nm-text-primary">
            Verify Live Bidding Windows Officially
          </div>
          <p className="text-[11px]">
            NSE/BSE restrict automated scraping of intraday bid books. Confirm real-time open/close dates directly on official exchange portals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="https://www.nseindia.in/market-data/all-upcoming-issues-ipo"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 text-[11px] font-medium text-nm-text-primary hover:border-nm-blue"
          >
            <span>NSE Live</span>
            <ExternalLink className="h-3 w-3 text-nm-blue" />
          </a>
          <a
            href="https://www.bseindia.com/publicissue.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 text-[11px] font-medium text-nm-text-primary hover:border-nm-blue"
          >
            <span>BSE Public Issues</span>
            <ExternalLink className="h-3 w-3 text-nm-blue" />
          </a>
          <a
            href="https://www.sebi.gov.in/filings/public-issues.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 text-[11px] font-medium text-nm-text-primary hover:border-nm-blue"
          >
            <span>SEBI Filings</span>
            <ExternalLink className="h-3 w-3 text-nm-blue" />
          </a>
        </div>
      </section>

      {/* Filters */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['all', 'All Pipeline (RHP + DRHP)'],
            ['upcoming', 'Confirmed Upcoming'],
            ['rhp', 'RHP Filed — Dates Awaited'],
            ['drhp', 'DRHP Draft Filed'],
            ['open', 'Open Now'],
          ] as Array<[PipelineFilter, string]>).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => selectTab(val)}
              className={cn(
                'h-8 rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                pipelineTab === val
                  ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-nm-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search pipeline issuer…"
              className="h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <select
            value={segment}
            onChange={(e) => {
              setSegment(e.target.value as 'all' | IpoMarketSegment);
              setPage(1);
            }}
            aria-label="Filter by segment"
            className="h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="all">All Segments</option>
            <option value="mainboard">Mainboard</option>
            <option value="sme">SME</option>
          </select>

          <select
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by filing year"
            className="h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="">All Filing Years</option>
            {(data?.facets.years ?? []).map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <div className="text-[11px] text-nm-text-muted">
          Showing {data?.items.length ?? 0} of {data?.totalMatching.toLocaleString('en-IN') ?? 0} matching filings
          {data && data.totalPages > 1 ? ` · Page ${data.page} of ${data.totalPages}` : ''}.
        </div>
      </section>

      {loading && (
        <div className="h-44 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      )}

      {!loading && error && (
        <div className="rounded-md border border-nm-red/40 bg-nm-red/10 p-4 text-xs text-nm-text-primary flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadIssues()}
            className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 py-1 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-center space-y-2 text-xs">
          <p className="font-semibold text-nm-text-primary">
            {pipelineTab === 'open'
              ? 'No live open IPOs currently flagged in the local SEBI filing index'
              : pipelineTab === 'upcoming'
                ? 'No confirmed upcoming bidding windows in the local database'
                : 'No pipeline filings match these filters'}
          </p>
          <p className="text-nm-text-secondary max-w-xl mx-auto">
            {pipelineTab === 'open' || pipelineTab === 'upcoming'
              ? 'Only IPOs with verified, announced bidding dates appear here. Undated RHP filings are listed under "RHP Filed — Dates Awaited" and drafts under "DRHP Draft Filed". Check NSE/BSE above for intraday confirmations.'
              : 'Try switching tabs or resetting the year/search filter.'}
          </p>
          {pipelineTab === 'upcoming' && (
            <button
              type="button"
              onClick={() => selectTab('rhp')}
              className="mt-2 inline-flex h-8 items-center rounded border border-nm-blue/40 bg-nm-blue/10 px-3 text-xs text-nm-blue cursor-pointer"
            >
              View RHP Filed — Dates Awaited
            </button>
          )}
        </div>
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-md border border-nm-border-subtle bg-nm-bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase tracking-wider text-nm-text-muted">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Issuer</th>
                  <th className="px-3 py-2.5 font-medium">Stage &amp; Research</th>
                  <th className="px-3 py-2.5 font-medium hidden sm:table-cell">Segment</th>
                  <th className="px-3 py-2.5 font-medium">SEBI Filing Date</th>
                  <th className="px-3 py-2.5 font-medium hidden md:table-cell">Price Band</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Official Filing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {data.items.map((item) => (
                  <tr key={item.issue.id} className="hover:bg-nm-bg-secondary/40 transition-colors">
                    <td className="px-3.5 py-3">
                      <Link
                        to={`/ipo/${item.issue.slug}`}
                        className="font-semibold text-nm-text-primary hover:text-nm-blue"
                      >
                        {item.issue.displayName}
                      </Link>
                      <div className="text-[11px] text-nm-text-muted">
                        {item.industry}
                        {item.financialPeriodsCount > 0 ? ` · ${item.financialPeriodsCount} fin. periods` : ''}
                        {item.riskCount > 0 ? ` · ${item.riskCount} risks` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <IpoStatusBadge status={item.issue.status} />
                        <IpoCompletenessBadge completeness={item.completeness} />
                      </div>
                    </td>
                    <td className="px-3 py-3 uppercase font-mono text-[10px] text-nm-text-secondary hidden sm:table-cell">
                      {item.issue.marketSegment}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-nm-text-secondary whitespace-nowrap">
                      {formatIpoDateIST(item.latestFilingDate, true)}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-nm-text-secondary whitespace-nowrap hidden md:table-cell">
                      {item.issue.priceBandLow !== null && item.issue.priceBandHigh !== null
                        ? `₹${item.issue.priceBandLow}–${item.issue.priceBandHigh}`
                        : 'Dates / band awaited'}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        {item.latestFilingUrl && (
                          <a
                            href={item.latestFilingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-nm-text-muted hover:text-nm-blue"
                          >
                            <span>SEBI</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <Link
                          to={`/ipo/${item.issue.slug}`}
                          className="inline-flex items-center gap-1 text-[11px] text-nm-blue font-medium hover:underline"
                        >
                          <span>Dossier</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 text-nm-text-primary disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>
              <span className="font-mono text-[11px] text-nm-text-muted">
                Page {data.page} of {data.totalPages} ({data.totalMatching.toLocaleString('en-IN')} records)
              </span>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="inline-flex h-8 items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 text-nm-text-primary disabled:opacity-40 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
