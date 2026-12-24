import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ExternalLink,
  Info,
  Newspaper,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { IpoListSummary, IpoOverviewResponse } from '../../types/ipo';
import { formatIpoDateIST } from '../../utils/ipoCalculations';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import { IpoCompletenessBadge, IpoDataStatusBadge, IpoStatusBadge } from '../../components/ipo/IpoStatusBadge';
import { cn } from '../../utils/cn';

const OFFICIAL_PORTALS = [
  {
    label: 'SEBI Public Issues',
    detail: 'Official DRHP, RHP & final prospectus filings',
    url: 'https://www.sebi.gov.in/filings/public-issues.html',
  },
  {
    label: 'NSE Live Issues',
    detail: 'Current IPOs, subscription & live bids',
    url: 'https://www.nseindia.in/market-data/all-upcoming-issues-ipo',
  },
  {
    label: 'BSE Public Issues',
    detail: 'Mainboard book-building & notices',
    url: 'https://www.bseindia.com/publicissue.html',
  },
  {
    label: 'BSE SME Platform',
    detail: 'SME filings & listing notices',
    url: 'https://www.bsesme.com/PublicIssues/SMEIPODRHP.aspx',
  },
];

function formatPriceBand(issue: IpoListSummary['issue']): string {
  if (issue.issuePrice !== null) {
    return `₹${issue.issuePrice.toLocaleString('en-IN')}`;
  }
  if (issue.priceBandLow !== null && issue.priceBandHigh !== null) {
    return `₹${issue.priceBandLow.toLocaleString('en-IN')}–₹${issue.priceBandHigh.toLocaleString('en-IN')}`;
  }
  return 'Awaited';
}

function formatIssueSize(cr: number | null): string {
  if (cr === null) return 'Pending RHP';
  return `₹${cr.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
}

function formatReturnPct(val: number | null): string {
  if (val === null) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

export function IpoOverviewPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<IpoOverviewResponse | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ipo/overview');
      if (!res.ok) {
        throw new Error(`Unable to load IPO overview (HTTP ${res.status})`);
      }
      const payload = (await res.json()) as IpoOverviewResponse;
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load IPO overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleRefreshFeeds = async () => {
    setRefreshing(true);
    setRefreshMsg(null);
    try {
      const res = await fetch('/api/ipo/sources/refresh', { method: 'POST' });
      const body = (await res.json()) as {
        message?: string;
        announcementsCount?: number;
        sebiRssStatus?: string;
      };
      if (res.status === 429) {
        setRefreshMsg(body.message ?? 'Feeds were refreshed recently. Please wait a moment.');
      } else if (!res.ok) {
        setRefreshMsg(body.message ?? 'Could not refresh public feeds right now.');
      } else {
        setRefreshMsg(
          `Synced ${body.announcementsCount ?? 0} filtered public updates (SEBI RSS: ${body.sebiRssStatus ?? 'unknown'}).`
        );
        await loadOverview();
      }
    } catch {
      setRefreshMsg('Network error while refreshing public feeds.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) {
      navigate('/ipo/library');
      return;
    }
    navigate(`/ipo/library?category=all&q=${encodeURIComponent(q)}`);
  };

  const ep = data?.enrichmentProgress;
  const parsedPct =
    ep && ep.totalUniqueIssues > 0
      ? Math.min(100, Math.round((ep.totalDocumentsParsed / ep.totalUniqueIssues) * 1000) / 10)
      : 0;

  return (
    <div className="space-y-5">
      {/* Header + Search */}
      <header className="flex flex-col gap-2.5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-0.5 sm:space-y-1">
          <div className="hidden sm:block text-[11px] font-medium text-nm-blue">
            India Mainboard &amp; SME
          </div>
          <h1 className="text-lg sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
            IPO Intelligence Centre
          </h1>
          <p className="max-w-2xl text-xs sm:text-sm text-nm-text-secondary">
            <span className="sm:hidden">SEBI-indexed upcoming issues, filings &amp; research dossiers.</span>
            <span className="hidden sm:inline">Official SEBI-indexed Indian IPO research library separating confirmed upcoming issues, RHP filings awaiting dates, DRHP draft pipeline, and parsed multi-year research dossiers — zero grey-market noise.</span>
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full lg:w-auto shrink-0">
          <div className="relative flex-1 lg:w-64">
            <Search className="h-3.5 w-3.5 text-nm-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search any issuer (e.g. Bajaj, Carlsberg)…"
              aria-label="Search IPO database"
              className="h-9 w-full rounded-md border border-nm-border bg-nm-bg-card pl-8 pr-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="h-9 rounded-md border border-nm-blue/45 bg-nm-blue/10 px-3 text-xs font-medium text-nm-blue hover:bg-nm-blue/15 transition-colors cursor-pointer shrink-0"
          >
            Search
          </button>
        </form>
      </header>

      <IpoShellNav />

      {loading && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse"
            />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-md border border-nm-red/40 bg-nm-red/10 p-4 text-xs text-nm-text-primary flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 self-start rounded border border-nm-border bg-nm-bg-card px-3 py-1.5 text-xs hover:bg-nm-bg-secondary cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <>
          {/* 4 Actual-DB KPI Cards */}
          <section
            aria-label="IPO archive summary"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <Link
              to="/ipo/library?category=all"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">Indexed IPO Issues</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {data.summary.totalTrackedRecords.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                {data.enrichmentProgress.totalFilingRecords.toLocaleString('en-IN')} filings · {data.summary.smeCount} SME
              </div>
            </Link>

            <Link
              to="/ipo/library?category=enriched&sort=completeness"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">PDF-Enriched Dossiers</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-green">
                {data.summary.enrichedCount.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                {data.summary.financialsVerifiedCount} financials verified · {data.enrichmentProgress.totalDocumentsParsed} parsed
              </div>
            </Link>

            <Link
              to="/ipo/upcoming?stage=rhp"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">RHP Filed (Dates Awaited)</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {data.summary.rhpFiledCount.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                {data.summary.confirmedUpcomingCount} confirmed · {data.summary.draftPipelineCount} DRHP drafts
              </div>
            </Link>

            <Link
              to="/ipo/library"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">Listed / Prospectus Archive</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {data.summary.listedCount.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                {data.summary.withdrawnCount > 0 ? `${data.summary.withdrawnCount} withdrawn · ` : ''}
                {data.enrichmentProgress.byCompleteness.research_complete} complete studies
              </div>
            </Link>
          </section>

          {/* Real SQLite Research Enrichment Progress */}
          {ep && (
            <section
              aria-label="Research enrichment progress"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-xs sm:text-sm font-semibold text-nm-text-primary">
                    SEBI Offer Document Research Progress
                  </h2>
                  <p className="text-[11px] text-nm-text-muted">
                    Live counts from SQLite showing parsed official SEBI PDFs versus indexed filing references awaiting enrichment.
                  </p>
                </div>
                <Link
                  to="/ipo/library?category=enriched&sort=completeness"
                  className="text-xs text-nm-blue hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  <span>Browse enriched ({data.summary.enrichedCount})</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-nm-text-secondary">
                    {ep.totalDocumentsParsed.toLocaleString('en-IN')} / {ep.totalUniqueIssues.toLocaleString('en-IN')} unique issues PDF-parsed ({parsedPct}%)
                  </span>
                  <span className="text-nm-text-muted">
                    {ep.totalDocumentsLocated.toLocaleString('en-IN')} official SEBI links indexed
                  </span>
                </div>
                <div className="h-1.5 w-full rounded bg-nm-bg-secondary overflow-hidden">
                  <div
                    className="h-full bg-nm-green transition-all"
                    style={{ width: `${Math.max(parsedPct > 0 ? 1.5 : 0, parsedPct)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-[11px]">
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Complete</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-green">
                    {ep.byCompleteness.research_complete}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Fin. Verified</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-green">
                    {ep.byCompleteness.financials_verified}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Partial</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-blue">
                    {ep.byCompleteness.partially_enriched}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Docs Only</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-text-primary">
                    {ep.byCompleteness.documents_available.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Fin. Periods</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-text-primary">
                    {ep.totalFinancialPeriodsStored}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Risk Factors</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-text-primary">
                    {ep.totalRiskFactorsStored}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Disclosures</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-text-primary">
                    {ep.totalOtherDisclosuresStored}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
                  <div className="text-[10px] text-nm-text-muted">Ambiguous</div>
                  <div className="font-mono font-semibold tabular-nums text-nm-amber">
                    {ep.ambiguousMatchesCount}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Clickable Year-Wise Archive Strip */}
          {data.yearWiseCoverage.length > 0 && (
            <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-nm-text-primary">
                    Historical Archive by Year (SEBI Filings)
                  </h2>
                  <p className="text-[11px] text-nm-text-muted">
                    Select any year to explore every indexed public-issue filing in that cycle. Green dots mark years with parsed PDF research profiles.
                  </p>
                </div>
                <Link
                  to="/ipo/library"
                  className="text-xs text-nm-blue hover:underline inline-flex items-center gap-1"
                >
                  <span>Explore full archive</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {data.yearWiseCoverage.map((row) => (
                  <Link
                    key={row.year}
                    to={`/ipo/library?category=all&year=${row.year}`}
                    className="shrink-0 rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-1.5 text-center hover:border-nm-blue/50 transition-colors min-w-[74px]"
                  >
                    <div className="font-mono text-xs font-semibold text-nm-text-primary flex items-center justify-center gap-1">
                      <span>{row.year}</span>
                      {(row.enrichedCount ?? 0) > 0 && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-nm-green"
                          title={`${row.enrichedCount} enriched profiles`}
                        />
                      )}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-nm-text-muted">
                      {row.total}
                      {(row.enrichedCount ?? 0) > 0 ? ` · ${row.enrichedCount}★` : ''}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Coverage Transparency Banner */}
          <section className="rounded-md border border-nm-blue/30 bg-nm-blue/[0.06] p-3.5 text-xs text-nm-text-secondary flex items-start gap-2.5">
            <Info className="h-4 w-4 text-nm-blue shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium text-nm-text-primary">
                Transparent Data Coverage &amp; Source Attribution
              </p>
              <p className="leading-relaxed">
                {data.summary.sampleCoverageNote} {data.archiveMetadata.smeCoverageNote}
              </p>
            </div>
          </section>

          {/* Main Grid: Research Dossiers + Separated RHP/DRHP Pipeline + Right Rail */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 space-y-4">
              {/* Research Enriched Dossiers & Recent Prospectuses */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-nm-text-primary">
                      Verified Research Dossiers &amp; Recent Prospectuses
                    </h2>
                    <p className="text-[11px] text-nm-text-muted">
                      PDF-extracted studies with financials, risks, and disclosures appear first, followed by indexed SEBI prospectuses.
                    </p>
                  </div>
                  <Link
                    to="/ipo/library?category=enriched&sort=completeness"
                    className="text-xs text-nm-blue hover:underline inline-flex items-center gap-1"
                  >
                    <span>All {data.summary.enrichedCount} enriched</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="divide-y divide-nm-border-subtle">
                  {data.listedIssues.slice(0, 10).map((item) => (
                    <Link
                      key={item.issue.id}
                      to={`/ipo/${item.issue.slug}`}
                      className="block py-2.5 hover:bg-nm-bg-secondary/50 -mx-2 px-2 rounded transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-semibold text-nm-text-primary">
                              {item.issue.displayName}
                            </span>
                            <IpoStatusBadge status={item.issue.status} />
                            <IpoCompletenessBadge completeness={item.completeness} />
                          </div>
                          <div className="text-[11px] text-nm-text-muted">
                            {item.industry}
                            {item.financialPeriodsCount > 0 ? ` · ${item.financialPeriodsCount} fin. periods` : ''}
                            {item.riskCount > 0 ? ` · ${item.riskCount} risks` : ''}
                            {item.latestFilingDate ? ` · ${formatIpoDateIST(item.latestFilingDate, true)}` : ''}
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-nm-text-muted shrink-0 mt-0.5" />
                      </div>

                      {(item.issue.totalIssueSizeCr !== null || item.issue.issuePrice !== null || item.listingGainOpenPct !== null) && (
                        <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                          <div>
                            <div className="text-nm-text-muted">Issue Size</div>
                            <div className="font-mono tabular-nums text-nm-text-primary">
                              {formatIssueSize(item.issue.totalIssueSizeCr)}
                            </div>
                          </div>
                          <div>
                            <div className="text-nm-text-muted">Issue Price</div>
                            <div className="font-mono tabular-nums text-nm-text-primary">
                              {formatPriceBand(item.issue)}
                            </div>
                          </div>
                          <div>
                            <div className="text-nm-text-muted">Listing Date</div>
                            <div className="font-mono tabular-nums text-nm-text-primary">
                              {formatIpoDateIST(item.issue.listingDate, item.issue.listingDateConfirmed)}
                            </div>
                          </div>
                          <div>
                            <div className="text-nm-text-muted">Open Return</div>
                            <div
                              className={cn(
                                'font-mono tabular-nums font-medium',
                                item.listingGainOpenPct !== null && item.listingGainOpenPct > 0
                                  ? 'text-nm-green'
                                  : item.listingGainOpenPct !== null && item.listingGainOpenPct < 0
                                    ? 'text-nm-red'
                                    : 'text-nm-text-secondary'
                              )}
                            >
                              {formatReturnPct(item.listingGainOpenPct)}
                            </div>
                          </div>
                        </div>
                      )}
                    </Link>
                  ))}
                </div>
              </section>

              {/* RHP Filed (Dates Awaited) — Distinct from Confirmed Upcoming */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-nm-text-primary">
                      RHP Filed — Bidding Dates Awaited
                    </h2>
                    <p className="text-[11px] text-nm-text-muted">
                      Undated RHP filings are not marked as confirmed upcoming until bidding windows are officially announced.
                    </p>
                  </div>
                  <Link
                    to="/ipo/upcoming?stage=rhp"
                    className="text-xs text-nm-blue hover:underline inline-flex items-center gap-1"
                  >
                    <span>All {data.summary.rhpFiledCount} RHPs</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                {data.rhpFiledIssues.length === 0 ? (
                  <p className="text-xs text-nm-text-muted py-2">
                    No undated RHP filings currently indexed.
                  </p>
                ) : (
                  <div className="divide-y divide-nm-border-subtle">
                    {data.rhpFiledIssues.slice(0, 6).map((item) => (
                      <Link
                        key={item.issue.id}
                        to={`/ipo/${item.issue.slug}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 py-2.5 hover:bg-nm-bg-secondary/50 -mx-2 px-2 rounded transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-nm-text-primary truncate max-w-[260px] sm:max-w-md">
                              {item.issue.displayName}
                            </span>
                            <IpoCompletenessBadge completeness={item.completeness} />
                          </div>
                          <div className="mt-0.5 text-[11px] text-nm-text-muted">
                            {item.industry} · {item.latestFilingDate ? formatIpoDateIST(item.latestFilingDate, true) : 'Date awaited'}
                            {item.financialPeriodsCount > 0 ? ` · ${item.financialPeriodsCount} periods` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] text-nm-blue shrink-0 inline-flex items-center gap-1">
                          <span>View</span>
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* DRHP Draft Pipeline — Separate Early-Stage Section */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-nm-text-primary">
                      DRHP Draft Pipeline (Early Stage)
                    </h2>
                    <p className="text-[11px] text-nm-text-muted">
                      Draft filings are under regulatory review and may be revised, delayed, or withdrawn. DRHP ≠ upcoming IPO.
                    </p>
                  </div>
                  <Link
                    to="/ipo/upcoming?stage=drhp"
                    className="text-xs text-nm-blue hover:underline inline-flex items-center gap-1"
                  >
                    <span>All {data.summary.draftPipelineCount} DRHPs</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                {data.draftPipelineIssues.length === 0 ? (
                  <p className="text-xs text-nm-text-muted py-2">
                    No DRHP drafts currently indexed.
                  </p>
                ) : (
                  <div className="divide-y divide-nm-border-subtle">
                    {data.draftPipelineIssues.slice(0, 5).map((item) => (
                      <Link
                        key={item.issue.id}
                        to={`/ipo/${item.issue.slug}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 py-2.5 hover:bg-nm-bg-secondary/50 -mx-2 px-2 rounded transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-nm-text-primary truncate max-w-[260px] sm:max-w-md">
                              {item.issue.displayName}
                            </span>
                            <IpoStatusBadge status={item.issue.status} />
                          </div>
                          <div className="mt-0.5 text-[11px] text-nm-text-muted">
                            {item.latestFilingDate ? formatIpoDateIST(item.latestFilingDate, true) : 'Date awaited'} · {item.issue.marketSegment.toUpperCase()}
                          </div>
                        </div>
                        <span className="text-[11px] text-nm-blue shrink-0 inline-flex items-center gap-1">
                          <span>Filing</span>
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right Rail */}
            <div className="xl:col-span-5 space-y-4">
              {/* Official Live Portals */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Official Live Verification Portals
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {OFFICIAL_PORTALS.map((portal) => (
                    <a
                      key={portal.url}
                      href={portal.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 hover:border-nm-blue/50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-nm-text-primary group-hover:text-nm-blue">
                          {portal.label}
                        </span>
                        <ExternalLink className="h-3 w-3 text-nm-text-muted shrink-0" />
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-nm-text-muted">{portal.detail}</p>
                    </a>
                  ))}
                </div>
              </section>

              {/* SEBI & Public Updates */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-nm-text-primary">
                      <Newspaper className="h-4 w-4 text-nm-blue" />
                      <span>SEBI &amp; Public IPO Updates</span>
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-nm-text-muted">
                      <IpoDataStatusBadge status={data.announcementsFreshness.status} />
                      <span>
                        {data.announcementsFreshness.lastUpdated
                          ? `Checked ${formatIpoDateIST(data.announcementsFreshness.lastUpdated, true)}`
                          : 'Not yet synced'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRefreshFeeds()}
                    disabled={refreshing}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-xs text-nm-text-secondary hover:text-nm-text-primary disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
                    <span>{refreshing ? 'Syncing…' : 'Refresh'}</span>
                  </button>
                </div>

                {refreshMsg && (
                  <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2 text-[11px] text-nm-text-secondary">
                    {refreshMsg}
                  </div>
                )}

                {data.announcements.length === 0 ? (
                  <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5 text-xs text-nm-text-muted">
                    No cached feed items yet. Click Refresh to sync SEBI RSS &amp; GMP-filtered public IPO updates.
                  </div>
                ) : (
                  <div className="divide-y divide-nm-border-subtle max-h-[360px] overflow-y-auto pr-1">
                    {data.announcements.slice(0, 12).map((item) => (
                      <a
                        key={item.id}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block py-2.5 hover:bg-nm-bg-secondary/50 -mx-1 px-1 rounded transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-nm-text-muted">
                          <span className="uppercase tracking-wider text-nm-blue">{item.category}</span>
                          <span>
                            {item.publishedAt ? formatIpoDateIST(item.publishedAt, true) : 'Recent'}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-nm-text-primary leading-snug">
                          {item.title}
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2 text-xs">
                <div className="inline-flex items-center gap-1.5 font-semibold text-nm-text-primary">
                  <ShieldCheck className="h-4 w-4 text-nm-green" />
                  <span>Editorial Standards</span>
                </div>
                <ul className="space-y-1 text-[11px] text-nm-text-secondary list-disc pl-4">
                  <li>Zero grey-market data (no GMP, Kostak, or subject-to-sauda).</li>
                  <li>Zero subscribe/avoid recommendations or target prices.</li>
                  <li>Zero PAN, application number, or banking data collection.</li>
                </ul>
                <div className="pt-1 flex flex-wrap gap-3 text-[11px]">
                  <Link to="/ipo/subscription" className="text-nm-blue hover:underline">
                    Source registry &amp; allotment
                  </Link>
                  <Link to="/ipo/learning" className="text-nm-blue hover:underline">
                    IPO glossary
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
