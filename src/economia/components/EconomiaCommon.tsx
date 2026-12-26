import React from 'react';
import { AlertCircle, Database, Download, ExternalLink, Info } from 'lucide-react';
import type { EconomiaProviderStatus } from '../../types/economia';
import { getEconomiaExportUrl } from '../api';

export function formatEcoValue(
  value: number | null | undefined,
  unit?: string | null,
  compact = true
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const lowerUnit = (unit ?? '').toLowerCase();
  const abs = Math.abs(value);

  if (lowerUnit.includes('us$') || lowerUnit.includes('usd') || lowerUnit.includes('international $')) {
    if (compact) {
      if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
      if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
      if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
    }
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: abs >= 100 ? 0 : 2,
    }).format(value);
  }

  if (lowerUnit.includes('eur')) {
    return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: abs >= 100 ? 0 : 1 }).format(value)} €M`;
  }

  if (lowerUnit.includes('%') || lowerUnit.includes('percent') || lowerUnit.includes('rate')) {
    return `${value.toFixed(Math.abs(value) >= 10 ? 1 : 2)}%`;
  }

  if (compact) {
    if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
    if (abs >= 1e4) return `${(value / 1e3).toFixed(1)}K`;
  }

  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: abs >= 100 ? 1 : 2,
  }).format(value);
}

export function formatEcoDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function EcoStatusBadge({ status }: { status: EconomiaProviderStatus }) {
  const map: Record<
    EconomiaProviderStatus,
    { label: string; bg: string; color: string }
  > = {
    verified_live: {
      label: 'Verified Live',
      bg: 'var(--eco-teal-soft)',
      color: 'var(--eco-teal)',
    },
    verified_live_with_limits: {
      label: 'Live (Catalogue / Limits)',
      bg: 'var(--eco-cobalt-soft)',
      color: 'var(--eco-cobalt)',
    },
    requires_credentials: {
      label: 'Requires API Key',
      bg: 'var(--eco-ochre-soft)',
      color: 'var(--eco-ochre)',
    },
    requires_legal_review: {
      label: 'Legal Review Pending',
      bg: 'var(--eco-ochre-soft)',
      color: 'var(--eco-ochre)',
    },
    temporarily_unavailable: {
      label: 'Temporarily Unavailable',
      bg: 'var(--eco-rose-soft)',
      color: 'var(--eco-rose)',
    },
    disabled: {
      label: 'Disabled',
      bg: 'var(--eco-surface-alt)',
      color: 'var(--eco-muted)',
    },
    planned: {
      label: 'Planned',
      bg: 'var(--eco-surface-alt)',
      color: 'var(--eco-ink-soft)',
    },
  };
  const cfg = map[status] ?? map.planned;
  return (
    <span
      className="inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap"
      style={{ backgroundColor: cfg.bg, color: cfg.color }}
    >
      {cfg.label}
    </span>
  );
}

export function EcoLoadingPanel({ label = 'Loading economic data...' }: { label?: string }) {
  return (
    <div className="eco-card p-8 flex flex-col items-center justify-center gap-3 text-center">
      <div
        className="h-6 w-6 rounded-full border-2 border-t-transparent animate-spin"
        style={{ borderColor: 'var(--eco-cobalt)', borderTopColor: 'transparent' }}
        aria-hidden="true"
      />
      <p className="text-sm font-medium" style={{ color: 'var(--eco-ink-soft)' }}>
        {label}
      </p>
    </div>
  );
}

export function EcoErrorPanel({
  title = 'Unable to load economic data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="eco-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
      style={{ borderColor: '#ecc5cb', backgroundColor: 'var(--eco-rose-soft)' }}
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" style={{ color: 'var(--eco-rose)' }} />
        <div>
          <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
            {title}
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--eco-ink-soft)' }}>
            {message}
          </p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="eco-btn-secondary px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EcoEmptyPanel({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="eco-card p-8 flex flex-col items-center justify-center text-center gap-2">
      <Database className="h-6 w-6 mb-1" style={{ color: 'var(--eco-muted)' }} />
      <h3 className="text-sm font-semibold" style={{ color: 'var(--eco-ink)' }}>
        {title}
      </h3>
      <p className="text-xs max-w-md" style={{ color: 'var(--eco-muted)' }}>
        {description}
      </p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function EcoAttributionBar({
  providerName,
  licenseLabel,
  attributionText,
  sourceUrl,
  seriesId,
  canExport,
}: {
  providerName: string;
  licenseLabel?: string;
  attributionText: string;
  sourceUrl?: string | null;
  seriesId?: string | null;
  canExport?: boolean;
}) {
  return (
    <div
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 mt-3 text-[11.5px]"
      style={{ borderTop: '1px solid var(--eco-border)', color: 'var(--eco-muted)' }}
    >
      <div className="flex items-start gap-1.5 min-w-0">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: 'var(--eco-cobalt)' }} />
        <span className="leading-relaxed">
          <strong style={{ color: 'var(--eco-ink-soft)' }}>{providerName}</strong>
          {licenseLabel ? ` · ${licenseLabel}` : ''} — {attributionText}
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium hover:underline"
            style={{ color: 'var(--eco-cobalt)' }}
          >
            <span>Source</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
        {seriesId && canExport ? (
          <a
            href={getEconomiaExportUrl(seriesId)}
            className="inline-flex items-center gap-1 font-medium hover:underline"
            style={{ color: 'var(--eco-teal)' }}
          >
            <Download className="h-3 w-3" />
            <span>CSV</span>
          </a>
        ) : seriesId ? (
          <span
            className="text-[11px]"
            title="CSV export restricted under provider licensing terms."
          >
            Export restricted
          </span>
        ) : null}
      </div>
    </div>
  );
}
