import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink, RefreshCw } from 'lucide-react';
import type { IpoListSummary, IpoOverviewResponse } from '../../types/ipo';
import { formatIpoDateIST } from '../../utils/ipoCalculations';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import { IpoStatusBadge } from '../../components/ipo/IpoStatusBadge';
import { cn } from '../../utils/cn';

function fmtPct(val: number | null): string {
  if (val === null) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

export function IpoPerformancePage() {
  const [data, setData] = useState<IpoOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<'all' | 'positive' | 'negative'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ipo/overview');
      if (!res.ok) throw new Error(`Failed to load IPO performance archive (HTTP ${res.status})`);
      setData((await res.json()) as IpoOverviewResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load performance archive.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredItems: IpoListSummary[] = (data?.listedIssues ?? []).filter((item) => {
    if (outcome === 'positive') return item.listingGainOpenPct !== null && item.listingGainOpenPct > 0;
    if (outcome === 'negative') return item.listingGainOpenPct !== null && item.listingGainOpenPct < 0;
    return true;
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="font-mono text-[10px] uppercase tracking-wider text-nm-blue">
            IPO Intelligence Centre · Balanced Historical Outcomes
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Listing Performance Archive
          </h1>
          <p className="max-w-3xl text-xs sm:text-sm text-nm-text-secondary">
            Historical IPO case studies showing both positive and negative listing debuts, with transparent return formulas and explicit sample-size disclosure.
          </p>
        </div>
        <a
          href="https://www.nseindia.com/market-data/new-stock-exchange-listings-recent"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 text-xs font-medium text-nm-text-primary hover:border-nm-blue shrink-0"
        >
          <span>NSE Recent Listings Tracker</span>
          <ExternalLink className="h-3.5 w-3.5 text-nm-blue" />
        </a>
      </header>

      <IpoShellNav />

      {loading && <div className="h-44 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />}

      {!loading && error && (
        <div className="rounded-md border border-nm-red/40 bg-nm-red/10 p-4 text-xs text-nm-text-primary flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 py-1 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="text-[11px] text-nm-text-muted">Archive Sample Size</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                {data.historicalSnapshot.sampleSize}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-muted">
                {data.historicalSnapshot.coveragePeriod}
              </div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="text-[11px] text-nm-text-muted">Positive Open Debuts</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-green">
                {data.historicalSnapshot.positiveListingOpenCount}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-muted">Opened above issue price</div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="text-[11px] text-nm-text-muted">Negative Open Debuts</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-red">
                {data.historicalSnapshot.negativeListingOpenCount}
              </div>
              <div className="mt-1 text-[11px] text-nm-text-muted">Opened below issue price</div>
            </div>
            <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
              <div className="text-[11px] text-nm-text-muted">Total Issue Value (Sample)</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
                ₹{Math.round(data.historicalSnapshot.totalCapitalRaisedCr).toLocaleString('en-IN')} Cr
              </div>
              <div className="mt-1 text-[11px] text-nm-text-muted">
                Avg:{' '}
                {data.historicalSnapshot.avgIssueSizeCr !== null
                  ? `₹${Math.round(data.historicalSnapshot.avgIssueSizeCr).toLocaleString('en-IN')} Cr`
                  : '—'}
              </div>
            </div>
          </section>

          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'positive', 'negative'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setOutcome(key)}
                    className={cn(
                      'h-8 rounded-md border px-3 text-xs font-medium capitalize transition-colors cursor-pointer',
                      outcome === key
                        ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue'
                        : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                    )}
                  >
                    {key === 'all' ? 'All Outcomes' : `${key} Open`}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-nm-text-muted">
                {filteredItems.length} of {data.listedIssues.length} archival listings shown
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase tracking-wider text-nm-text-muted">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Issuer</th>
                    <th className="px-3 py-2.5 font-medium">Listing Date</th>
                    <th className="px-3 py-2.5 font-medium text-right">Issue Price</th>
                    <th className="px-3 py-2.5 font-medium text-right">Listing Open</th>
                    <th className="px-3 py-2.5 font-medium text-right">Open Return</th>
                    <th className="px-3 py-2.5 font-medium text-right">Day 1 Close</th>
                    <th className="px-3 py-2.5 font-medium text-right">Close Return</th>
                    <th className="px-3 py-2.5 font-medium text-right">Dossier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {filteredItems.map((item) => (
                    <tr key={item.issue.id} className="hover:bg-nm-bg-secondary/40">
                      <td className="px-3 py-3">
                        <div className="font-semibold text-nm-text-primary">{item.issue.displayName}</div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <IpoStatusBadge status={item.issue.status} />
                          <span className="text-[10px] text-nm-text-muted">{item.industry}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-nm-text-secondary whitespace-nowrap">
                        {formatIpoDateIST(item.issue.listingDate, item.issue.listingDateConfirmed)}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-right text-nm-text-primary">
                        {item.issue.issuePrice !== null ? `₹${item.issue.issuePrice.toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-right text-nm-text-primary">
                        {item.listingOpenPrice !== null ? `₹${item.listingOpenPrice.toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-3 font-mono tabular-nums text-right font-medium',
                          item.listingGainOpenPct !== null && item.listingGainOpenPct > 0
                            ? 'text-nm-green'
                            : item.listingGainOpenPct !== null && item.listingGainOpenPct < 0
                              ? 'text-nm-red'
                              : 'text-nm-text-secondary'
                        )}
                      >
                        {fmtPct(item.listingGainOpenPct)}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-right text-nm-text-primary">
                        {item.listingDayClosePrice !== null
                          ? `₹${item.listingDayClosePrice.toLocaleString('en-IN')}`
                          : '—'}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-3 font-mono tabular-nums text-right font-medium',
                          item.firstDayCloseReturnPct !== null && item.firstDayCloseReturnPct > 0
                            ? 'text-nm-green'
                            : item.firstDayCloseReturnPct !== null && item.firstDayCloseReturnPct < 0
                              ? 'text-nm-red'
                              : 'text-nm-text-secondary'
                        )}
                      >
                        {fmtPct(item.firstDayCloseReturnPct)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Link
                          to={`/ipo/${item.issue.slug}`}
                          className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                        >
                          <span>View</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 text-[11px] text-nm-text-muted space-y-1">
              <div className="font-medium text-nm-text-secondary">Formulas &amp; Non-Predictive Disclosure</div>
              <p>
                Open Return (%) = ((Listing Open Price / Final Issue Price) − 1) × 100. Day 1 Close Return (%) = ((First-Day Close / Final Issue Price) − 1) × 100.
              </p>
              <p>
                {data.historicalSnapshot.methodologyNote} Past listing outcomes in this small archival set are educational reference points only and do not predict future IPO returns.
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
