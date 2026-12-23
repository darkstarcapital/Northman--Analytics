import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';
import type { IpoDataStatus, IpoResearchCompleteness, IpoStatus } from '../../types/ipo';
import { findIpoGlossaryItem } from '../../data/ipoEducationData';
import { cn } from '../../utils/cn';

const STATUS_LABELS: Record<IpoStatus, string> = {
  draft_filed: 'DRHP Draft Filed',
  sebi_observations_received: 'SEBI Observations',
  rhp_filed: 'RHP Filed (Dates Awaited)',
  announced: 'Announced',
  dates_awaited: 'Dates Awaited',
  upcoming: 'Confirmed Upcoming',
  open: 'Open',
  closed: 'Closed',
  allotment_pending: 'Allotment Pending',
  allotted: 'Allotted',
  listed: 'Listed / Prospectus',
  withdrawn: 'Withdrawn',
  deferred: 'Deferred',
};

const COMPLETENESS_META: Record<IpoResearchCompleteness, { label: string; cls: string }> = {
  research_complete: {
    label: 'Research Complete',
    cls: 'border-nm-green/45 bg-nm-green/15 text-nm-green',
  },
  financials_verified: {
    label: 'Financials Verified',
    cls: 'border-nm-green/35 bg-nm-green/10 text-nm-green',
  },
  partially_enriched: {
    label: 'Partially Enriched',
    cls: 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue',
  },
  documents_available: {
    label: 'Docs Available',
    cls: 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary',
  },
  metadata_only: {
    label: 'Metadata Only',
    cls: 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-muted',
  },
  manual_review_required: {
    label: 'Manual Review',
    cls: 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber',
  },
  source_unavailable: {
    label: 'Source Unavailable',
    cls: 'border-nm-red/40 bg-nm-red/10 text-nm-red',
  },
};

const DATA_STATUS_META: Record<IpoDataStatus, { label: string; cls: string }> = {
  verified: {
    label: 'Verified',
    cls: 'border-nm-green/35 bg-nm-green/10 text-nm-green',
  },
  awaiting_verification: {
    label: 'Awaiting Verification',
    cls: 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber',
  },
  stale: {
    label: 'Stale',
    cls: 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber',
  },
  unavailable: {
    label: 'Unavailable',
    cls: 'border-nm-border bg-nm-bg-secondary text-nm-text-muted',
  },
  not_applicable: {
    label: 'N/A',
    cls: 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-muted',
  },
  source_permission_pending: {
    label: 'Official Link Only',
    cls: 'border-nm-blue/35 bg-nm-blue/10 text-nm-blue',
  },
};

export function IpoStatusBadge({ status, className }: { status: IpoStatus; className?: string }) {
  const tone =
    status === 'open'
      ? 'border-nm-blue/45 bg-nm-blue/10 text-nm-blue'
      : status === 'upcoming'
        ? 'border-nm-green/45 bg-nm-green/10 text-nm-green'
        : status === 'rhp_filed' || status === 'sebi_observations_received'
          ? 'border-nm-blue/35 bg-nm-blue/[0.08] text-nm-blue'
          : status === 'listed'
            ? 'border-nm-border bg-nm-bg-elevated text-nm-text-primary'
            : status === 'withdrawn' || status === 'deferred'
              ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
              : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary';

  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider whitespace-nowrap',
        tone,
        className
      )}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function IpoCompletenessBadge({
  completeness,
  className,
}: {
  completeness: IpoResearchCompleteness;
  className?: string;
}) {
  const meta = COMPLETENESS_META[completeness] ?? COMPLETENESS_META.metadata_only;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap',
        meta.cls,
        className
      )}
    >
      {meta.label}
    </span>
  );
}

export function IpoDataStatusBadge({
  status,
  className,
}: {
  status: IpoDataStatus;
  className?: string;
}) {
  const meta = DATA_STATUS_META[status] ?? DATA_STATUS_META.unavailable;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap',
        meta.cls,
        className
      )}
    >
      {meta.label}
    </span>
  );
}

export function UnderstandMetricButton({
  term,
  label,
  className,
}: {
  term: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const item = findIpoGlossaryItem(term);
  if (!item) return null;

  return (
    <span className={cn('inline-block', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11px] font-normal text-nm-blue hover:underline cursor-pointer"
      >
        <HelpCircle className="h-3 w-3 shrink-0" />
        <span>{label ?? 'Understand'}</span>
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>
      {open && (
        <div className="mt-2 rounded-md border border-nm-border bg-nm-bg-secondary p-3 text-left text-xs text-nm-text-secondary space-y-1.5 max-w-md">
          <div className="font-semibold text-nm-text-primary">{item.term}</div>
          <p className="leading-relaxed">{item.summary}</p>
          <p className="text-[11px]">
            <span className="font-medium text-nm-text-primary">Example:</span> {item.example}
          </p>
          <p className="text-[11px] text-nm-amber">
            <span className="font-medium">Note:</span> {item.watchOut}
          </p>
        </div>
      )}
    </span>
  );
}
