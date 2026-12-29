import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Database, Download, ExternalLink, Info, X } from 'lucide-react';
import type { EconomiaProviderStatus } from '../../types/economia';
import { getEconomiaExportUrl } from '../api';

export const ECO_EASE = [0.22, 1, 0.36, 1] as const;

export type EcoIndicatorPolarity = 'higher_is_better' | 'lower_is_better' | 'neutral';

export function isPercentageIndicator(unit?: string | null, labelHint?: string | null): boolean {
  const rawUnit = (unit ?? '').trim();
  const lowerUnit = rawUnit.toLowerCase();
  const lowerLabel = (labelHint ?? '').toLowerCase();

  const isPerPopulation =
    lowerUnit.includes('per 1,000') ||
    lowerUnit.includes('per 1000') ||
    lowerUnit.includes('per 100,000') ||
    lowerUnit.includes('per 100000');
  if (isPerPopulation) return false;

  const unitIsQualifier = !rawUnit || /^(modeled|modelled|estimate|index\b)/i.test(rawUnit);
  const labelImpliesPct =
    lowerLabel.includes('(%)') ||
    lowerLabel.includes('(% of') ||
    lowerLabel.includes('annual %') ||
    lowerLabel.includes('unemployment') ||
    lowerLabel.includes('inflation') ||
    lowerLabel.includes('gross debt') ||
    lowerLabel.includes('government debt') ||
    lowerLabel.includes('percent') ||
    lowerLabel.includes('renewable energy consumption') ||
    lowerLabel.includes('access to electricity') ||
    lowerLabel.includes('value added (%');

  return (
    lowerUnit.includes('%') ||
    lowerUnit.includes('percent') ||
    lowerUnit.includes('percentage') ||
    lowerUnit.includes('share of') ||
    (unitIsQualifier && labelImpliesPct)
  );
}

export function isYearsIndicator(unit?: string | null, labelHint?: string | null): boolean {
  const lowerUnit = (unit ?? '').toLowerCase();
  const lowerLabel = (labelHint ?? '').toLowerCase();
  return (
    lowerLabel.includes('life expectancy') ||
    (/\byears?\b/.test(lowerUnit) && !lowerUnit.includes('us$') && !lowerUnit.includes('constant'))
  );
}

export function getIndicatorPolarity(indicatorIdOrLabel?: string | null): EcoIndicatorPolarity {
  const s = (indicatorIdOrLabel ?? '').toLowerCase();
  if (!s) return 'neutral';
  if (
    /unemploy|inflation|cpi\b|consumer price|gross debt|government debt|public debt|central gov.*debt|poverty|gini|mortality|co2|emission|deficit|ggxwdg|gc\.dod|sl\.uem|fp\.cpi/.test(
      s
    )
  ) {
    return 'lower_is_better';
  }
  if (
    /gdp|gni|life expectancy|export|renewable|electricity|literacy|school|income|productivity|employment|ny\.gdp|sp\.dyn\.le00|eg\.fec|eg\.elc|ne\.exp/.test(
      s
    )
  ) {
    if (/current account|net\b|balance/.test(s)) return 'neutral';
    return 'higher_is_better';
  }
  return 'neutral';
}

export function formatEcoDelta(params: {
  changeAbs?: number | null;
  changePct?: number | null;
  unit?: string | null;
  labelHint?: string | null;
  indicatorId?: string | null;
  previousPeriod?: string | null;
}): {
  text: string;
  compactText: string;
  color: string;
  bg: string;
  polarity: EcoIndicatorPolarity;
  isFavorable: boolean | null;
} | null {
  const { changeAbs, changePct, unit, labelHint, indicatorId, previousPeriod } = params;
  const isPct = isPercentageIndicator(unit, labelHint);
  const isYrs = isYearsIndicator(unit, labelHint);
  const polarity = getIndicatorPolarity(`${indicatorId ?? ''} ${labelHint ?? ''}`);

  let deltaNum: number | null = null;
  let suffix = '';
  if (isPct && changeAbs !== null && changeAbs !== undefined && Number.isFinite(changeAbs)) {
    deltaNum = changeAbs;
    suffix = 'pp';
  } else if (isYrs && changeAbs !== null && changeAbs !== undefined && Number.isFinite(changeAbs)) {
    deltaNum = changeAbs;
    suffix = ' yrs';
  } else if (changePct !== null && changePct !== undefined && Number.isFinite(changePct)) {
    deltaNum = changePct;
    suffix = '%';
  } else if (changeAbs !== null && changeAbs !== undefined && Number.isFinite(changeAbs)) {
    deltaNum = changeAbs;
    suffix = '';
  }

  if (deltaNum === null) return null;

  const isZero = Math.abs(deltaNum) < 0.005;
  const sign = deltaNum > 0 ? '+' : '';
  const absVal = Math.abs(deltaNum);
  const decimals = suffix === 'pp' ? (absVal >= 10 ? 1 : 2) : absVal >= 100 ? 0 : absVal >= 10 ? 1 : 2;
  const compactText = isZero ? `0${suffix}` : `${sign}${deltaNum.toFixed(decimals)}${suffix}`;
  const text = previousPeriod ? `${compactText} vs ${previousPeriod}` : compactText;

  if (isZero || polarity === 'neutral') {
    return {
      text,
      compactText,
      color: '#475569',
      bg: '#f1f5f9',
      polarity,
      isFavorable: null,
    };
  }

  const isFavorable = polarity === 'higher_is_better' ? deltaNum > 0 : deltaNum < 0;
  return {
    text,
    compactText,
    color: isFavorable ? '#059669' : '#dc2626',
    bg: isFavorable ? '#ecfdf5' : '#fef2f2',
    polarity,
    isFavorable,
  };
}

export function extractPeriodYear(period?: string | null): number | null {
  if (!period) return null;
  const m = String(period).match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/);
  return m ? Number(m[1]) : null;
}

export function EcoYearBadge({
  period,
  statusFlag,
  referenceYear,
  compact = false,
}: {
  period?: string | null;
  statusFlag?: string | null;
  referenceYear?: number;
  compact?: boolean;
}) {
  if (!period) return null;
  const yr = extractPeriodYear(period);
  const currentYear = new Date().getFullYear();
  const refYear = referenceYear ?? currentYear;
  const lowerFlag = (statusFlag ?? '').toLowerCase();
  const isForecast =
    lowerFlag.includes('forecast') ||
    lowerFlag.includes('projection') ||
    lowerFlag.includes('projected') ||
    (yr !== null && yr > currentYear);
  const isStale = !isForecast && yr !== null && refYear - yr > 2;

  if (isForecast) {
    return (
      <span
        className={`eco-num inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold whitespace-nowrap ${
          compact ? 'text-[10px]' : 'text-[10.5px]'
        }`}
        style={{ backgroundColor: '#eff6ff', color: '#1d4ed8' }}
        title={`Official projection / estimate for ${period}`}
      >
        <span>{lowerFlag.includes('proj') || (yr !== null && yr > currentYear) ? 'Proj.' : 'Est.'}</span>
        <span>{period}</span>
      </span>
    );
  }

  if (isStale) {
    return (
      <span
        className={`eco-num inline-flex items-center rounded px-1.5 py-0.5 font-semibold whitespace-nowrap ${
          compact ? 'text-[10px]' : 'text-[10.5px]'
        }`}
        style={{ backgroundColor: '#fef3c7', color: '#b45309' }}
        title={`Older reference period (${period})`}
      >
        {period}
      </span>
    );
  }

  return (
    <span
      className={`eco-num inline-flex items-center font-medium whitespace-nowrap ${
        compact ? 'text-[10px]' : 'text-[11px]'
      }`}
      style={{ color: 'var(--eco-muted)' }}
    >
      {period}
    </span>
  );
}

const CANONICAL_INDICATOR_LABELS: Record<string, string> = {
  'world_bank:NY.GDP.MKTP.CD': 'GDP (current US$)',
  'world_bank:NY.GDP.MKTP.KD.ZG': 'GDP growth (annual %)',
  'world_bank:NY.GDP.PCAP.CD': 'GDP per capita (current US$)',
  'world_bank:FP.CPI.TOTL.ZG': 'Inflation, consumer prices (annual %)',
  'world_bank:SL.UEM.TOTL.ZS': 'Unemployment, total (% of labor force)',
  'world_bank:SL.UEM.1524.ZS': 'Unemployment, youth total (% ages 15–24)',
  'world_bank:GC.DOD.TOTL.GD.ZS': 'Central government debt, total (% of GDP)',
  'world_bank:BN.CAB.XOKA.GD.ZS': 'Current account balance (% of GDP)',
  'world_bank:NE.EXP.GNFS.ZS': 'Exports of goods and services (% of GDP)',
  'world_bank:SP.DYN.LE00.IN': 'Life expectancy at birth (years)',
  'world_bank:EG.FEC.RNEW.ZS': 'Renewable energy consumption (% of total)',
  'world_bank:FI.RES.TOTL.CD': 'Total reserves, incl. gold (current US$)',
  'world_bank:SP.POP.TOTL': 'Population, total',
  'imf:NGDP_RPCH': 'GDP growth, IMF (annual %, incl. proj.)',
  'imf:PCPIPCH': 'Inflation, IMF (annual %, incl. proj.)',
  'imf:GGXWDG_NGDP': 'General government gross debt (% of GDP)',
};

export function getCanonicalIndicatorLabel(
  indicatorId: string | null | undefined,
  fallback?: string | null
): string {
  if (!indicatorId) return fallback ?? '';
  return CANONICAL_INDICATOR_LABELS[indicatorId] ?? fallback ?? indicatorId;
}

export function describeUnitScale(
  unit: string | null | undefined,
  values: Array<number | null | undefined>
): string {
  const base = (unit ?? 'see source').trim();
  const maxAbs = values.reduce<number>(
    (acc, v) => (v !== null && v !== undefined && Number.isFinite(v) ? Math.max(acc, Math.abs(v)) : acc),
    0
  );
  if (maxAbs === 0) return base;
  const lower = base.toLowerCase();
  if (lower.includes('%') || lower.includes('percent') || lower.includes('year') || lower.includes('index')) {
    return base;
  }
  if (maxAbs >= 1e12) return `${base} (trillions)`;
  if (maxAbs >= 1e9) return `${base} (billions)`;
  if (maxAbs >= 1e6) return `${base} (millions)`;
  return base;
}

const COMPACT_COUNTRY_NAMES: Record<string, string> = {
  'Russian Federation': 'Russia',
  'Korea, Rep.': 'South Korea',
  'Korea, Dem. People\'s Rep.': 'North Korea',
  'Iran, Islamic Rep.': 'Iran',
  'Egypt, Arab Rep.': 'Egypt',
  'Venezuela, RB': 'Venezuela',
  'Syrian Arab Republic': 'Syria',
  'Slovak Republic': 'Slovakia',
  'Czech Republic': 'Czechia',
  'Turkiye': 'Türkiye',
  'Congo, Dem. Rep.': 'DR Congo',
  'Congo, Rep.': 'Congo',
  'Lao PDR': 'Laos',
  'Kyrgyz Republic': 'Kyrgyzstan',
  'Yemen, Rep.': 'Yemen',
  'Bahamas, The': 'Bahamas',
  'Gambia, The': 'Gambia',
  'Brunei Darussalam': 'Brunei',
  'Hong Kong SAR, China': 'Hong Kong',
  'Macao SAR, China': 'Macao',
  'United States of America': 'United States',
  'United Arab Emirates': 'UAE',
  'Bosnia and Herzegovina': 'Bosnia & Herz.',
  'Trinidad and Tobago': 'Trinidad & Tobago',
  'North America': 'N. America',
  'Latin America & Caribbean': 'LatAm & Caribbean',
  'Sub-Saharan Africa': 'Sub-Saharan Africa',
  'East Asia & Pacific': 'E. Asia & Pacific',
  'Europe & Central Asia': 'Europe & C. Asia',
  'Middle East & North Africa': 'MENA',
  'Middle East, North Africa, Afghanistan & Pakistan': 'MENA & Pakistan',
};

export function formatCompactCountryName(name: string | null | undefined, ultraCompact = false): string {
  if (!name) return '';
  const trimmed = name.trim();
  if (ultraCompact) {
    if (trimmed === 'United States' || trimmed === 'United States of America') return 'USA';
    if (trimmed === 'United Kingdom') return 'UK';
  }
  return COMPACT_COUNTRY_NAMES[trimmed] ?? trimmed;
}

export function normalizeIndicatorCategoryLabel(
  title: string | null | undefined,
  fallbackLabel?: string | null
): string {
  const t = (title ?? '').toLowerCase();
  if (!t) return fallbackLabel ?? 'Economics';
  if (/\b(gdp|gross domestic product|gni|gross national income|gnp|final consumption|capital formation|gross savings)\b/.test(t)) {
    return 'National Accounts';
  }
  if (/\b(unemploy|employment|labor force|labour force|wage|participation rate)\b/.test(t)) {
    return 'Labour Markets';
  }
  if (/\b(inflation|consumer price|cpi\b|producer price|deflator|price index)\b/.test(t)) {
    return 'Inflation & Prices';
  }
  if (/\b(interest rate|policy rate|money supply|broad money|exchange rate|central bank)\b/.test(t)) {
    return 'Monetary Policy';
  }
  if (/\b(government debt|public debt|gross debt|fiscal|tax revenue|budget|deficit|government expenditure|central government|general government)\b/.test(t)) {
    return 'Public Finance';
  }
  if (/\b(exports?|imports?|trade balance|current account|foreign direct investment|remittances?|total reserves|external debt)\b/.test(t)) {
    return 'Trade & External';
  }
  if (/\b(access to electricity|renewable energy|electric power|energy use|fossil fuel|oil|natural gas|coal)\b/.test(t)) {
    return 'Energy & Infra';
  }
  if (/\b(population|urban population|rural population|fertility|birth rate|death rate|migration|age dependency)\b/.test(t)) {
    return 'Demographics';
  }
  if (/\b(agriculture|agricultural|manufacturing|industrial|services.*value added|industry.*value added|crop|cereal|tourism)\b/.test(t)) {
    return 'Industry';
  }
  if (/\b(life expectancy|mortality|poverty|gini|literacy|school|education|health|sanitation|drinking water)\b/.test(t)) {
    return 'Social Dev';
  }
  if (/\b(co2|carbon|greenhouse|emission|forest|air pollution|pm2\.5|freshwater|land area)\b/.test(t)) {
    return 'Environment';
  }
  if (/\b(research and development|r&d|patent|broadband|internet user|mobile cellular|ict\b)\b/.test(t)) {
    return 'Tech & R&D';
  }
  return fallbackLabel ?? 'Economics';
}

export function formatEcoValue(
  value: number | null | undefined,
  unit?: string | null,
  compact = true,
  labelHint?: string | null
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rawUnit = (unit ?? '').trim();
  const lowerUnit = rawUnit.toLowerCase();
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

  if (isPercentageIndicator(rawUnit, labelHint)) {
    return `${value.toFixed(Math.abs(value) >= 10 ? 1 : 2)}%`;
  }

  if (isYearsIndicator(rawUnit, labelHint)) {
    return `${value.toFixed(abs >= 10 ? 2 : 1)} yrs`;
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

export function EcoAnimatedValue({
  value,
  unit,
  compact = true,
  labelHint,
  duration = 620,
}: {
  value: number | null | undefined;
  unit?: string | null;
  compact?: boolean;
  labelHint?: string | null;
  duration?: number;
}) {
  const [display, setDisplay] = useState<number | null | undefined>(value);
  const prevRef = useRef<number | null>(null);

  useEffect(() => {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      setDisplay(value);
      prevRef.current = null;
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }

    const from = prevRef.current !== null && Number.isFinite(prevRef.current) ? prevRef.current : 0;
    if (from === value) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Smooth deceleration closely matching cubic-bezier(0.22, 1, 0.36, 1)
      const eased = 1 - Math.pow(1 - t, 3.2);
      setDisplay(from + (value - from) * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
        prevRef.current = value;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  return (
    <span className="eco-num">
      {formatEcoValue(display, unit, compact, labelHint)}
    </span>
  );
}

export function EcoLoadingPanel({ label = 'Loading economic data...' }: { label?: string }) {
  return (
    <div className="eco-card p-6 sm:p-8 space-y-4" role="status" aria-live="polite" aria-label={label}>
      <div className="flex items-center gap-3">
        <div
          className="h-4 w-4 rounded-full border-2 border-t-transparent animate-spin shrink-0"
          style={{ borderColor: 'var(--eco-cobalt)', borderTopColor: 'transparent' }}
          aria-hidden="true"
        />
        <p className="text-xs sm:text-sm font-medium" style={{ color: 'var(--eco-ink-soft)' }}>
          {label}
        </p>
      </div>
      <div className="space-y-2.5" aria-hidden="true">
        <div className="h-4 w-2/5 rounded-md eco-shimmer" />
        <div className="h-24 w-full rounded-xl eco-shimmer" />
        <div className="grid grid-cols-3 gap-2.5">
          <div className="h-10 rounded-lg eco-shimmer" />
          <div className="h-10 rounded-lg eco-shimmer" />
          <div className="h-10 rounded-lg eco-shimmer" />
        </div>
      </div>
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
    return { x, y };
  });
  const d = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const last = coords[coords.length - 1];
  const animKey = `${points[0].period}-${points[points.length - 1].period}-${vals[vals.length - 1].toFixed(2)}`;
  return (
    <svg
      key={animKey}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block shrink-0"
      aria-hidden="true"
    >
      <motion.path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0, opacity: 0.35 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.65, ease: ECO_EASE }}
      />
      <motion.circle
        cx={last.x}
        cy={last.y}
        r="2.2"
        fill={color}
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.22, delay: 0.56, ease: ECO_EASE }}
        style={{ transformOrigin: `${last.x}px ${last.y}px` }}
      />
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

