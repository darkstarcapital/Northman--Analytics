import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react';
import type { DirectRegularCounterpart, NavPoint } from '../../types/multiAsset';
import { computeMaxDrawdownAndRecovery } from '../../utils/multiAssetCalculations';
import {
  computeSipBacktest,
  formatInrCompact,
  formatRecoveryDuration,
} from '../../utils/mutualFundHelpers';
import { useNmReducedMotion } from '../../motion';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { cn } from '../../utils/cn';

const INSTITUTIONAL_EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Counts up a numeric KPI value over 500ms with cubic-bezier(0.22, 1, 0.36, 1) feel.
 * Honors prefers-reduced-motion automatically.
 */
export function AnimatedMetricValue({
  value,
  format,
  className,
}: {
  value: number | null | undefined;
  format: (v: number) => string;
  className?: string;
}) {
  const reducedMotion = useNmReducedMotion();
  const [display, setDisplay] = useState<number | null>(typeof value === 'number' ? (reducedMotion ? value : 0) : null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      setDisplay(null);
      return;
    }
    if (reducedMotion) {
      setDisplay(value);
      return;
    }

    const startTime = performance.now();
    const durationMs = 500;
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      setDisplay(value * easeOutCubic(progress));
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setDisplay(value);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [value, reducedMotion]);

  if (display === null || typeof value !== 'number' || !Number.isFinite(value)) {
    return <span className={cn('tabular-nums text-nm-text-muted', className)}>—</span>;
  }

  return <span className={cn('tabular-nums', className)}>{format(display)}</span>;
}

/**
 * Flagship Feature 1: Backtested SIP Time-Machine (real AMFI NAV unit purchases)
 */
export function SipTimeMachineCard({ navSeries }: { navSeries: NavPoint[] }) {
  const reducedMotion = useNmReducedMotion();
  const [monthlyAmount, setMonthlyAmount] = useState(10000);
  const [horizonYears, setHorizonYears] = useState<1 | 3 | 5 | 10>(5);

  const availableHorizons = useMemo(() => {
    return ([1, 3, 5, 10] as const).map((yrs) => ({
      years: yrs,
      available: computeSipBacktest(navSeries, monthlyAmount, yrs) !== null,
    }));
  }, [navSeries, monthlyAmount]);

  // Auto-select longest available horizon if current default (5Y) isn't covered
  useEffect(() => {
    const active = availableHorizons.find((h) => h.years === horizonYears);
    if (active && !active.available) {
      const fallback = [...availableHorizons].reverse().find((h) => h.available);
      if (fallback) setHorizonYears(fallback.years);
    }
  }, [availableHorizons, horizonYears]);

  const result = useMemo(
    () => computeSipBacktest(navSeries, monthlyAmount, horizonYears),
    [navSeries, monthlyAmount, horizonYears]
  );

  const anyAvailable = availableHorizons.some((h) => h.available);
  if (!anyAvailable) {
    return (
      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 text-xs text-nm-text-muted">
        <span className="font-semibold text-nm-text-secondary">SIP Time-Machine:</span> Requires at least 1 year of AMFI NAV history to backtest monthly SIP unit purchases.
      </div>
    );
  }

  const totalBarBase = result ? Math.max(result.totalInvested, result.currentValue, 1) : 1;
  const investedPct = result
    ? result.absoluteGain >= 0
      ? (result.totalInvested / totalBarBase) * 100
      : (result.currentValue / totalBarBase) * 100
    : 50;
  const gainOrLossPct = result ? (Math.abs(result.absoluteGain) / totalBarBase) * 100 : 0;

  return (
    <section
      aria-label="Backtested SIP Time-Machine"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-4"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
            <span>SIP Time-Machine</span>
            <span className="rounded border border-nm-green/30 bg-nm-green/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-nm-green">
              BACKTEST
            </span>
          </h2>
          <p className="text-[11px] text-nm-text-muted">
            Actual monthly unit purchases simulated on historical AMFI NAV dates
          </p>
        </div>

        {/* Horizon Pills with sliding indicator */}
        <div className="inline-flex items-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-0.5 self-start sm:self-auto">
          {availableHorizons.map(({ years, available }) => {
            const active = horizonYears === years;
            return (
              <button
                key={years}
                type="button"
                disabled={!available}
                onClick={() => setHorizonYears(years)}
                className={cn(
                  'relative rounded px-2.5 py-1 font-mono text-[11px] font-medium whitespace-nowrap transition-colors',
                  available ? 'cursor-pointer' : 'cursor-not-allowed opacity-35',
                  active ? 'text-nm-green' : 'text-nm-text-muted hover:text-nm-text-primary'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="mf-sip-horizon-pill"
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.25, ease: INSTITUTIONAL_EASE }}
                    className="absolute inset-0 rounded bg-nm-bg-elevated border border-nm-green/35"
                  />
                )}
                <span className="relative z-10">{years}Y</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Monthly SIP Slider */}
      <div className="space-y-2 rounded-md border border-nm-border-subtle bg-nm-bg-secondary/70 p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <label htmlFor="mf-sip-slider" className="text-nm-text-secondary">
            Monthly SIP Amount
          </label>
          <span className="font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
            ₹{monthlyAmount.toLocaleString('en-IN')} / mo
          </span>
        </div>
        <input
          id="mf-sip-slider"
          type="range"
          min={1000}
          max={100000}
          step={1000}
          value={monthlyAmount}
          onChange={(e) => setMonthlyAmount(Number(e.target.value))}
          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#00D084]"
        />
        <div className="flex items-center justify-between font-mono text-[10px] text-nm-text-muted tabular-nums">
          <span>₹1,000</span>
          <span>₹25,000</span>
          <span>₹50,000</span>
          <span>₹1,00,000</span>
        </div>
      </div>

      {result && (
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 font-mono tabular-nums">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Total Invested</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
                {formatInrCompact(result.totalInvested)}
              </div>
              <div className="text-[10px] text-nm-text-muted">{result.monthsCount} installments</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Current Value</div>
              <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
                {formatInrCompact(result.currentValue)}
              </div>
              <div className="text-[10px] text-nm-text-muted">{result.unitsAccumulated.toFixed(1)} units</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="font-sans text-[10.5px] text-nm-text-muted">
                {result.absoluteGain >= 0 ? 'Absolute Gain' : 'Absolute Loss'}
              </div>
              <div
                className={cn(
                  'mt-0.5 text-sm font-semibold',
                  result.absoluteGain >= 0 ? 'text-nm-green' : 'text-nm-red'
                )}
              >
                {result.absoluteGain >= 0 ? '+' : ''}
                {formatInrCompact(result.absoluteGain)}
              </div>
              <div className="text-[10px] text-nm-text-muted">
                {result.gainPct >= 0 ? '+' : ''}
                {result.gainPct.toFixed(1)}% total
              </div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="font-sans text-[10.5px] text-nm-text-muted">Approx. XIRR</div>
              <div
                className={cn(
                  'mt-0.5 text-sm font-semibold inline-flex items-center gap-1',
                  result.xirrPct !== null && result.xirrPct >= 0 ? 'text-nm-green' : 'text-nm-red'
                )}
              >
                {result.xirrPct !== null ? (
                  <>
                    {result.xirrPct >= 0 ? (
                      <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {result.xirrPct >= 0 ? '+' : ''}
                      {result.xirrPct.toFixed(2)}%
                    </span>
                  </>
                ) : (
                  'N/A'
                )}
              </div>
              <div className="text-[10px] text-nm-text-muted">p.a. annualized</div>
            </div>
          </div>

          {/* Visual Invested vs Wealth Gained bar */}
          <div className="space-y-1.5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-nm-bg-elevated flex">
              <motion.div
                initial={reducedMotion ? false : { width: 0 }}
                animate={{ width: `${Math.max(4, investedPct)}%` }}
                transition={{ duration: 0.45, ease: INSTITUTIONAL_EASE }}
                className="h-full bg-nm-blue/85"
              />
              <motion.div
                initial={reducedMotion ? false : { width: 0 }}
                animate={{ width: `${Math.max(0, gainOrLossPct)}%` }}
                transition={{ duration: 0.45, ease: INSTITUTIONAL_EASE, delay: reducedMotion ? 0 : 0.08 }}
                className={cn('h-full', result.absoluteGain >= 0 ? 'bg-nm-green' : 'bg-nm-red')}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-nm-text-muted">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-nm-blue/85 shrink-0" />
                  <span>{result.absoluteGain >= 0 ? 'Invested Capital' : 'Remaining Value'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full shrink-0',
                      result.absoluteGain >= 0 ? 'bg-nm-green' : 'bg-nm-red'
                    )}
                  />
                  <span>{result.absoluteGain >= 0 ? 'Wealth Gained' : 'Drawdown Loss'}</span>
                </span>
              </div>
              <span className="font-mono tabular-nums">
                {result.startDate} → {result.endDate}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Flagship Feature 2: Direct vs. Regular "Commission Leakage" Meter
 * Skips cleanly if no real matching counterpart exists.
 */
export function CommissionLeakageCard({
  counterpart,
  currentPlan,
}: {
  counterpart?: DirectRegularCounterpart | null;
  currentPlan: string;
}) {
  if (!counterpart) return null;

  const isDirect = currentPlan === 'Direct';
  const targetCode = isDirect ? counterpart.regularSchemeCode : counterpart.directSchemeCode;
  const targetLabel = isDirect ? 'View Regular Plan' : 'Switch Research to Direct Plan';
  const absGap = Math.abs(counterpart.annualGapPct);
  const absRupeeImpact = Math.abs(counterpart.estimated10YSipImpactInr);
  const directLeads = counterpart.annualGapPct >= 0;

  return (
    <section
      aria-label="Direct vs Regular Commission Leakage Meter"
      className="rounded-md border border-nm-amber/25 bg-nm-bg-card p-4 space-y-3"
    >
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
            <span>Direct vs. Regular &ldquo;Commission Leakage&rdquo;</span>
            <span className="rounded border border-nm-amber/30 bg-nm-amber/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-nm-amber">
              {counterpart.horizonYearsUsed}Y ACTUAL
            </span>
          </h2>
          <p className="text-[11px] text-nm-text-muted">
            Matched counterpart on AMFI registry ({counterpart.overlapStartDate} → {counterpart.overlapEndDate})
          </p>
        </div>

        <Link
          to={`/asset-intelligence/mutual-funds/${encodeURIComponent(targetCode)}`}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-nm-blue hover:underline whitespace-nowrap shrink-0"
        >
          <span>{targetLabel}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 font-mono tabular-nums">
        <div className="rounded border border-nm-green/25 bg-nm-green/5 p-2.5">
          <div className="font-sans text-[10.5px] text-nm-text-muted">Direct Plan ({counterpart.horizonYearsUsed}Y)</div>
          <div className="mt-0.5 text-sm font-semibold text-nm-green">
            {counterpart.directCagrPct >= 0 ? '+' : ''}
            {counterpart.directCagrPct.toFixed(2)}%
          </div>
          <div className="text-[10px] text-nm-text-muted">CAGR p.a.</div>
        </div>
        <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
          <div className="font-sans text-[10.5px] text-nm-text-muted">Regular Plan ({counterpart.horizonYearsUsed}Y)</div>
          <div className="mt-0.5 text-sm font-semibold text-nm-text-primary">
            {counterpart.regularCagrPct >= 0 ? '+' : ''}
            {counterpart.regularCagrPct.toFixed(2)}%
          </div>
          <div className="text-[10px] text-nm-text-muted">CAGR p.a.</div>
        </div>
        <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
          <div className="font-sans text-[10.5px] text-nm-text-muted">Annual Return Gap</div>
          <div className={cn('mt-0.5 text-sm font-semibold', directLeads ? 'text-nm-green' : 'text-nm-amber')}>
            {directLeads ? `Direct +${absGap.toFixed(2)}%` : `Reg +${absGap.toFixed(2)}%`}
          </div>
          <div className="text-[10px] text-nm-text-muted">per year spread</div>
        </div>
        <div className="rounded border border-nm-amber/30 bg-nm-amber/5 p-2.5">
          <div className="font-sans text-[10.5px] text-nm-text-muted">Est. 10Y SIP Impact</div>
          <div className="mt-0.5 text-sm font-semibold text-nm-amber">
            {formatInrCompact(absRupeeImpact)}
          </div>
          <div className="text-[10px] text-nm-text-muted">on ₹10k/mo SIP</div>
        </div>
      </div>

      <p className="text-[11px] text-nm-text-secondary leading-relaxed">
        {directLeads
          ? `Direct leads by +${absGap.toFixed(2)}% / yr over the matched ${counterpart.horizonYearsUsed}Y window — saving approx. ${formatInrCompact(absRupeeImpact)} in compounding commission drag on a ₹10,000/month SIP over 10 years.`
          : `Observed ${counterpart.horizonYearsUsed}Y spread shows Regular ahead by ${absGap.toFixed(2)}% / yr in this window (verify launch dates or dividend reinvestment dates).`}
      </p>
    </section>
  );
}

/**
 * Flagship Feature 3: Worst Fall & Recovery Card with inline underwater sparkline
 */
export function WorstFallRecoveryCard({ navSeries }: { navSeries: NavPoint[] }) {
  const { chartPalette } = useResolvedTheme();
  const reducedMotion = useNmReducedMotion();

  const dd = useMemo(() => computeMaxDrawdownAndRecovery(navSeries), [navSeries]);

  const sampled = useMemo(() => {
    const src = dd.drawdownSeries;
    if (src.length <= 120) return src;
    const step = Math.max(1, Math.floor(src.length / 120));
    return src.filter((_, i) => i % step === 0 || i === src.length - 1);
  }, [dd.drawdownSeries]);

  if (navSeries.length < 10 || dd.maxDrawdownPct === null) {
    return null;
  }

  const recoveryLabel = formatRecoveryDuration(dd.recoveryDays);
  const stillUnder = dd.recoveryDays === null && dd.maxDrawdownPct < 0;

  // Sparkline geometry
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
      aria-label="Worst Fall and Recovery Card"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-nm-red shrink-0" />
            <span>Worst Fall &amp; Recovery</span>
          </h2>
          <p className="text-[11px] text-nm-text-muted">
            Maximum peak-to-trough decline across full available NAV history ({navSeries[0].date} → {navSeries[navSeries.length - 1].date})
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
        <div className="sm:col-span-5 grid grid-cols-2 sm:grid-cols-1 gap-2 font-mono tabular-nums">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2">
            <div className="font-sans text-[10.5px] text-nm-text-muted">Max Drawdown</div>
            <div className="text-lg font-semibold text-nm-red">
              {dd.maxDrawdownPct.toFixed(2)}%
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2">
            <div className="font-sans text-[10.5px] text-nm-text-muted">Peak → Trough</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] font-medium text-nm-text-primary">
              <span>{dd.peakDate ?? '—'}</span>
              <ArrowRight className="h-3 w-3 text-nm-text-muted shrink-0" />
              <span className="text-nm-red">{dd.troughDate ?? '—'}</span>
            </div>
          </div>
        </div>

        {/* Sleek Underwater Drawdown Sparkline */}
        <div className="sm:col-span-7 rounded border border-nm-border-subtle bg-nm-bg-secondary/60 px-2.5 py-2">
          <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-nm-text-muted tabular-nums">
            <span>0% peak line</span>
            <span className="text-nm-red">Trough {minVal.toFixed(1)}%</span>
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[78px] overflow-visible"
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
              initial={reducedMotion ? false : { pathLength: 0, opacity: 0.5 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.65, ease: INSTITUTIONAL_EASE }}
            />
          </svg>
        </div>
      </div>
    </section>
  );
}
