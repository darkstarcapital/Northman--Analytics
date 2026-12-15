import React from 'react';
import { Calendar, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { StockResearchProfile } from '../../types/equity';
import { cn } from '../../utils/cn';

export function CorporateActionsPanel({
  corporateActions,
}: {
  corporateActions: StockResearchProfile['corporateActions'];
}) {
  return (
    <div className="space-y-4">
      {(corporateActions.upcomingExDividendDate || corporateActions.upcomingDividendRate !== null) && (
        <div className="rounded-md border border-nm-green/30 bg-nm-bg-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <Calendar className="h-4 w-4 text-nm-green" />
            <span className="font-medium text-nm-text-primary">Recent / Upcoming Ex-Dividend Event:</span>
            <span className="font-mono text-nm-green">
              {corporateActions.upcomingExDividendDate ?? 'Date pending'}
            </span>
          </div>
          {corporateActions.upcomingDividendRate !== null && (
            <span className="font-mono text-xs text-nm-text-secondary">
              Indicated Annual Rate: ₹{corporateActions.upcomingDividendRate.toFixed(2)}
            </span>
          )}
        </div>
      )}

      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
          <h3 className="text-sm font-semibold text-nm-text-primary">
            Dividends &amp; Corporate Action History (5Y)
          </h3>
          <span className="font-mono text-[11px] text-nm-text-muted">
            {corporateActions.events.length} recorded actions
          </span>
        </div>

        {corporateActions.events.length === 0 ? (
          <div className="py-5 text-xs text-nm-text-muted">
            No dividend or stock split records available over the trailing 5-year window.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                  <th className="py-2 pr-3">Ex-Date</th>
                  <th className="py-2 px-3">Action Type</th>
                  <th className="py-2 px-3">Details</th>
                  <th className="py-2 pl-3 text-right">Value / Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle">
                {corporateActions.events.slice(0, 24).map((ev) => (
                  <tr key={ev.id} className="hover:bg-nm-bg-elevated/60">
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-nm-text-primary">
                      {ev.exDate}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={cn(
                          'font-mono text-[11px]',
                          ev.type === 'Stock Split' ? 'text-nm-blue' : 'text-nm-green'
                        )}
                      >
                        {ev.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-nm-text-secondary">{ev.description}</td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-medium text-nm-text-primary">
                      {ev.valueText}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 text-xs text-nm-text-muted">
        {corporateActions.bonusRightsBuybackNote}
      </div>
    </div>
  );
}

export function OperatingAndRiskRayPanel({
  operatingMetrics,
  riskRay,
  companyName,
}: {
  operatingMetrics: StockResearchProfile['operatingMetrics'];
  riskRay: StockResearchProfile['riskRay'];
  companyName: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <section className="lg:col-span-7 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-2">
          <div>
            <h3 className="text-sm font-semibold text-nm-text-primary">
              Industry Operating Metrics
            </h3>
            <div className="text-[11px] text-nm-text-muted">{operatingMetrics.sectorTemplate}</div>
          </div>
          <span className="font-mono text-[11px] text-nm-blue">Sector-Adaptive KPIs</span>
        </div>

        <div className="divide-y divide-nm-border-subtle">
          {operatingMetrics.metrics.map((m) => (
            <div key={m.label} className="py-2.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-medium text-nm-text-primary">{m.label}</div>
                <div className="mt-0.5 text-[11px] text-nm-text-muted">{m.note}</div>
              </div>
              <div className="text-right shrink-0 font-mono">
                <div
                  className={cn(
                    'text-xs font-semibold',
                    m.classification === 'Unavailable' ? 'text-nm-text-muted' : 'text-nm-text-primary'
                  )}
                >
                  {m.value}
                </div>
                <div
                  className={cn(
                    'text-[10px]',
                    m.classification === 'Reported'
                      ? 'text-nm-green'
                      : m.classification === 'Derived'
                        ? 'text-nm-blue'
                        : 'text-nm-amber'
                  )}
                >
                  {m.classification}
                  {m.period ? ` · ${m.period}` : ''}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="lg:col-span-5 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-text-primary">
            <ShieldAlert className="h-4 w-4 text-nm-amber" />
            <span>RiskRay Risk Intelligence</span>
          </div>
          <span className="font-mono text-[11px] text-nm-amber">{riskRay.status}</span>
        </div>

        <p className="text-xs leading-relaxed text-nm-text-secondary">
          {riskRay.note}
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-mono text-nm-text-muted">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            Target Issuer: <span className="text-nm-text-primary">{companyName}</span>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            Risk Layers: <span className="text-nm-text-primary">{riskRay.applicableLayerCount}</span>
          </div>
        </div>

        <Link
          to="/riskray"
          className="inline-block text-xs text-nm-blue hover:underline pt-1"
        >
          Inspect NorthMan RiskRay Architecture →
        </Link>
      </section>
    </div>
  );
}
