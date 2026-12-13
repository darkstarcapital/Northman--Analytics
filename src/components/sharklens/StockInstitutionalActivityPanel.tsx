import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ExternalLink, Landmark, Radar, ShieldAlert, Users } from 'lucide-react';
import type { StockInstitutionalActivityResponse } from '../../types/sharkLens';
import { AvailabilityBadge, ChangeTypeBadge, EvidenceClassBadge } from './EvidenceBadges';
import { cn } from '../../utils/cn';

function formatCompactCount(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return Math.round(v).toLocaleString('en-US');
}

function formatMoney(v: number | null | undefined, currency: string): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sym = currency === 'INR' ? '₹' : '$';
  if (Math.abs(v) >= 1e9) return `${sym}${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `${sym}${(v / 1e6).toFixed(1)}M`;
  return `${sym}${Math.round(v).toLocaleString('en-US')}`;
}

export function StockInstitutionalActivityPanel({
  market,
  symbol,
}: {
  market: 'india' | 'global';
  symbol: string;
}) {
  const [data, setData] = useState<StockInstitutionalActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!symbol) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/shark-lens/stock/${market}/${encodeURIComponent(symbol)}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load institutional activity disclosures.');
        return res.json() as Promise<StockInstitutionalActivityResponse>;
      })
      .then((json) => setData(json))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setError((err as Error).message || 'Institutional feed unavailable.');
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [market, symbol]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-28 animate-pulse rounded-md border border-nm-border-subtle bg-nm-bg-card" />
        <div className="h-64 animate-pulse rounded-md border border-nm-border-subtle bg-nm-bg-card" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-5 text-xs text-nm-text-secondary">
        {error ?? 'No disclosed institutional records available for this listing.'}
      </div>
    );
  }

  const signalTone =
    data.summary.signalBadge === 'HIGH INSTITUTIONAL INTEREST'
      ? 'text-nm-green border-nm-green/40 bg-nm-green/10'
      : data.summary.signalBadge === 'HEAVY INSTITUTIONAL SELLING'
        ? 'text-nm-red border-nm-red/40 bg-nm-red/10'
        : 'text-nm-blue border-nm-blue/40 bg-nm-blue/10';

  return (
    <div className="space-y-5">
      {/* Header Summary Strip */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-3">
          <div className="flex items-center gap-2">
            <Radar className="h-4 w-4 text-nm-green" />
            <h3 className="text-sm font-semibold text-nm-text-primary">
              Shark Lens — Institutional Activity ({data.symbol})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EvidenceClassBadge evidenceClass={data.summary.evidenceClass} />
            <AvailabilityBadge status={data.summary.availabilityStatus} />
            <Link
              to="/shark-lens"
              className="text-xs text-nm-green hover:underline ml-1"
            >
              Open Full Shark Lens →
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] text-nm-text-muted">Institutional Holding</div>
            <div className="mt-1 font-mono text-base font-semibold text-nm-text-primary">
              {data.summary.institutionsPctHeld !== null ? `${data.summary.institutionsPctHeld}%` : '—'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] text-nm-text-muted">Insiders / Promoters</div>
            <div className="mt-1 font-mono text-base font-semibold text-nm-text-primary">
              {data.summary.insidersPctHeld !== null ? `${data.summary.insidersPctHeld}%` : '—'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] text-nm-text-muted">Float Held by Institutions</div>
            <div className="mt-1 font-mono text-base font-semibold text-nm-blue">
              {data.summary.institutionsFloatPctHeld !== null ? `${data.summary.institutionsFloatPctHeld}%` : '—'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3">
            <div className="text-[11px] text-nm-text-muted">Disclosed Funds Count</div>
            <div className="mt-1 font-mono text-base font-semibold text-nm-text-primary">
              {data.summary.institutionsCount !== null ? formatCompactCount(data.summary.institutionsCount) : '—'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 col-span-2 sm:col-span-4 lg:col-span-1">
            <div className="text-[11px] text-nm-text-muted">Signal Assessment</div>
            <div className={cn('mt-1 inline-flex rounded border px-2 py-0.5 font-mono text-[10px] font-semibold', signalTone)}>
              {data.summary.signalBadge}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-nm-text-secondary">
          {data.summary.note} Periodic institutional filings reflect end-of-period holdings with regulatory lag rather than intraday execution. Retrieved {data.retrievedAt.slice(0, 16).replace('T', ' ')} UTC.
        </p>
      </section>

      {/* SEC 13F-HR Tracked Filers (When matched) */}
      {data.secTrackedFilerChanges.length > 0 && (
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
              <Landmark className="h-4 w-4 text-nm-blue" />
              <span>Tracked SEC 13F-HR Institutional Managers</span>
            </div>
            <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                  <th className="py-2 pr-3">Institution</th>
                  <th className="py-2 px-3">Change</th>
                  <th className="py-2 px-3 text-right">Shares After</th>
                  <th className="py-2 px-3 text-right">Share Change</th>
                  <th className="py-2 px-3 text-right">Reported Value</th>
                  <th className="py-2 px-3">Period / Filed</th>
                  <th className="py-2 pl-3 text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {data.secTrackedFilerChanges.map((m) => (
                  <tr key={m.id} className="hover:bg-nm-bg-elevated/60">
                    <td className="py-2.5 pr-3 font-medium text-nm-text-primary">
                      {m.institutionId ? (
                        <Link
                          to={`/shark-lens/institutions/${encodeURIComponent(m.institutionId)}`}
                          className="text-nm-green hover:underline"
                        >
                          {m.institutionName}
                        </Link>
                      ) : (
                        m.institutionName
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <ChangeTypeBadge changeType={m.changeType} />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {formatCompactCount(m.sharesAfter)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {m.pctChange !== null ? `${m.pctChange >= 0 ? '+' : ''}${m.pctChange.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {m.valueDisplay ?? '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-nm-text-muted">
                      {m.meta.reportingPeriod ?? '—'} (Filed {m.meta.filingDate ?? '—'})
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <a
                        href={m.meta.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                      >
                        <span>SEC</span>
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

      {/* Top Institutional & Mutual Fund Holders Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.05em] text-nm-text-primary">
              <Building2 className="h-3.5 w-3.5 text-nm-blue" />
              <span>Top Institutional Holders</span>
            </div>
            <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
          </div>
          {data.institutionalHolders.length === 0 ? (
            <div className="py-6 text-xs text-nm-text-muted">
              No institutional breakdown returned for this symbol.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-[10px] uppercase text-nm-text-muted">
                    <th className="py-1.5 pr-2">Holder</th>
                    <th className="py-1.5 px-2 text-right">Held %</th>
                    <th className="py-1.5 px-2 text-right">Chg %</th>
                    <th className="py-1.5 pl-2 text-right">Report Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {data.institutionalHolders.slice(0, 10).map((h, i) => (
                    <tr key={`${h.holderName}-${i}`}>
                      <td className="py-2 pr-2 text-nm-text-primary truncate max-w-[180px]" title={h.holderName}>
                        {h.holderName}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-nm-text-primary">
                        {h.pctHeld !== null ? `${h.pctHeld.toFixed(2)}%` : '—'}
                      </td>
                      <td
                        className={cn(
                          'py-2 px-2 text-right font-mono tabular-nums',
                          (h.pctChange ?? 0) > 0
                            ? 'text-nm-green'
                            : (h.pctChange ?? 0) < 0
                              ? 'text-nm-red'
                              : 'text-nm-text-muted'
                        )}
                      >
                        {h.pctChange !== null ? `${h.pctChange >= 0 ? '+' : ''}${h.pctChange.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono text-[11px] text-nm-text-muted">
                        {h.reportDate ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.05em] text-nm-text-primary">
              <Users className="h-3.5 w-3.5 text-nm-green" />
              <span>Mutual Fund &amp; AMC Scheme Holders</span>
            </div>
            <EvidenceClassBadge evidenceClass="REPORTED HOLDING CHANGE" />
          </div>
          {data.mutualFundHolders.length === 0 ? (
            <div className="py-6 text-xs text-nm-text-muted">
              No mutual fund scheme holdings returned for this symbol.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-nm-border-subtle text-[10px] uppercase text-nm-text-muted">
                    <th className="py-1.5 pr-2">Fund / Scheme</th>
                    <th className="py-1.5 px-2 text-right">Held %</th>
                    <th className="py-1.5 px-2 text-right">Chg %</th>
                    <th className="py-1.5 pl-2 text-right">Report Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {data.mutualFundHolders.slice(0, 10).map((f, i) => (
                    <tr key={`${f.fundName}-${i}`}>
                      <td className="py-2 pr-2 text-nm-text-primary truncate max-w-[180px]" title={f.fundName}>
                        {f.fundName}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-nm-text-primary">
                        {f.pctHeld !== null ? `${f.pctHeld.toFixed(2)}%` : '—'}
                      </td>
                      <td
                        className={cn(
                          'py-2 px-2 text-right font-mono tabular-nums',
                          (f.pctChange ?? 0) > 0
                            ? 'text-nm-green'
                            : (f.pctChange ?? 0) < 0
                              ? 'text-nm-red'
                              : 'text-nm-text-muted'
                        )}
                      >
                        {f.pctChange !== null ? `${f.pctChange >= 0 ? '+' : ''}${f.pctChange.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono text-[11px] text-nm-text-muted">
                        {f.reportDate ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Corporate Insider Transactions (Form 4 / SEBI PIT) */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
            <ShieldAlert className="h-4 w-4 text-nm-amber" />
            <span>
              Corporate Insider Disclosures ({market === 'global' ? 'SEC Form 4' : 'SEBI PIT / Promoters'})
            </span>
          </div>
          <EvidenceClassBadge evidenceClass="CONFIRMED DISCLOSED TRANSACTION" />
        </div>

        {data.insiderTransactions.length === 0 ? (
          <div className="py-4 text-xs text-nm-text-muted">
            No recent corporate insider transactions returned from upstream disclosures.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[10px] uppercase text-nm-text-muted">
                  <th className="py-1.5 pr-3">Insider / Filer</th>
                  <th className="py-1.5 px-3">Role</th>
                  <th className="py-1.5 px-3">Type</th>
                  <th className="py-1.5 px-3 text-right">Shares</th>
                  <th className="py-1.5 px-3 text-right">Est. Value</th>
                  <th className="py-1.5 px-3">Date</th>
                  <th className="py-1.5 pl-3 text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {data.insiderTransactions.slice(0, 12).map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2 pr-3 font-medium text-nm-text-primary">{tx.insiderName}</td>
                    <td className="py-2 px-3 text-nm-text-secondary">{tx.insiderRole}</td>
                    <td className="py-2 px-3 font-mono font-semibold">
                      <span
                        className={
                          tx.transactionType === 'BUY'
                            ? 'text-nm-green'
                            : tx.transactionType === 'SELL'
                              ? 'text-nm-red'
                              : 'text-nm-text-secondary'
                        }
                      >
                        {tx.transactionType}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-nm-text-primary">
                      {formatCompactCount(tx.shares)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                      {formatMoney(tx.totalValue, tx.currency)}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-nm-text-muted">
                      {tx.transactionDate}
                    </td>
                    <td className="py-2 pl-3 text-right">
                      <a
                        href={tx.meta.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                      >
                        <span>Filing</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {data.bulkBlockNotice && (
        <section className="rounded-md border border-nm-amber/30 bg-nm-bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-nm-text-primary">
              <span>India Exchange Bulk &amp; Block Deals</span>
              <AvailabilityBadge status={data.bulkBlockNotice.status} />
            </div>
            <p className="text-[11px] text-nm-text-secondary">{data.bulkBlockNotice.note}</p>
          </div>
          <a
            href={data.bulkBlockNotice.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-xs text-nm-blue hover:border-nm-blue"
          >
            <span>Verify on NSE Large Deals</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </section>
      )}
    </div>
  );
}
