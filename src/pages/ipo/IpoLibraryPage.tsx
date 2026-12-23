import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calculator,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  IpoListSummary,
  IpoMarketSegment,
  IpoResearchCompleteness,
  IpoYearCoverageEntry,
} from '../../types/ipo';
import { formatIpoDateIST } from '../../utils/ipoCalculations';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import { IpoCompletenessBadge, IpoStatusBadge } from '../../components/ipo/IpoStatusBadge';
import { IpoCalculatorPanel } from '../../components/ipo/IpoCalculatorPanel';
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

type LibraryCategory = 'past' | 'all' | 'enriched';
type LibrarySort = 'date' | 'name' | 'issue_size' | 'completeness';

const VALID_COMPLETENESS: IpoResearchCompleteness[] = [
  'research_complete',
  'financials_verified',
  'partially_enriched',
  'documents_available',
  'metadata_only',
  'manual_review_required',
  'source_unavailable',
];

export function IpoLibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const rawCategory = searchParams.get('category');
  const initialCategory: LibraryCategory =
    rawCategory === 'all' || rawCategory === 'enriched' ? rawCategory : 'past';
  const rawSort = searchParams.get('sort');
  const initialSort: LibrarySort =
    rawSort === 'completeness' || rawSort === 'name' || rawSort === 'issue_size' ? rawSort : 'date';
  const rawCompleteness = searchParams.get('completeness');
  const initialCompleteness: 'all' | IpoResearchCompleteness =
    rawCompleteness && VALID_COMPLETENESS.includes(rawCompleteness as IpoResearchCompleteness)
      ? (rawCompleteness as IpoResearchCompleteness)
      : 'all';

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [category, setCategory] = useState<LibraryCategory>(initialCategory);
  const [completeness, setCompleteness] = useState<'all' | IpoResearchCompleteness>(initialCompleteness);
  const [segment, setSegment] = useState<'all' | IpoMarketSegment>('all');
  const [year, setYear] = useState(searchParams.get('year') || '');
  const [sort, setSort] = useState<LibrarySort>(initialSort);
  const [dir, setDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1));
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [showCalculator, setShowCalculator] = useState(false);

  const [data, setData] = useState<IssuesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('category', category);
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      params.set('sort', sort);
      params.set('dir', dir);
      if (query.trim()) params.set('q', query.trim());
      if (segment !== 'all') params.set('segment', segment);
      if (year) params.set('year', year);
      if (completeness !== 'all') params.set('completeness', completeness);

      const res = await fetch(`/api/ipo/issues?${params.toString()}`);
      if (!res.ok) throw new Error(`Failed to load IPO archive (HTTP ${res.status})`);
      setData((await res.json()) as IssuesResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load past IPO archive.');
    } finally {
      setLoading(false);
    }
  }, [category, completeness, query, segment, year, sort, dir, page, pageSize]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadLibrary();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadLibrary]);

  const syncUrlYear = (nextYear: string) => {
    setYear(nextYear);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (nextYear) next.set('year', nextYear);
    else next.delete('year');
    next.set('page', '1');
    setSearchParams(next, { replace: true });
  };

  const resetAll = () => {
    setQuery('');
    setCategory('past');
    setCompleteness('all');
    setSegment('all');
    setYear('');
    setSort('date');
    setDir('desc');
    setPage(1);
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="font-mono text-[10px] uppercase tracking-wider text-nm-blue">
            IPO Intelligence Centre · Research &amp; Historical Archive
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Past IPOs &amp; Research Library
          </h1>
          <p className="max-w-3xl text-xs sm:text-sm text-nm-text-secondary">
            Filter every SEBI-indexed offering by research completeness, year, or segment. Parsed dossiers include restated financials, risk disclosures, proceeds, and official PDF page citations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCalculator((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 text-xs font-medium text-nm-text-primary hover:border-nm-blue/50 shrink-0 cursor-pointer"
        >
          <Calculator className="h-3.5 w-3.5 text-nm-blue" />
          <span>{showCalculator ? 'Hide RHP Calculator' : 'Open RHP Calculator'}</span>
        </button>
      </header>

      <IpoShellNav />

      {showCalculator && <IpoCalculatorPanel />}

      {/* Year-wise Coverage Selector */}
      {data?.facets.yearWiseCoverage && data.facets.yearWiseCoverage.length > 0 && (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-nm-text-primary">Filter by Year (actual SQLite archive counts)</span>
            {year && (
              <button
                type="button"
                onClick={() => syncUrlYear('')}
                className="text-nm-blue hover:underline cursor-pointer"
              >
                All years
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => syncUrlYear('')}
              className={cn(
                'shrink-0 rounded border px-2.5 py-1 text-[11px] font-medium cursor-pointer',
                !year
                  ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              All ({data.totalRecords.toLocaleString('en-IN')})
            </button>
            {data.facets.yearWiseCoverage.map((row) => {
              const active = year === String(row.year);
              const countShown =
                category === 'enriched'
                  ? (row.enrichedCount ?? 0)
                  : category === 'past'
                    ? row.prospectusCount
                    : row.total;
              return (
                <button
                  key={row.year}
                  type="button"
                  onClick={() => syncUrlYear(String(row.year))}
                  className={cn(
                    'shrink-0 rounded border px-2.5 py-1 text-[11px] font-mono tabular-nums cursor-pointer',
                    active
                      ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue font-semibold'
                      : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {row.year} ({countShown})
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Search & Controls */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="h-3.5 w-3.5 text-nm-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search company name across all years…"
              className="h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as LibraryCategory);
              setPage(1);
            }}
            aria-label="Scope"
            className="h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="past">Past / Prospectus Only</option>
            <option value="enriched">Research Enriched Only</option>
            <option value="all">All Stages (incl. DRHP/RHP)</option>
          </select>

          <select
            value={completeness}
            onChange={(e) => {
              setCompleteness(e.target.value as 'all' | IpoResearchCompleteness);
              setPage(1);
            }}
            aria-label="Research completeness"
            className="h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="all">All Research Levels</option>
            <option value="research_complete">Research Complete</option>
            <option value="financials_verified">Financials Verified</option>
            <option value="partially_enriched">Partially Enriched</option>
            <option value="documents_available">Docs Available Only</option>
            <option value="manual_review_required">Manual Review</option>
            <option value="source_unavailable">Source Unavailable</option>
          </select>

          <select
            value={segment}
            onChange={(e) => {
              setSegment(e.target.value as 'all' | IpoMarketSegment);
              setPage(1);
            }}
            aria-label="Segment"
            className="h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="all">All Segments</option>
            <option value="mainboard">Mainboard</option>
            <option value="sme">SME</option>
          </select>

          <select
            value={`${sort}:${dir}`}
            onChange={(e) => {
              const [nextSort, nextDir] = e.target.value.split(':') as [LibrarySort, 'desc' | 'asc'];
              setSort(nextSort);
              setDir(nextDir);
              setPage(1);
            }}
            aria-label="Sort results"
            className="h-9 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
          >
            <option value="completeness:desc">Most Complete First</option>
            <option value="date:desc">Newest Filing First</option>
            <option value="date:asc">Oldest Filing First</option>
            <option value="name:asc">Company Name (A–Z)</option>
            <option value="name:desc">Company Name (Z–A)</option>
            <option value="issue_size:desc">Largest Issue Size First</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-nm-text-muted">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Showing {data?.items.length ?? 0} of {data?.totalMatching.toLocaleString('en-IN') ?? 0} matching records
              {data ? ` (total archive: ${data.totalRecords.toLocaleString('en-IN')})` : ''}
            </span>
            <select
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value) === 50 ? 50 : 25);
                setPage(1);
              }}
              aria-label="Rows per page"
              className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-1.5 py-0.5 text-[11px] text-nm-text-secondary focus:outline-none"
            >
              <option value="25">25 / page</option>
              <option value="50">50 / page</option>
            </select>
          </div>
          {(query || segment !== 'all' || year || category !== 'past' || completeness !== 'all') && (
            <button
              type="button"
              onClick={resetAll}
              className="text-nm-blue hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {loading && (
        <div className="h-64 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      )}

      {!loading && error && (
        <div className="rounded-md border border-nm-red/40 bg-nm-red/10 p-4 text-xs text-nm-text-primary flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadLibrary()}
            className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 py-1 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-center space-y-2 text-xs">
          <p className="font-semibold text-nm-text-primary">No historical IPO records match these filters</p>
          <p className="text-nm-text-secondary">
            Note: Exchange-only SME listings (NSE Emerge / BSE SME) are incomplete because exchange terms restrict automated extraction.
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="mt-2 inline-flex h-8 items-center rounded border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-primary cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-md border border-nm-border-subtle bg-nm-bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase tracking-wider text-nm-text-muted">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Issuer &amp; Research Depth</th>
                  <th className="px-3 py-2.5 font-medium">Status / Stage</th>
                  <th className="px-3 py-2.5 font-medium hidden sm:table-cell">Segment</th>
                  <th className="px-3 py-2.5 font-medium">Filing / Listing Date</th>
                  <th className="px-3 py-2.5 font-medium text-right hidden md:table-cell">Issue Size</th>
                  <th className="px-3 py-2.5 font-medium text-right hidden lg:table-cell">Open Return</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Links</th>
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
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-nm-text-muted">
                        <IpoCompletenessBadge completeness={item.completeness} />
                        <span>{item.industry}</span>
                        {item.financialPeriodsCount > 0 && (
                          <span className="font-mono text-[10px] text-nm-text-secondary">
                            · {item.financialPeriodsCount} periods
                          </span>
                        )}
                        {item.riskCount > 0 && (
                          <span className="font-mono text-[10px] text-nm-text-secondary">
                            · {item.riskCount} risks
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <IpoStatusBadge status={item.issue.status} />
                    </td>
                    <td className="px-3 py-3 uppercase font-mono text-[10px] text-nm-text-secondary hidden sm:table-cell">
                      {item.issue.marketSegment}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-nm-text-secondary whitespace-nowrap">
                      {formatIpoDateIST(item.latestFilingDate ?? item.issue.listingDate, true)}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-right text-nm-text-primary whitespace-nowrap hidden md:table-cell">
                      {item.issue.totalIssueSizeCr !== null
                        ? `₹${item.issue.totalIssueSizeCr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} Cr`
                        : '—'}
                    </td>
                    <td
                      className={cn(
                        'px-3 py-3 font-mono tabular-nums text-right whitespace-nowrap hidden lg:table-cell',
                        item.listingGainOpenPct !== null && item.listingGainOpenPct > 0
                          ? 'text-nm-green font-medium'
                          : item.listingGainOpenPct !== null && item.listingGainOpenPct < 0
                            ? 'text-nm-red font-medium'
                            : 'text-nm-text-muted'
                      )}
                    >
                      {item.listingGainOpenPct !== null
                        ? `${item.listingGainOpenPct > 0 ? '+' : ''}${item.listingGainOpenPct.toFixed(1)}%`
                        : '—'}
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
                          <span>Open</span>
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
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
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
