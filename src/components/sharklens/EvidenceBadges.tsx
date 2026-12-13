import React from 'react';
import type {
  AvailabilityStatus,
  ChangeClassification,
  EvidenceClass,
} from '../../types/sharkLens';
import { cn } from '../../utils/cn';

export function EvidenceClassBadge({ evidenceClass }: { evidenceClass: EvidenceClass }) {
  const tone =
    evidenceClass === 'CONFIRMED DISCLOSED TRANSACTION'
      ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
      : evidenceClass === 'REPORTED HOLDING CHANGE'
        ? 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
        : evidenceClass === 'AGGREGATE MARKET FLOW'
          ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
          : 'border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-[#C084FC]';

  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.03em] whitespace-nowrap',
        tone
      )}
    >
      {evidenceClass}
    </span>
  );
}

export function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const tone =
    status === 'Available'
      ? 'border-nm-green/40 text-nm-green'
      : status === 'Delayed'
        ? 'border-nm-blue/40 text-nm-blue'
        : status === 'Incomplete' || status === 'Unverified'
          ? 'border-nm-amber/40 text-nm-amber'
          : 'border-nm-border text-nm-text-muted';

  return (
    <span
      className={cn(
        'inline-flex items-center rounded border bg-nm-bg-secondary px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap',
        tone
      )}
    >
      {status}
    </span>
  );
}

export function ChangeTypeBadge({ changeType }: { changeType: ChangeClassification }) {
  const label =
    changeType === 'NEW_POSITION'
      ? 'NEW POSITION'
      : changeType === 'INCREASED'
        ? 'INCREASED'
        : changeType === 'REDUCED'
          ? 'REDUCED'
          : changeType === 'REPORTED_EXIT'
            ? 'REPORTED EXIT'
            : changeType === 'UNCHANGED'
              ? 'UNCHANGED'
              : 'INCOMPLETE DATA';

  const tone =
    changeType === 'NEW_POSITION' || changeType === 'INCREASED'
      ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
      : changeType === 'REDUCED' || changeType === 'REPORTED_EXIT'
        ? 'border-nm-red/40 bg-nm-red/10 text-nm-red'
        : changeType === 'INCOMPLETE_DATA'
          ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
          : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary';

  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.03em] whitespace-nowrap',
        tone
      )}
    >
      {label}
    </span>
  );
}
