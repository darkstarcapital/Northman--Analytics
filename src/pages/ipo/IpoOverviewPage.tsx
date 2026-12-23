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
import { IpoDataStatusBadge, IpoStatusBadge } from '../../components/ipo/IpoStatusBadge';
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

  const latestYearRow = data?.yearWiseCoverage[0];

  return (
    <div className="space-y-5">
      {/* Header + Search */}
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="font-mono text-[10px] uppercase tracking-wider text-nm-blue">
            Markets &amp; Discovery · India Mainboard &amp; SME
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
            IPO Intelligence Centre
          </h1>
          <p className="max-w-2xl text-xs sm:text-sm text-nm-text-secondary">
            Official SEBI-indexed Indian IPO research archive covering current filings, upcoming DRHP/RHP pipeline, and historical Mainboard offerings — with zero grey-market noise.
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full lg:w-auto shrink-0">
          <div className="relative flex-1 lg:w-64">
            <Search className="h-3.5 w-3.5 text-nm-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search any issuer (e.g. Razorpay, Carlsberg)…"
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
              to="/ipo/upcoming?stage=all"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">Indexed IPO Records</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {data.summary.totalTrackedRecords.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                {data.summary.mainboardCount.toLocaleString('en-IN')} Mainboard · {data.summary.smeCount} SME
              </div>
            </Link>

            <Link
              to="/ipo/upcoming?stage=rhp"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">Upcoming / Draft Pipeline</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {data.summary.upcomingCount.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                RHP &amp; DRHP filed with SEBI
              </div>
            </Link>

            <Link
              to={latestYearRow ? `/ipo/library?year=${latestYearRow.year}` : '/ipo/library'}
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">
                {latestYearRow ? `${latestYearRow.year} Filings Indexed` : 'Latest Year Filings'}
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {latestYearRow ? latestYearRow.total.toLocaleString('en-IN') : '—'}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                {latestYearRow
                  ? `${latestYearRow.prospectusCount} prospectus · ${latestYearRow.rhpCount} RHP · ${latestYearRow.drhpCount} DRHP`
                  : 'Check historical archive'}
              </div>
            </Link>

            <Link
              to="/ipo/library"
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 hover:border-nm-blue/50 transition-colors"
            >
              <div className="text-[11px] text-nm-text-muted">Past / Prospectus Archive</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {data.summary.listedCount.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-secondary">
                {data.archiveMetadata.deepCaseStudyCount} deep 14-section studies
              </div>
            </Link>
          </section>

          {/* Clickable Year-Wise Archive Strip */}
          {data.yearWiseCoverage.length > 0 && (
            <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-nm-text-primary">
                    Historical Archive by Year (SEBI Filings)
                  </h2>
                  <p className="text-[11px] text-nm-text-muted">
                    Select any year to explore every indexed public-issue filing in that cycle.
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
                    className="shrink-0 rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-1.5 text-center hover:border-nm-blue/50 transition-colors min-w-[68px]"
                  >
                    <div className="font-mono text-xs font-semibold text-nm-text-primary">
                      {row.year}
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-nm-text-muted">
                      {row.total}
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

          {/* Main Grid: Upcoming Pipeline + Deep Studies & Recent Prospectuses + Right Rail */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 space-y-4">
              {/* Open / Upcoming RHP & DRHP Preview */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-nm-text-primary">
                      Upcoming RHP &amp; DRHP Pipeline
                    </h2>
                    <p className="text-[11px] text-nm-text-muted">
                      RHP filings are further along than DRHP drafts. Dates await exchange confirmation.
                    </p>
                  </div>
                  <Link
                    to="/ipo/upcoming"
                    className="text-xs text-nm-blue hover:underline inline-flex items-center gap-1"
                  >
                    <span>All {data.summary.upcomingCount} pipeline</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="divide-y divide-nm-border-subtle">
                  {data.upcomingIssues.slice(0, 8).map((item) => (
                    <Link
                      key={item.issue.id}
                      to={`/ipo/${item.issue.slug}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 py-2.5 hover:bg-nm-bg-secondary/50 -mx-2 px-2 rounded transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-nm-text-primary truncate max-w-[260px] sm:max-w-md">
                            {item.issue.displayName}
                          </span>
                          <IpoStatusBadge status={item.issue.status} />
                        </div>
                        <div className="mt-0.5 text-[11px] text-nm-text-muted">
                          {item.filingStage ? `${item.filingStage.toUpperCase()} filed` : item.industry} ·{' '}
                          {item.latestFilingDate ? formatIpoDateIST(item.latestFilingDate, true) : 'Date awaited'}
                        </div>
                      </div>
                      <span className="text-[11px] text-nm-blue shrink-0 inline-flex items-center gap-1">
                        <span>View filing</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>

              {/* Verified Case Studies + Recent Prospectuses */}
              <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-nm-text-primary">
                      Deep Case Studies &amp; Recent Prospectuses
                    </h2>
                    <p className="text-[11px] text-nm-text-muted">
                      Fully extracted reference studies appear first, followed by the latest SEBI ROC prospectuses.
                    </p>
                  </div>
                  <Link
                    to="/ipo/library"
                    className="text-xs text-nm-blue hover:underline inline-flex items-center gap-1"
                  >
                    <span>All {data.summary.listedCount} past IPOs</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                <div className="divide-y divide-nm-border-subtle">
                  {data.listedIssues.slice(0, 8).map((item) => (
                    <Link
                      key={item.issue.id}
                      to={`/ipo/${item.issue.slug}`}
                      className="block py-2.5 hover:bg-nm-bg-secondary/50 -mx-2 px-2 rounded transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs sm:text-sm font-semibold text-nm-text-primary">
                              {item.issue.displayName}
                            </span>
                            <IpoStatusBadge status={item.issue.status} />
                            {item.hasFinancials && (
                              <span className="rounded border border-nm-green/35 bg-nm-green/10 px-1.5 py-0.5 font-mono text-[10px] text-nm-green">
                                Full Dossier
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-nm-text-muted">
                            {item.hasFinancials ? item.industry : `SEBI Prospectus · ${item.latestFilingDate ? formatIpoDateIST(item.latestFilingDate, true) : item.issue.fiscalYearLabel ?? '—'}`}
                          </div>
                        </div>
                        <ArrowRight className="h-4 w-4 text-nm-text-muted shrink-0 mt-0.5" />
                      </div>

                      {item.hasFinancials && (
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
