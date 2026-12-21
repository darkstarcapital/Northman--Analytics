import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { cn } from '../../utils/cn';

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded bg-nm-bg-elevated',
        className
      )}
      aria-hidden="true"
    />
  );
}

export function EmptyStatePanel({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-nm-border-subtle bg-nm-bg-card px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-elevated text-nm-text-secondary">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-nm-text-primary">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-nm-text-secondary">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function UnavailableStatePanel({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-nm-border-subtle bg-nm-bg-card px-6 py-10 text-center">
      <AlertTriangle className="h-6 w-6 text-nm-amber mb-2.5" aria-hidden="true" />
      <h3 className="text-sm font-semibold text-nm-text-primary">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-nm-text-secondary">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-nm-border-subtle bg-nm-bg-elevated px-3.5 py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-border transition-colors cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry Connection</span>
        </button>
      )}
    </div>
  );
}
