import React from 'react';
import { ExternalLink, Radar } from 'lucide-react';
import type { MultiAssetSharkLensItem, MultiAssetSharkLensPanel as PanelData } from '../../types/multiAsset';
import { cn } from '../../utils/cn';

const EVIDENCE_TONE: Record<MultiAssetSharkLensItem['evidenceClass'], string> = {
  'CONFIRMED DISCLOSED TRANSACTION': 'text-nm-green border-nm-green/35 bg-nm-green/10',
  'REPORTED HOLDING CHANGE': 'text-nm-blue border-nm-blue/35 bg-nm-blue/10',
  'AGGREGATE MARKET FLOW': 'text-nm-amber border-nm-amber/35 bg-nm-amber/10',
  'DERIVED INSTITUTIONAL SIGNAL': 'text-nm-text-secondary border-nm-border bg-nm-bg-elevated',
};

export function MultiAssetSharkLensPanel({ panel }: { panel: PanelData }) {
  return (
    <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3.5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-nm-green">
            <Radar className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Shark Lens · Institutional &amp; Market Intelligence</span>
          </div>
          <p className="mt-1 text-xs text-nm-text-secondary">
            Institutional flows, disclosed filings, and category activity for {panel.instrumentLabel}
          </p>
        </div>
        <span className="font-mono text-[11px] text-nm-text-muted shrink-0">
          Retrieved{' '}
          {new Date(panel.retrievedAt).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })}
        </span>
      </div>

      {panel.items.length === 0 ? (
        <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-4 text-xs text-nm-text-secondary">
          {panel.availabilityNote}
        </div>
      ) : (
        <div className="space-y-2.5">
          {panel.items.map((item) => (
            <div
              key={item.id}
              className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5 space-y-2"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] tracking-[0.03em] whitespace-nowrap',
                        EVIDENCE_TONE[item.evidenceClass]
                      )}
                    >
                      {item.evidenceClass}
                    </span>
                    <span className="text-[11px] font-medium text-nm-text-secondary">{item.actorOrSource}</span>
                  </div>
                  <div className="text-xs font-semibold text-nm-text-primary">{item.title}</div>
                </div>
                <div className="text-left sm:text-right shrink-0 font-mono tabular-nums">
                  <div className="text-xs font-semibold text-nm-text-primary">{item.metricValue}</div>
                  <div className="text-[10px] text-nm-text-muted">{item.direction}</div>
                </div>
              </div>

              <p className="text-xs text-nm-text-secondary leading-relaxed">{item.summary}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-nm-border-subtle pt-2 text-[11px] text-nm-text-muted">
                <span>
                  {item.sourceName} · Obs: {item.reportDate ?? 'Latest'} · Lag: {item.filingLag}
                </span>
                {item.sourceUrl && (
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                  >
                    <span>Official Source</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
          <div className="text-[11px] text-nm-text-muted pt-1">{panel.availabilityNote}</div>
        </div>
      )}
    </section>
  );
}
