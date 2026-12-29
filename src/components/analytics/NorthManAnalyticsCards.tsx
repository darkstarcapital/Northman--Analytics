import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Scale,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  DEFAULT_MACRO_REGIMES,
  buildHighInflationRegimes,
  computeCorrelation,
  computeCurrencyAdjustedReturn,
  computeDrawdownAndPatience,
  computeGoalSip,
  computeMacroRegimePerformance,
  computeMissedBestDays,
  computePostTaxEstimate,
  computeRealReturn,
  computeRebalanceBonus,
  computeRollingConsistency,
  computeSipBacktest,
  computeSwpBacktest,
  computeTimingRealityCheck,
  generatePlainEnglishVerdict,
  type CpiObservation,
  type TimeSeriesPoint,
} from '../../lib/northmanEngine';
import { formatInrCompact, formatRecoveryDuration } from '../../utils/mutualFundHelpers';
import { useNmReducedMotion } from '../../motion';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { cn } from '../../utils/cn';

export { CommissionLeakageCard as DirectRegularLeakageCard } from '../multiasset/MutualFundWidgets';

const EASE = [0.22, 1, 0.36, 1] as const;

export interface AnalyticsToggleState {
  realInflation: boolean;
  postTax: boolean;
  currencyUsd: boolean;
}

// ============================================================================
// 1. ANALYTICS TOGGLE BAR (After Inflation / Post-Tax / INR <-> USD)
// ============================================================================
export function AnalyticsToggleBar({
  value,
  onChange,
  cpiAvailable,
  fxAvailable,
  assetType = 'equity',
  nominalCagrPct,
  cpiSeries,
  series,
  usdInrSeries,
}: {
  value: AnalyticsToggleState;
  onChange: (next: AnalyticsToggleState) => void;
  cpiAvailable: boolean;
  fxAvailable: boolean;
  assetType?: 'equity' | 'debt';
  nominalCagrPct?: number | null;
  cpiSeries?: CpiObservation[];
  series?: TimeSeriesPoint[];
  usdInrSeries?: TimeSeriesPoint[];
}) {
  const realInfo = useMemo(() => {
    if (!value.realInflation || !cpiAvailable || !cpiSeries?.length || nominalCagrPct == null) {
      return null;
    }
    return computeRealReturn(nominalCagrPct, cpiSeries);
  }, [value.realInflation, cpiAvailable, cpiSeries, nominalCagrPct]);

  const fxInfo = useMemo(() => {
    if (!value.currencyUsd || !fxAvailable || !series?.length || !usdInrSeries?.length) {
      return null;
    }
    return computeCurrencyAdjustedReturn(series, usdInrSeries, 'USD');
  }, [value.currencyUsd, fxAvailable, series, usdInrSeries]);

  const taxExample = useMemo(() => {
    if (!value.postTax || nominalCagrPct == null) return null;
    // Illustrative 3Y ₹1,00,000 gain example
    const futureVal = 100_000 * Math.pow(1 + nominalCagrPct / 100, 3);
    const grossGain = futureVal - 100_000;
    return computePostTaxEstimate(grossGain, 365 * 3, assetType);
  }, [value.postTax, nominalCagrPct, assetType]);

  return (
    <section
      aria-label="Return lens adjustments"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3 space-y-2.5"
    >
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="text-[11px] text-slate-400 mr-1 shrink-0">View Lens</span>
        <button
          type="button"
          disabled={!cpiAvailable}
          title={cpiAvailable ? 'Adjust returns by Economia India CPI' : 'India CPI series unavailable'}
          onClick={() => onChange({ ...value, realInflation: !value.realInflation })}
          className={cn(
            'rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-all active:scale-[0.98]',
            !cpiAvailable
              ? 'border-nm-border-subtle bg-nm-bg-secondary text-slate-500 cursor-not-allowed opacity-55'
              : value.realInflation
                ? 'border-nm-green/50 bg-nm-green/10 text-nm-green cursor-pointer'
                : 'border-nm-border bg-nm-bg-secondary text-slate-300 hover:text-nm-text-primary cursor-pointer'
          )}
        >
          After Inflation (Real)
        </button>

        <button
          type="button"
          onClick={() => onChange({ ...value, postTax: !value.postTax })}
          className={cn(
            'rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all active:scale-[0.98]',
            value.postTax
              ? 'border-nm-amber/50 bg-nm-amber/10 text-nm-amber'
              : 'border-nm-border bg-nm-bg-secondary text-slate-300 hover:text-nm-text-primary'
          )}
        >
          Post-Tax (India)
        </button>

        {fxAvailable && (
          <button
            type="button"
            onClick={() => onChange({ ...value, currencyUsd: !value.currencyUsd })}
            className={cn(
              'rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all active:scale-[0.98]',
              value.currencyUsd
                ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue'
                : 'border-nm-border bg-nm-bg-secondary text-slate-300 hover:text-nm-text-primary'
            )}
          >
            INR ↔ USD
          </button>
        )}
      </div>

      {(realInfo || taxExample || fxInfo) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-nm-border-subtle pt-2 text-[11px] font-mono tabular-nums">
          {realInfo && (
            <span className="text-nm-green">
              Real CAGR: {realInfo.realReturnPct >= 0 ? '+' : ''}
              {realInfo.realReturnPct.toFixed(2)}%{' '}
              <span className="font-sans text-slate-400">
                (vs {realInfo.avgInflationPct.toFixed(1)}% {realInfo.yearsCovered}Y avg India CPI)
              </span>
            </span>
          )}
          {taxExample && (
            <span className="text-nm-amber">
              3Y Net Gain (₹1L): {formatInrCompact(taxExample.netGain)}{' '}
              <span className="font-sans text-slate-400">
                ({taxExample.rateLabel} · {taxExample.disclaimer})
              </span>
            </span>
          )}
          {fxInfo && fxInfo.cagrPct !== null && (
            <span className="text-nm-blue">
              USD CAGR: {fxInfo.cagrPct >= 0 ? '+' : ''}
              {fxInfo.cagrPct.toFixed(2)}%{' '}
              <span className="font-sans text-slate-400">
                (USD/INR {fxInfo.fxChangePct >= 0 ? '+' : ''}
                {fxInfo.fxChangePct.toFixed(1)}%)
              </span>
            </span>
          )}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 2. VERDICT CARD (3 deterministic bullets + hero pills, ZERO LLM)
// ============================================================================
export function VerdictCard({
  series,
  benchmarkSeries,
  volatilityPct,
  benchmarkVolatilityPct,
}: {
  series: TimeSeriesPoint[];
  benchmarkSeries?: TimeSeriesPoint[];
  volatilityPct?: number | null;
  benchmarkVolatilityPct?: number | null;
}) {
  const { verdict, rolling3Y } = useMemo(() => {
    const rolling = computeRollingConsistency(series, benchmarkSeries);
    const r3 = rolling.find((r) => r.years === 3) ?? rolling[0];
    const dd = computeDrawdownAndPatience(series);
    const v = generatePlainEnglishVerdict({
      beatBenchmark3YPct: r3?.beatBenchmarkPct ?? null,
      positive3YPct: r3?.positivePct ?? null,
      volatilityPct: volatilityPct ?? null,
      benchmarkVolatilityPct: benchmarkVolatilityPct ?? null,
      longestUnderwaterMonths: dd.longestUnderwaterMonths,
      maxDrawdownPct: dd.maxDrawdownPct,
    });
    return { verdict: v, rolling3Y: r3 };
  }, [series, benchmarkSeries, volatilityPct, benchmarkVolatilityPct]);

  if (series.length < 10) return null;

  return (
    <section
      aria-label="Quantitative verdict summary"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-nm-green shrink-0" />
          <h2 className="text-sm font-semibold text-nm-text-primary">At-a-Glance Verdict</h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums text-[10.5px]">
          {verdict.beatBenchmarkPill && (
            <span className="rounded border border-nm-blue/35 bg-nm-blue/10 px-2 py-0.5 text-nm-blue whitespace-nowrap">
              Beat Index {verdict.beatBenchmarkPill}
            </span>
          )}
          {verdict.positivePctPill && (
            <span className="rounded border border-nm-green/35 bg-nm-green/10 px-2 py-0.5 text-nm-green whitespace-nowrap">
              {rolling3Y?.label ?? '3Y'} Positive {verdict.positivePctPill}
            </span>
          )}
        </div>
      </div>

      <ul className="space-y-1.5 text-xs text-slate-300">
        {verdict.bullets.map((line) => (
          <li key={line} className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-nm-green shrink-0" aria-hidden="true" />
            <span className="leading-relaxed">{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ============================================================================
// 3. DRAWDOWN & PATIENCE CARD
// ============================================================================
export function DrawdownPatienceCard({ series }: { series: TimeSeriesPoint[] }) {
  const { chartPalette } = useResolvedTheme();
  const reducedMotion = useNmReducedMotion();

  const dd = useMemo(() => computeDrawdownAndPatience(series), [series]);
  const sampled = useMemo(() => {
    const src = dd.underwaterSeries;
    if (src.length <= 120) return src;
    const step = Math.max(1, Math.floor(src.length / 120));
    return src.filter((_, i) => i % step === 0 || i === src.length - 1);
  }, [dd.underwaterSeries]);

  if (series.length < 10 || dd.maxDrawdownPct === null) return null;

  const recoveryLabel = formatRecoveryDuration(dd.recoveryDays);
  const stillUnder = dd.recoveryDays === null && dd.maxDrawdownPct < 0;

  const W = 420;
  const H = 84;
  const padT = 8;
  const padB = 8;
  const minVal = Math.min(-1, ...sampled.map((d) => d.drawdownPct));
  const xAt = (i: number) => (sampled.length <= 1 ? 0 : (i / (sampled.length - 1)) * W);
  const yAt = (v: number) => padT + ((0 - v) / (0 - minVal)) * (H - padT - padB);
  const lineD = sampled
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(pt.drawdownPct).toFixed(1)}`)
    .join(' ');
  const areaD = `${lineD} L${W},${padT} L0,${padT} Z`;

  return (
    <section
      aria-label="Drawdown and recovery patience card"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-nm-red shrink-0" />
            <span>Worst Fall &amp; Recovery</span>
          </h2>
          <p className="text-[11px] text-slate-400">
            Full available history ({series[0].date} → {series[series.length - 1].date})
          </p>
        </div>
        <span
          className={cn(
            'rounded border px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums whitespace-nowrap',
            stillUnder
              ? 'border-nm-red/35 bg-nm-red/10 text-nm-red'
              : 'border-nm-green/35 bg-nm-green/10 text-nm-green'
          )}
        >
          {recoveryLabel}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
        <div className="sm:col-span-5 grid grid-cols-2 gap-2 font-mono tabular-nums">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
            <div className="font-sans text-[10.5px] text-slate-400">Max Drawdown</div>
            <div className="text-base font-semibold text-nm-red">{dd.maxDrawdownPct.toFixed(2)}%</div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
            <div className="font-sans text-[10.5px] text-slate-400">Longest Underwater</div>
            <div className="text-base font-semibold text-nm-amber">
              {dd.longestUnderwaterMonths > 0 ? `${Math.round(dd.longestUnderwaterMonths)} mo` : '0 mo'}
            </div>
          </div>
          <div className="col-span-2 rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
            <div className="font-sans text-[10.5px] text-slate-400">Peak → Trough</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] font-medium text-nm-text-primary">
              <span>{dd.peakDate ?? '—'}</span>
              <ArrowRight className="h-3 w-3 text-slate-400 shrink-0" />
              <span className="text-nm-red">{dd.troughDate ?? '—'}</span>
            </div>
          </div>
        </div>

        <div className="sm:col-span-7 rounded border border-nm-border-subtle bg-nm-bg-secondary/60 px-2.5 py-2">
          <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-400 tabular-nums">
            <span>0% peak line</span>
            <span className="text-nm-red">Trough {minVal.toFixed(1)}%</span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[80px]"
            preserveAspectRatio="none"
            role="img"
            aria-label={`Underwater drawdown sparkline reaching ${dd.maxDrawdownPct.toFixed(2)}%`}
          >
            <line x1="0" y1={padT} x2={W} y2={padT} stroke={chartPalette.grid} strokeWidth="1" strokeDasharray="3 3" />
            <path d={areaD} fill={chartPalette.red} fillOpacity="0.16" />
            <motion.path
              d={lineD}
              fill="none"
              stroke={chartPalette.red}
              strokeWidth="1.6"
              initial={reducedMotion ? false : { pathLength: 0, opacity: 0.45 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.6, ease: EASE }}
            />
          </svg>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// 4. SIP / SWP / GOAL PLANNER PANEL
// ============================================================================
export function SipSwpPanel({
  series,
  showSwp = true,
  idPrefix = 'nm-plan',
}: {
  series: TimeSeriesPoint[];
  showSwp?: boolean;
  idPrefix?: string;
}) {
  const reducedMotion = useNmReducedMotion();
  const [mode, setMode] = useState<'sip' | 'swp' | 'goal'>('sip');
  const [sipMonthly, setSipMonthly] = useState(10000);
  const [sipYears, setSipYears] = useState<1 | 3 | 5 | 10>(5);

  const [swpCorpus, setSwpCorpus] = useState(2500000);
  const [swpMonthly, setSwpMonthly] = useState(20000);
  const [swpYears, setSwpYears] = useState<3 | 5 | 10>(5);

  const [goalTarget, setGoalTarget] = useState(5000000);
  const [goalYears, setGoalYears] = useState(10);

  const availableSipHorizons = useMemo(
    () => ([1, 3, 5, 10] as const).filter((y) => computeSipBacktest(series, sipMonthly, y) !== null),
    [series, sipMonthly]
  );
  const effectiveSipYears = availableSipHorizons.includes(sipYears)
    ? sipYears
    : availableSipHorizons[availableSipHorizons.length - 1] ?? 1;
  const sipRes = useMemo(
    () => computeSipBacktest(series, sipMonthly, effectiveSipYears),
    [series, sipMonthly, effectiveSipYears]
  );

  const availableSwpHorizons = useMemo(
    () => ([3, 5, 10] as const).filter((y) => computeSwpBacktest(series, swpCorpus, swpMonthly, y) !== null),
    [series, swpCorpus, swpMonthly]
  );
  const effectiveSwpYears = availableSwpHorizons.includes(swpYears)
    ? swpYears
    : availableSwpHorizons[availableSwpHorizons.length - 1] ?? 3;
  const swpRes = useMemo(
    () => computeSwpBacktest(series, swpCorpus, swpMonthly, effectiveSwpYears),
    [series, swpCorpus, swpMonthly, effectiveSwpYears]
  );

  const goalRes = useMemo(() => {
    const rolling = computeRollingConsistency(series);
    const r3 = rolling.find((r) => r.years === 3) ?? rolling[0];
    const conservative = r3?.min !== null && r3?.min !== undefined ? Math.max(4, Math.min(r3.min, r3.mean ?? 8)) : 8;
    const median = r3?.mean !== null && r3?.mean !== undefined ? Math.max(6, r3.mean) : 11;
    const strong = r3?.max !== null && r3?.max !== undefined ? Math.max(median + 2, Math.min(24, r3.max)) : 15;
    return computeGoalSip(goalTarget, goalYears, conservative, median, strong);
  }, [series, goalTarget, goalYears]);

  if (series.length < 15) return null;

  const tabs: Array<{ id: 'sip' | 'swp' | 'goal'; label: string }> = [
    { id: 'sip', label: 'SIP Time-Machine' },
    ...(showSwp ? [{ id: 'swp' as const, label: 'SWP Income' }] : []),
    { id: 'goal', label: 'Goal Planner' },
  ];

  const barBase = sipRes ? Math.max(sipRes.totalInvested, sipRes.currentValue, 1) : 1;
  const investedPct = sipRes
    ? sipRes.absoluteGain >= 0
      ? (sipRes.totalInvested / barBase) * 100
      : (sipRes.currentValue / barBase) * 100
    : 50;
  const gainPct = sipRes ? (Math.abs(sipRes.absoluteGain) / barBase) * 100 : 0;

  return (
    <section
      aria-label="SIP, SWP and Goal Planner"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-4"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold text-nm-text-primary">Wealth Simulator</h2>
        <div className="inline-flex items-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-0.5 overflow-x-auto no-scrollbar max-w-full">
          {tabs.map((t) => {
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setMode(t.id)}
                className={cn(
                  'relative rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                  active ? 'text-nm-green' : 'text-slate-400 hover:text-nm-text-primary'
                )}
              >
                {active && (
                  <motion.span
                    layoutId={`${idPrefix}-mode-pill`}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: EASE }}
                    className="absolute inset-0 rounded bg-nm-bg-elevated border border-nm-green/35"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'sip' && (
        availableSipHorizons.length === 0 ? (
          <p className="text-xs text-slate-400">Requires at least 1 year of historical price/NAV data for SIP backtesting.</p>
        ) : (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">Horizon</span>
              <div className="inline-flex gap-1">
                {availableSipHorizons.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setSipYears(y)}
                    className={cn(
                      'rounded border px-2 py-0.5 font-mono text-[11px] cursor-pointer',
                      effectiveSipYears === y
                        ? 'border-nm-green/45 bg-nm-green/10 text-nm-green'
                        : 'border-nm-border bg-nm-bg-secondary text-slate-400'
                    )}
                  >
                    {y}Y
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 rounded border border-nm-border-subtle bg-nm-bg-secondary/70 p-3">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor={`${idPrefix}-sip-amt`} className="text-slate-300">Monthly SIP</label>
                <span className="font-mono font-semibold tabular-nums text-nm-text-primary">
                  ₹{sipMonthly.toLocaleString('en-IN')}/mo
                </span>
              </div>
              <input
                id={`${idPrefix}-sip-amt`}
                type="range"
                min={1000}
                max={100000}
                step={1000}
                value={sipMonthly}
                onChange={(e) => setSipMonthly(Number(e.target.value))}
                className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#00D084]"
              />
            </div>

            {sipRes && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
                  <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                    <div className="font-sans text-[10.5px] text-slate-400">Invested</div>
                    <div className="text-sm font-semibold text-nm-text-primary">{formatInrCompact(sipRes.totalInvested)}</div>
                    <div className="text-[10px] text-slate-400">{sipRes.monthsCount} mos</div>
                  </div>
                  <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                    <div className="font-sans text-[10.5px] text-slate-400">Current Value</div>
                    <div className="text-sm font-semibold text-nm-text-primary">{formatInrCompact(sipRes.currentValue)}</div>
                  </div>
                  <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                    <div className="font-sans text-[10.5px] text-slate-400">{sipRes.absoluteGain >= 0 ? 'Gain' : 'Loss'}</div>
                    <div className={cn('text-sm font-semibold', sipRes.absoluteGain >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                      {sipRes.absoluteGain >= 0 ? '+' : ''}
                      {formatInrCompact(sipRes.absoluteGain)}
                    </div>
                  </div>
                  <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                    <div className="font-sans text-[10.5px] text-slate-400">Approx. XIRR</div>
                    <div className={cn('text-sm font-semibold', (sipRes.approxXirr ?? 0) >= 0 ? 'text-nm-green' : 'text-nm-red')}>
                      {sipRes.approxXirr !== null ? `${sipRes.approxXirr >= 0 ? '+' : ''}${sipRes.approxXirr.toFixed(2)}%` : 'N/A'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-nm-bg-elevated flex">
                    <motion.div
                      initial={reducedMotion ? false : { width: 0 }}
                      animate={{ width: `${Math.max(4, investedPct)}%` }}
                      transition={{ duration: 0.45, ease: EASE }}
                      className="h-full bg-nm-blue/85"
                    />
                    <motion.div
                      initial={reducedMotion ? false : { width: 0 }}
                      animate={{ width: `${Math.max(0, gainPct)}%` }}
                      transition={{ duration: 0.45, ease: EASE }}
                      className={cn('h-full', sipRes.absoluteGain >= 0 ? 'bg-nm-green' : 'bg-nm-red')}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 font-mono tabular-nums">
                    <span>Invested vs {sipRes.absoluteGain >= 0 ? 'Wealth Gained' : 'Loss'}</span>
                    <span>{sipRes.startDate} → {sipRes.endDate}</span>
                  </div>
                </div>
              </>
            )}
          </div>
        )
      )}

      {mode === 'swp' && (
        availableSwpHorizons.length === 0 ? (
          <p className="text-xs text-slate-400">Requires at least 3 years of historical NAV data for SWP income simulation.</p>
        ) : (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1 rounded border border-nm-border-subtle bg-nm-bg-secondary/70 p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Starting Corpus</span>
                  <span className="font-mono font-semibold tabular-nums">{formatInrCompact(swpCorpus)}</span>
                </div>
                <input
                  type="range"
                  min={500000}
                  max={10000000}
                  step={250000}
                  value={swpCorpus}
                  onChange={(e) => setSwpCorpus(Number(e.target.value))}
                  className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#3B82F6]"
                />
              </div>
              <div className="space-y-1 rounded border border-nm-border-subtle bg-nm-bg-secondary/70 p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Monthly Withdrawal</span>
                  <span className="font-mono font-semibold tabular-nums">₹{swpMonthly.toLocaleString('en-IN')}/mo</span>
                </div>
                <input
                  type="range"
                  min={5000}
                  max={150000}
                  step={2500}
                  value={swpMonthly}
                  onChange={(e) => setSwpMonthly(Number(e.target.value))}
                  className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#F59E0B]"
                />
              </div>
            </div>

            {swpRes && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono tabular-nums">
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                  <div className="font-sans text-[10.5px] text-slate-400">Total Withdrawn</div>
                  <div className="text-sm font-semibold text-nm-blue">{formatInrCompact(swpRes.totalWithdrawn)}</div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                  <div className="font-sans text-[10.5px] text-slate-400">Final Corpus</div>
                  <div className="text-sm font-semibold text-nm-text-primary">{formatInrCompact(swpRes.finalValue)}</div>
                </div>
                <div className="col-span-2 sm:col-span-1 rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                  <div className="font-sans text-[10.5px] text-slate-400">Survival ({effectiveSwpYears}Y)</div>
                  <div className={cn('text-sm font-semibold', swpRes.survivedFullPeriod ? 'text-nm-green' : 'text-nm-red')}>
                    {swpRes.survivedFullPeriod ? 'Survived' : `Depleted mo ${swpRes.exhaustedMonth}`}
                  </div>
                </div>
              </div>
            )}
          </div>
        )
      )}

      {mode === 'goal' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1 rounded border border-nm-border-subtle bg-nm-bg-secondary/70 p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Target Goal</span>
                <span className="font-mono font-semibold tabular-nums">{formatInrCompact(goalTarget)}</span>
              </div>
              <input
                type="range"
                min={500000}
                max={50000000}
                step={500000}
                value={goalTarget}
                onChange={(e) => setGoalTarget(Number(e.target.value))}
                className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#00D084]"
              />
            </div>
            <div className="space-y-1 rounded border border-nm-border-subtle bg-nm-bg-secondary/70 p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Years to Goal</span>
                <span className="font-mono font-semibold tabular-nums">{goalYears} yrs</span>
              </div>
              <input
                type="range"
                min={3}
                max={25}
                step={1}
                value={goalYears}
                onChange={(e) => setGoalYears(Number(e.target.value))}
                className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#3B82F6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="font-sans text-[10px] text-slate-400">Conservative ({goalRes.conservativeRate}%)</div>
              <div className="mt-0.5 text-xs sm:text-sm font-semibold text-nm-amber">
                ₹{goalRes.conservativeMonthly.toLocaleString('en-IN')}/mo
              </div>
            </div>
            <div className="rounded border border-nm-green/35 bg-nm-green/5 p-2.5">
              <div className="font-sans text-[10px] text-slate-400">Median ({goalRes.medianRate}%)</div>
              <div className="mt-0.5 text-xs sm:text-sm font-semibold text-nm-green">
                ₹{goalRes.medianMonthly.toLocaleString('en-IN')}/mo
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="font-sans text-[10px] text-slate-400">Strong ({goalRes.strongRate}%)</div>
              <div className="mt-0.5 text-xs sm:text-sm font-semibold text-nm-blue">
                ₹{goalRes.strongMonthly.toLocaleString('en-IN')}/mo
              </div>
            </div>
          </div>
          <p className="text-[10.5px] text-slate-400">
            Monthly SIP bands derived from this security&apos;s rolling return history (illustrative projection, not guaranteed).
          </p>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 5. BEHAVIORAL INSIGHTS CARD (Worst vs Best Entry & Missed Best 10 Days)
// ============================================================================
export function BehavioralInsightsCard({ series }: { series: TimeSeriesPoint[] }) {
  const [view, setView] = useState<'timing' | 'missed'>('timing');

  const timing = useMemo(() => computeTimingRealityCheck(series, 3), [series]);
  const missed = useMemo(() => computeMissedBestDays(series, 10, 10), [series]);

  if (!timing && !missed) return null;

  return (
    <section
      aria-label="Behavioral investor insights"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-nm-blue shrink-0" />
          <h2 className="text-sm font-semibold text-nm-text-primary">Timing &amp; Patience Reality Check</h2>
        </div>

        <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
          {timing && (
            <button
              type="button"
              onClick={() => setView('timing')}
              className={cn(
                'rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap',
                view === 'timing' ? 'bg-nm-bg-elevated text-nm-blue' : 'text-slate-400 hover:text-nm-text-primary'
              )}
            >
              Worst vs Best
            </button>
          )}
          {missed && (
            <button
              type="button"
              onClick={() => setView('missed')}
              className={cn(
                'rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap',
                view === 'missed' ? 'bg-nm-bg-elevated text-nm-amber' : 'text-slate-400 hover:text-nm-text-primary'
              )}
            >
              Missed Best 10d
            </button>
          )}
        </div>
      </div>

      {view === 'timing' && timing ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center">
            <div className="rounded border border-nm-red/25 bg-nm-red/5 p-2.5">
              <div className="font-sans text-[10px] text-slate-400">Worst Peak ({timing.years}Y)</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-red">
                {formatInrCompact(timing.worstEntryValue1L)}
              </div>
              <div className="text-[10px] text-slate-400">{timing.worstEntryCagrPct.toFixed(1)}% CAGR</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="font-sans text-[10px] text-slate-400">Median Entry</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
                {formatInrCompact(timing.medianEntryValue1L)}
              </div>
              <div className="text-[10px] text-slate-400">{timing.medianEntryCagrPct.toFixed(1)}% CAGR</div>
            </div>
            <div className="rounded border border-nm-green/25 bg-nm-green/5 p-2.5">
              <div className="font-sans text-[10px] text-slate-400">Best Dip ({timing.years}Y)</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-green">
                {formatInrCompact(timing.bestEntryValue1L)}
              </div>
              <div className="text-[10px] text-slate-400">{timing.bestEntryCagrPct.toFixed(1)}% CAGR</div>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            ₹1,00,000 invested across {timing.windowsEvaluated} rolling {timing.years}Y windows · Monthly SIP beat lump sum in{' '}
            <span className="font-mono text-nm-blue">{timing.sipBeatLumpSumPct}%</span> of windows.
          </p>
        </div>
      ) : missed ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5 font-mono tabular-nums">
            <div className="rounded border border-nm-green/25 bg-nm-green/5 p-3">
              <div className="font-sans text-[10.5px] text-slate-400 inline-flex items-center gap-1">
                <TrendingUp className="h-3.5 w-3.5 text-nm-green" />
                <span>Stay Invested ({missed.yearsSpan}Y)</span>
              </div>
              <div className="mt-1 text-base font-semibold text-nm-green">
                {formatInrCompact(missed.stayInvestedValue1L)}
              </div>
              <div className="text-[10.5px] text-slate-400">{missed.stayInvestedCagrPct.toFixed(2)}% CAGR</div>
            </div>
            <div className="rounded border border-nm-red/25 bg-nm-red/5 p-3">
              <div className="font-sans text-[10.5px] text-slate-400 inline-flex items-center gap-1">
                <TrendingDown className="h-3.5 w-3.5 text-nm-red" />
                <span>Missed Best {missed.topN} Days</span>
              </div>
              <div className="mt-1 text-base font-semibold text-nm-red">
                {formatInrCompact(missed.missedBestValue1L)}
              </div>
              <div className="text-[10.5px] text-slate-400">{missed.missedBestCagrPct.toFixed(2)}% CAGR</div>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Missing just the {missed.topN} strongest sessions on ₹1,00,000 cost{' '}
            <span className="font-mono text-nm-red">{formatInrCompact(missed.penaltyInr)}</span> ({missed.startDate} → {missed.endDate}).
          </p>
        </div>
      ) : null}
    </section>
  );
}

// ============================================================================
// 6. MACRO REGIME CARD (2020 Crash, Rate Hikes, Economia High Inflation)
// ============================================================================
export function MacroRegimeCard({
  series,
  cpiSeries = [],
}: {
  series: TimeSeriesPoint[];
  cpiSeries?: CpiObservation[];
}) {
  const slices = useMemo(() => {
    const regimes = [...DEFAULT_MACRO_REGIMES, ...buildHighInflationRegimes(cpiSeries)];
    return computeMacroRegimePerformance(series, regimes).filter((s) => s.returnPct !== null);
  }, [series, cpiSeries]);

  if (slices.length === 0) return null;

  return (
    <section
      aria-label="Macro regime stress performance"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">Stress &amp; Macro Regime Returns</h2>
        <span className="font-mono text-[10px] text-slate-400">ACTUAL WINDOWS</span>
      </div>
      <div className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {slices.map((s) => {
          const pos = (s.returnPct ?? 0) >= 0;
          return (
            <div
              key={s.id}
              className="shrink-0 min-w-[148px] rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1"
            >
              <div className="text-[11px] font-medium text-nm-text-primary whitespace-nowrap">{s.label}</div>
              <div className={cn('font-mono text-sm font-semibold tabular-nums', pos ? 'text-nm-green' : 'text-nm-red')}>
                {pos ? '+' : ''}
                {s.returnPct?.toFixed(2)}%
              </div>
              {s.note && <div className="text-[10px] text-slate-400 truncate max-w-[160px]">{s.note}</div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ============================================================================
// 7. COMPARE EXTRAS CARD (Correlation Diversifier Score + 50/50 Rebalance Bonus)
// ============================================================================
export function CompareExtrasCard({
  labelA,
  seriesA,
  labelB,
  seriesB,
}: {
  labelA: string;
  seriesA: TimeSeriesPoint[];
  labelB: string;
  seriesB: TimeSeriesPoint[];
}) {
  const corr = useMemo(() => computeCorrelation(seriesA, seriesB), [seriesA, seriesB]);
  const rebal = useMemo(() => computeRebalanceBonus(seriesA, seriesB, 0.5), [seriesA, seriesB]);

  if (!corr && !rebal) return null;

  const gaugePct = corr ? Math.round(((corr.correlation + 1) / 2) * 100) : 50;

  return (
    <section
      aria-label="Correlation and rebalance analytics"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-nm-green shrink-0" />
          <h2 className="text-sm font-semibold text-nm-text-primary">
            Diversification &amp; Rebalance Analysis
          </h2>
        </div>
        <span className="text-[11px] text-slate-400">
          {labelA} × {labelB}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {corr && (
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-300">Correlation Score</span>
              <span
                className={cn(
                  'rounded border px-2 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap',
                  corr.label === 'Strong Diversifier'
                    ? 'border-nm-green/35 bg-nm-green/10 text-nm-green'
                    : corr.label === 'Moderate'
                      ? 'border-nm-blue/35 bg-nm-blue/10 text-nm-blue'
                      : 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber'
                )}
              >
                {corr.label}
              </span>
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums text-nm-text-primary">
              {corr.correlation > 0 ? '+' : ''}
              {corr.correlation.toFixed(2)}
              <span className="ml-2 font-sans text-[11px] font-normal text-slate-400">
                ({corr.observations} overlapping sessions)
              </span>
            </div>
            <div className="relative h-2 w-full rounded-full bg-nm-bg-elevated overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-nm-green via-nm-blue to-nm-amber transition-all"
                style={{ width: `${gaugePct}%` }}
              />
            </div>
            <div className="flex justify-between font-mono text-[10px] text-slate-400">
              <span>-1.0 Diversified</span>
              <span>0.0 Neutral</span>
              <span>+1.0 Overlap</span>
            </div>
          </div>
        )}

        {rebal && (
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-300">50/50 Annual Rebalance vs Buy &amp; Hold</span>
              <span className="font-mono text-[10px] text-slate-400">{rebal.yearsSpan}Y</span>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-xs">
              <div className="rounded border border-nm-border-subtle bg-nm-bg-card p-2">
                <div className="font-sans text-[10px] text-slate-400">Buy &amp; Hold</div>
                <div className="text-sm font-semibold text-nm-text-primary">
                  {rebal.buyAndHold.cagrPct.toFixed(2)}%
                </div>
                <div className="text-[10px] text-slate-400">
                  Vol {rebal.buyAndHold.volatilityPct.toFixed(1)}% · DD {rebal.buyAndHold.maxDrawdownPct.toFixed(1)}%
                </div>
              </div>
              <div className="rounded border border-nm-green/30 bg-nm-green/5 p-2">
                <div className="font-sans text-[10px] text-slate-400">Annual Rebalance</div>
                <div className="text-sm font-semibold text-nm-green">
                  {rebal.annualRebalance.cagrPct.toFixed(2)}%
                </div>
                <div className="text-[10px] text-slate-400">
                  Vol {rebal.annualRebalance.volatilityPct.toFixed(1)}% · DD {rebal.annualRebalance.maxDrawdownPct.toFixed(1)}%
                </div>
              </div>
            </div>
            <div className="text-[10.5px] text-slate-400 font-mono tabular-nums">
              CAGR Δ: <span className={rebal.cagrBonusPct >= 0 ? 'text-nm-green' : 'text-nm-amber'}>
                {rebal.cagrBonusPct >= 0 ? '+' : ''}
                {rebal.cagrBonusPct.toFixed(2)}%
              </span>{' '}
              · DD Cushion: <span className="text-nm-blue">{rebal.drawdownReductionPct >= 0 ? '-' : '+'}{Math.abs(rebal.drawdownReductionPct).toFixed(2)}pp</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
