import React from 'react';
import { ExternalLink, Info } from 'lucide-react';
import type { ProvenanceMeta, ProvenanceStatus } from '../../types/multiAsset';
import { cn } from '../../utils/cn';

const STATUS_STYLE: Record<ProvenanceStatus, string> = {
  LIVE: 'text-nm-green border-nm-green/35 bg-nm-green/10',
  DELAYED: 'text-nm-blue border-nm-blue/35 bg-nm-blue/10',
  CALCULATED: 'text-nm-green border-nm-border bg-nm-bg-elevated',
  DISCLOSED: 'text-nm-text-secondary border-nm-border bg-nm-bg-elevated',
  HISTORICAL: 'text-nm-amber border-nm-amber/35 bg-nm-amber/10',
  ESTIMATED: 'text-nm-amber border-nm-amber/35 bg-nm-amber/10',
  UNAVAILABLE: 'text-nm-text-muted border-nm-border bg-nm-bg-secondary',
};

export function ProvenanceTag({
  status,
  label,
  className,
}: {
  status: ProvenanceStatus;
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.04em] whitespace-nowrap shrink-0',
        STATUS_STYLE[status],
        className
      )}
    >
      {label ?? status}
    </span>
  );
}

export function ProvenanceStrip({
  provenance,
  compact = false,
  tagLabel,
}: {
  provenance: ProvenanceMeta;
  compact?: boolean;
  tagLabel?: string;
}) {
  const retrievedTime = provenance.retrievedAt
    ? new Date(provenance.retrievedAt).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-nm-text-muted">
      <ProvenanceTag status={provenance.status} label={tagLabel} />
      <span className="text-nm-text-secondary">Source: {provenance.sourceName}</span>
      {provenance.observationDate && (
        <span className="font-mono">As of {provenance.observationDate}</span>
      )}
      {!compact && (
        <>
          <span className="font-mono">Freq: {provenance.frequency}</span>
          <span className="font-mono">Fetched: {retrievedTime}</span>
        </>
      )}
      {provenance.sourceUrl && (
        <a
          href={provenance.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-nm-blue hover:underline"
        >
          <span>Ref</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      )}
      {provenance.methodology && !compact && (
        <span className="inline-flex items-center gap-1 text-nm-text-muted" title={provenance.methodology}>
          <Info className="h-3 w-3 shrink-0" />
          <span className="truncate max-w-[340px]">{provenance.methodology}</span>
        </span>
      )}
    </div>
  );
}
