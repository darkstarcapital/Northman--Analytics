import React from 'react';
import type { InstitutionalHolderRow, ShareholdingProfile } from '../../types/equity';

function HolderTable({ title, rows }: { title: string; rows: InstitutionalHolderRow[] }) {
  return (
    <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
      <div className="border-b border-nm-border-subtle pb-2 text-sm font-semibold text-nm-text-primary">
        {title}
      </div>
      {rows.length === 0 ? (
        <div className="py-4 text-xs text-nm-text-muted">No holder positions reported for this security.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                <th className="py-2 pr-3">Institution / Fund</th>
                <th className="py-2 px-3 text-right">Stake %</th>
                <th className="py-2 px-3 text-right">Shares Held</th>
                <th className="py-2 pl-3 text-right">Reported</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nm-border-subtle">
              {rows.map((h, i) => (
                <tr key={`${h.organization}-${i}`} className="hover:bg-nm-bg-elevated/60">
                  <td className="py-2.5 pr-3 text-nm-text-primary">{h.organization}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-green">
                    {h.pctHeld !== null ? `${h.pctHeld.toFixed(2)}%` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-nm-text-secondary">
                    {h.shares !== null ? h.shares.toLocaleString('en-IN') : '—'}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-nm-text-muted">
                    {h.reportDate ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ShareholdingPanel({ shareholding }: { shareholding: ShareholdingProfile }) {
  const prom = shareholding.promoterPct ?? 0;
  const inst = shareholding.institutionsPct ?? 0;
  const pub = shareholding.publicAndOtherPct ?? 0;

  return (
    <div className="space-y-4">
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2.5">
          <h3 className="text-sm font-semibold text-nm-text-primary">Ownership Pattern Snapshot</h3>
          <span className="font-mono text-[11px] text-nm-text-muted">
            {shareholding.quality.reportingPeriod}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono tabular-nums">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5">
            <div className="text-[11px] text-nm-text-muted">Promoters &amp; Strategic Insiders</div>
            <div className="mt-1 text-lg font-semibold text-nm-green">
              {shareholding.promoterPct !== null ? `${shareholding.promoterPct.toFixed(2)}%` : 'Unavailable'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5">
            <div className="text-[11px] text-nm-text-muted">
              Institutional Holders ({shareholding.institutionsCount ?? '—'})
            </div>
            <div className="mt-1 text-lg font-semibold text-nm-blue">
              {shareholding.institutionsPct !== null ? `${shareholding.institutionsPct.toFixed(2)}%` : 'Unavailable'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5">
            <div className="text-[11px] text-nm-text-muted">Public &amp; Residual Float</div>
            <div className="mt-1 text-lg font-semibold text-nm-text-primary">
              {shareholding.publicAndOtherPct !== null ? `${shareholding.publicAndOtherPct.toFixed(2)}%` : 'Unavailable'}
            </div>
          </div>
        </div>

        {(shareholding.promoterPct !== null || shareholding.institutionsPct !== null) && (
          <div className="flex h-2.5 w-full overflow-hidden rounded bg-nm-bg-elevated">
            <div style={{ width: `${Math.min(100, prom)}%` }} className="bg-nm-green" />
            <div style={{ width: `${Math.min(100, inst)}%` }} className="bg-nm-blue" />
            <div style={{ width: `${Math.min(100, pub)}%` }} className="bg-nm-text-muted" />
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HolderTable title="Top Disclosed Institutional Holders" rows={shareholding.topInstitutions} />
        <HolderTable title="Top Mutual Fund Holders" rows={shareholding.topMutualFunds} />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs text-nm-text-muted">
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-1">
          <div className="font-medium text-nm-text-secondary">Historical Shareholding Series</div>
          <p className="leading-relaxed">{shareholding.historicalAvailabilityNote}</p>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-1">
          <div className="font-medium text-nm-text-secondary">Promoter Pledge Disclosures</div>
          <p className="leading-relaxed">{shareholding.pledgeAvailabilityNote}</p>
        </div>
      </div>
    </div>
  );
}
