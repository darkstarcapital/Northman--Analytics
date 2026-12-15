import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { DataFeedStatus } from '../../types/terminal';
import { formatSignedPercent } from '../../utils/formatters';
import { cn } from '../../utils/cn';

export function ChangeIndicator({
  percent,
  absText,
  size = 'sm',
  showIcon = true,
}: {
  percent: number;
  absText?: string;
  size?: 'xs' | 'sm' | 'md';
  showIcon?: boolean;
}) {
  const isPositive = percent > 0;
  const isNegative = percent < 0;

  const colorClass = isPositive
    ? 'text-nm-green'
    : isNegative
      ? 'text-nm-red'
      : 'text-nm-text-secondary';

  const sizeClass =
    size === 'xs'
      ? 'text-xs'
      : size === 'md'
        ? 'text-sm font-medium'
        : 'text-[13px] font-medium';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-mono tabular-nums whitespace-nowrap',
        colorClass,
        sizeClass
      )}
    >
      {showIcon &&
        (isPositive ? (
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : isNegative ? (
          <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ))}
      <span>{formatSignedPercent(percent)}</span>
      {absText && <span className="text-nm-text-secondary font-normal ml-1">{absText}</span>}
    </span>
  );
}

const STATUS_LABEL_MAP: Record<
  DataFeedStatus,
  { label: string; shortLabel: string; tone: string }
> = {
  live: { label: 'Market Open · Live Feed', shortLabel: 'Live Feed', tone: 'text-nm-green' },
  delayed: { label: 'Delayed Feed (15m)', shortLabel: 'Delayed 15m', tone: 'text-nm-blue' },
  closed: { label: 'Market Closed', shortLabel: 'Closed', tone: 'text-nm-text-secondary' },
  snapshot: { label: 'Reference Snapshot', shortLabel: 'Snapshot', tone: 'text-nm-amber' },
  unavailable: { label: 'Feed Unavailable', shortLabel: 'Offline', tone: 'text-nm-red' },
};

export function FeedStatusLabel({
  status,
  compact = false,
  className,
}: {
  status: DataFeedStatus;
  compact?: boolean;
  className?: string;
}) {
  const info = STATUS_LABEL_MAP[status] ?? STATUS_LABEL_MAP.snapshot;
  return (
    <span className={cn('text-xs font-medium whitespace-nowrap', info.tone, className)}>
      {compact ? info.shortLabel : info.label}
    </span>
  );
}
