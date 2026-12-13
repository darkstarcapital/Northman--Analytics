import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Landmark, Search } from 'lucide-react';
import type { ChangeClassification, InstitutionSummary } from '../../types/sharkLens';
import { AvailabilityBadge, ChangeTypeBadge, EvidenceClassBadge } from './EvidenceBadges';
import { cn } from '../../utils/cn';

function formatUsdCompact(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${Math.round(v).toLocaleString('en-US')}`;
}

export function InstitutionProfileView({ institutionId }: { institutionId: string }) {
  const [profile, setProfile] = useState<InstitutionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [changeFilter, setChangeFilter] = useState<'ALL' | ChangeClassification>('ALL');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/shark-lens/institutions/${encodeURIComponent(institutionId)}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Institution profile '${institutionId}' could not be loaded.`);
        return res.json() as Promise<InstitutionSummary>;
      })
      .then((json) => setProfile(json))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError((err as Error).message || 'Unable to load institution profile.');
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [institutionId]);

  const filteredHoldings = useMemo(() => {
    if (!profile) return [];
    const q = search.trim().toLowerCase();
    return profile.holdings.filter((h) => {
      if (changeFilter !== 'ALL' && h.changeType !== changeFilter) return false;
      if (q) {
        const hay = `${h.symbol} ${h.issuerName} ${h.cusip ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [profile, search, changeFilter]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-36 animate-pulse rounded-md border border-nm-border-subtle bg-nm-bg-card" />
        <div className="h-96 animate-pulse rounded-md border border-nm-border-subtle bg-nm-bg-card" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 space-y-3">
        <div className="text-sm font-semibold text-nm-text-primary">Institution Not Found</div>
        <p className="text-xs text-nm-text-secondary">{error ?? 'Profile unavailable.'}</p>
        <Link to="/shark-lens" className="inline-flex items-center gap-1.5 text-xs text-nm-green hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Shark Lens</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/shark-lens" className="inline-flex items-center gap-1.5 text-xs text-nm-green hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Shark Lens Intelligence</span>
        </Link>
        <div className="flex items-center gap-2">
          <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
          <AvailabilityBadge status={profile.availabilityStatus} />
        </div>
      </div>

      {/* Institutional Identity Header */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-nm-border-subtle pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-nm-text-muted">
              <Landmark className="h-3.5 w-3.5 text-nm-blue" />
              <span className="text-nm-blue font-semibold">{profile.investorCategory}</span>
              <span>·</span>
              <span>{profile.country}</span>
              {profile.cik && (
                <>
                  <span>·</span>
                  <span>CIK {profile.cik}</span>
                </>
              )}
            </div>
            <h1 className="text-xl font-bold text-nm-text-primary">{profile.name}</h1>
            <div className="text-xs text-nm-text-secondary">
              Latest SEC Filing: <span className="font-mono text-nm-text-primary">{profile.latestFormType ?? '—'}</span> · Reporting Period{' '}
              <span className="font-mono text-nm-text-primary">{profile.latestReportPeriod ?? '—'}</span> · Filed{' '}
              <span className="font-mono text-nm-text-primary">{profile.latestFilingDate ?? '—'}</span>
            </div>
          </div>

          <div className="text-left sm:text-right space-y-1">
            <div className="text-[11px] text-nm-text-muted">Disclosed 13F Long Equity Total</div>
            <div className="font-mono text-2xl font-bold text-nm-text-primary">
              {formatUsdCompact(profile.officialTotalValueUsd)}
            </div>
            <a
              href={profile.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-nm-blue hover:underline"
            >
              <span>Inspect Official SEC EDGAR Archive</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Quarter-over-Quarter Diff Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] font-sans text-nm-text-muted">Active Positions</div>
            <div className="mt-1 text-base font-bold text-nm-text-primary">
              {profile.officialPositionsCount ?? '—'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] font-sans text-nm-text-muted">New Positions</div>
            <div className="mt-1 text-base font-bold text-nm-green">{profile.counts.newPositions}</div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] font-sans text-nm-text-muted">Increased</div>
            <div className="mt-1 text-base font-bold text-nm-blue">{profile.counts.increased}</div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] font-sans text-nm-text-muted">Reduced</div>
            <div className="mt-1 text-base font-bold text-nm-amber">{profile.counts.reduced}</div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] font-sans text-nm-text-muted">Reported Exits</div>
            <div className="mt-1 text-base font-bold text-nm-red">{profile.counts.exited}</div>
          </div>
        </div>

        <p className="text-[11px] text-nm-text-muted leading-relaxed">{profile.disclaimer}</p>
      </section>

      {/* Holdings & Quarter-over-Quarter Changes Table */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 rounded border border-nm-border bg-nm-bg-secondary px-3 h-9 w-full sm:w-72">
            <Search className="h-3.5 w-3.5 text-nm-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter ticker, issuer or CUSIP..."
              className="w-full bg-transparent text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'NEW_POSITION', label: 'New' },
                { id: 'INCREASED', label: 'Increased' },
                { id: 'REDUCED', label: 'Reduced' },
                { id: 'REPORTED_EXIT', label: 'Exited' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChangeFilter(opt.id)}
                className={cn(
                  'rounded border px-2.5 h-8 text-xs font-medium cursor-pointer transition-colors',
                  changeFilter === opt.id
                    ? 'border-nm-green/50 bg-nm-bg-elevated text-nm-green'
                    : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-nm-border-subtle text-[10px] uppercase tracking-[0.05em] text-nm-text-muted">
                <th className="py-2 pr-3">Ticker</th>
                <th className="py-2 px-3">Issuer (CUSIP)</th>
                <th className="py-2 px-3">QoQ Classification</th>
                <th className="py-2 px-3 text-right">Weight</th>
                <th className="py-2 px-3 text-right">Shares</th>
                <th className="py-2 px-3 text-right">Prev Shares</th>
                <th className="py-2 px-3 text-right">Change %</th>
                <th className="py-2 pl-3 text-right">Reported Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {filteredHoldings.slice(0, 120).map((row, i) => (
                <tr key={`${row.cusip}-${row.putCall ?? 'EQ'}-${i}`} className="hover:bg-nm-bg-elevated/50">
                  <td className="py-2.5 pr-3 font-mono font-semibold text-nm-blue">
                    <Link
                      to={`/global/stocks/${encodeURIComponent(row.symbol)}`}
                      className="hover:underline"
                    >
                      {row.symbol}
                    </Link>
                    {row.putCall && (
                      <span className="ml-1.5 rounded border border-nm-amber/40 px-1 py-0.5 text-[9px] text-nm-amber">
                        {row.putCall}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-nm-text-primary">
                    <div>{row.issuerName}</div>
                    <div className="font-mono text-[10px] text-nm-text-muted">{row.cusip ?? '—'}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <ChangeTypeBadge changeType={row.changeType} />
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                    {row.weightPercent !== null ? `${row.weightPercent.toFixed(2)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                    {row.shares !== null ? Math.round(row.shares).toLocaleString('en-US') : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-muted">
                    {row.previousShares !== null ? Math.round(row.previousShares).toLocaleString('en-US') : '—'}
                  </td>
                  <td
                    className={cn(
                      'py-2.5 px-3 text-right font-mono tabular-nums',
                      (row.sharesDeltaPercent ?? 0) > 0
                        ? 'text-nm-green'
                        : (row.sharesDeltaPercent ?? 0) < 0
                          ? 'text-nm-red'
                          : 'text-nm-text-muted'
                    )}
                  >
                    {row.sharesDeltaPercent !== null
                      ? `${row.sharesDeltaPercent >= 0 ? '+' : ''}${row.sharesDeltaPercent.toFixed(1)}%`
                      : '—'}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-nm-text-primary">
                    {formatUsdCompact(row.marketValueUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Regulatory Filing History */}
      {profile.filingHistory.length > 0 && (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-primary">
            SEC EDGAR 13F Filing History
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[10px] uppercase text-nm-text-muted">
                  <th className="py-2 pr-3">Form</th>
                  <th className="py-2 px-3">Report Period</th>
                  <th className="py-2 px-3">Filing Date</th>
                  <th className="py-2 px-3">Accession Number</th>
                  <th className="py-2 pl-3 text-right">Archive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle font-mono">
                {profile.filingHistory.map((f) => (
                  <tr key={f.accessionNumber}>
                    <td className="py-2 pr-3 font-semibold text-nm-green">{f.form}</td>
                    <td className="py-2 px-3 text-nm-text-primary">{f.reportDate}</td>
                    <td className="py-2 px-3 text-nm-text-secondary">{f.filingDate}</td>
                    <td className="py-2 px-3 text-nm-text-muted">{f.accessionNumber}</td>
                    <td className="py-2 pl-3 text-right font-sans">
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                      >
                        <span>EDGAR</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
