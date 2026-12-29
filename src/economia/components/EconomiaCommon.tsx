import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Database, Download, ExternalLink, Info, X } from 'lucide-react';
import type { EconomiaProviderStatus } from '../../types/economia';
import { getEconomiaExportUrl } from '../api';

export function formatEcoValue(
  value: number | null | undefined,
  unit?: string | null,
  compact = true,
  labelHint?: string | null
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rawUnit = (unit ?? '').trim();
  const lowerUnit = rawUnit.toLowerCase();
  const lowerLabel = (labelHint ?? '').toLowerCase();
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

  const isPerPopulation =
    lowerUnit.includes('per 1,000') ||
    lowerUnit.includes('per 1000') ||
    lowerUnit.includes('per 100,000') ||
    lowerUnit.includes('per 100000');
  const unitIsQualifier = !rawUnit || /^(modeled|modelled|estimate)/i.test(rawUnit);
  const labelImpliesPct =
    lowerLabel.includes('(%)') ||
    lowerLabel.includes('(% of') ||
    lowerLabel.includes('annual %') ||
    lowerLabel.includes('unemployment') ||
    lowerLabel.includes('inflation') ||
    lowerLabel.includes('percent');

  if (
    !isPerPopulation &&
    (lowerUnit.includes('%') ||
      lowerUnit.includes('percent') ||
      lowerUnit.includes('percentage') ||
      lowerUnit.includes('share of') ||
      (unitIsQualifier && labelImpliesPct))
  ) {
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

export function EcoSparkline({
  points,
  color = 'var(--eco-cobalt)',
  height = 28,
  width = 88,
}: {
  points?: Array<{ period: string; value: number }>;
  color?: string;
  height?: number;
  width?: number;
}) {
  if (!points || points.length < 2) return null;
  const vals = points.map((p) => p.value).filter((v) => Number.isFinite(v));
  if (vals.length < 2) return null;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || Math.abs(max) * 0.1 || 1;
  const pad = 2.5;
  const coords = points.map((p, idx) => {
    const x = pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (p.value - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const last = coords[coords.length - 1].split(',');
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block shrink-0"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
      <circle cx={last[0]} cy={last[1]} r="2" fill={color} />
    </svg>
  );
}

export function EcoDataInfoButton({
  title,
  providerName,
  unit,
  period,
  frequency,
  lastUpdated,
  statusFlag,
  licenseLabel,
  attributionText,
  notes,
  sourceUrl,
  seriesId,
  canExport,
}: {
  title?: string;
  providerName: string;
  unit?: string | null;
  period?: string | null;
  frequency?: string | null;
  lastUpdated?: string | null;
  statusFlag?: string | null;
  licenseLabel?: string | null;
  attributionText?: string | null;
  notes?: string | null;
  sourceUrl?: string | null;
  seriesId?: string | null;
  canExport?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={title ? `Data information for ${title}` : 'Data information'}
        aria-expanded={open}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors cursor-pointer hover:bg-[#eef3fb]"
        style={{ borderColor: 'var(--eco-border-strong)', color: 'var(--eco-muted)' }}
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Statistical metadata"
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 z-50 mt-2 w-72 sm:w-80 rounded-lg border p-3.5 text-left text-xs shadow-lg"
          style={{
            backgroundColor: 'var(--eco-surface)',
            borderColor: 'var(--eco-border-strong)',
            color: 'var(--eco-ink-soft)',
          }}
        >
          <div className="flex items-start justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--eco-border)' }}>
            <div className="font-semibold text-[12px]" style={{ color: 'var(--eco-ink)' }}>
              {title ?? 'Statistical Metadata'}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close metadata panel"
              className="p-0.5 rounded hover:bg-[#f0f3f8] cursor-pointer"
              style={{ color: 'var(--eco-muted)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <dl className="mt-2 space-y-1.5 text-[11px]">
            <div className="flex justify-between gap-3">
              <dt style={{ color: 'var(--eco-muted)' }}>Source</dt>
              <dd className="font-medium text-right" style={{ color: 'var(--eco-ink)' }}>{providerName}</dd>
            </div>
            {period && (
              <div className="flex justify-between gap-3">
                <dt style={{ color: 'var(--eco-muted)' }}>Reference period</dt>
                <dd className="eco-num font-medium text-right" style={{ color: 'var(--eco-ink)' }}>{period}</dd>
              </div>
            )}
            {unit && (
              <div className="flex justify-between gap-3">
                <dt style={{ color: 'var(--eco-muted)' }}>Unit</dt>
                <dd className="text-right" style={{ color: 'var(--eco-ink)' }}>{unit}</dd>
              </div>
            )}
            {frequency && (
              <div className="flex justify-between gap-3">
                <dt style={{ color: 'var(--eco-muted)' }}>Frequency</dt>
                <dd className="text-right" style={{ color: 'var(--eco-ink)' }}>{frequency}</dd>
              </div>
            )}
            {statusFlag && (
              <div className="flex justify-between gap-3">
                <dt style={{ color: 'var(--eco-muted)' }}>Observation status</dt>
                <dd className="capitalize text-right" style={{ color: 'var(--eco-ink)' }}>{statusFlag}</dd>
              </div>
            )}
            {lastUpdated && (
              <div className="flex justify-between gap-3">
                <dt style={{ color: 'var(--eco-muted)' }}>Last updated</dt>
                <dd className="eco-num text-right" style={{ color: 'var(--eco-ink)' }}>{formatEcoDate(lastUpdated)}</dd>
              </div>
            )}
            {licenseLabel && (
              <div className="flex justify-between gap-3">
                <dt style={{ color: 'var(--eco-muted)' }}>License</dt>
                <dd className="text-right" style={{ color: 'var(--eco-ink)' }}>{licenseLabel}</dd>
              </div>
            )}
          </dl>
          {(attributionText || notes) && (
            <p className="mt-2 pt-2 border-t text-[10.5px] leading-relaxed" style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-muted)' }}>
              {notes ?? attributionText}
            </p>
          )}
          {(sourceUrl || (seriesId && canExport)) && (
            <div className="mt-2.5 pt-2 border-t flex items-center justify-between gap-2 text-[11px]" style={{ borderColor: 'var(--eco-border)' }}>
              {sourceUrl ? (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: 'var(--eco-cobalt)' }}
                >
                  <span>Official source</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span />
              )}
              {seriesId && canExport && (
                <a
                  href={getEconomiaExportUrl(seriesId)}
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: 'var(--eco-teal)' }}
                >
                  <Download className="h-3 w-3" />
                  <span>CSV</span>
                </a>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function EcoAvailabilityText({
  observationsCount,
  countriesCount,
  metadataOnly,
  unavailable,
}: {
  observationsCount: number;
  countriesCount?: number;
  metadataOnly?: boolean;
  unavailable?: boolean;
}) {
  if (unavailable) {
    return (
      <span className="font-medium" style={{ color: 'var(--eco-rose)' }}>
        Temporarily unavailable
      </span>
    );
  }
  if (metadataOnly) {
    return (
      <span className="font-medium" style={{ color: 'var(--eco-ochre)' }}>
        Metadata only
      </span>
    );
  }
  if (observationsCount > 0) {
    if (countriesCount !== undefined && countriesCount > 0 && countriesCount < 120) {
      return (
        <span className="font-medium" style={{ color: 'var(--eco-teal)' }}>
          Partially populated · {countriesCount} economies
        </span>
      );
    }
    return (
      <span className="font-medium" style={{ color: 'var(--eco-teal)' }}>
        {countriesCount ? `Observations available · ${countriesCount} economies` : 'Observations available'}
      </span>
    );
  }
  return (
    <span className="font-medium" style={{ color: 'var(--eco-muted)' }}>
      Not yet ingested
    </span>
  );
}

