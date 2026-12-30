import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  Calendar,
  ChevronDown,
  Globe2,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  PeerComparisonRow,
  ShareholdingProfile,
  StockResearchProfile,
} from '../../types/equity';
import type { QuarterlySignalChip } from '../../data/supplyChain';
import {
  computeImpliedGrowth5Y,
  computeMacroDriverSensitivity,
  type MacroDriverSensitivity,
} from '../../lib/equityIntel';
import type { TimeSeriesPoint } from '../../lib/northmanEngine';
import { useNmReducedMotion } from '../../motion';
import { cn } from '../../utils/cn';

const EASE = [0.22, 1, 0.36, 1] as const;

// ============================================================================
// 1. EVENT & CATALYST STRIP (Slim single-row horizontal strip, auto-hides)
// ============================================================================
export function CatalystStrip({
  corporateActions,
  northmanIndexId,
}: {
  corporateActions: StockResearchProfile['corporateActions'];
  northmanIndexId?: string;
}) {
  const items: Array<{ label: string; value: string; tone: 'green' | 'blue' | 'amber' }> = [];

  if (corporateActions.upcomingExDividendDate) {
    items.push({
      label: 'Ex-Dividend',
      value:
        corporateActions.upcomingDividendRate !== null
          ? `${corporateActions.upcomingExDividendDate} · ₹${corporateActions.upcomingDividendRate.toFixed(2)}`
          : corporateActions.upcomingExDividendDate,
      tone: 'green',
    });
  }

  const recentSplit = corporateActions.events.find((e) => e.type === 'Stock Split' || e.type === 'Bonus');
  if (recentSplit) {
    items.push({
      label: recentSplit.type,
      value: `${recentSplit.exDate} · ${recentSplit.valueText}`,
      tone: 'blue',
    });
  }

  const latestResults = corporateActions.events.find((e) => e.type === 'Results / Filing');
  if (latestResults) {
    items.push({
      label: 'Filing',
      value: `${latestResults.exDate}`,
      tone: 'amber',
    });
  }

  if (northmanIndexId) {
    items.push({
      label: 'Index Rebalance',
      value: `NorthMan ${northmanIndexId.toUpperCase()} · Mar / Sep`,
      tone: 'blue',
    });
  }

  if (items.length === 0) return null;

  return (
    <div
      aria-label="Upcoming events and catalysts"
      className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
    >
      <span className="inline-flex items-center gap-1 text-[10.5px] uppercase tracking-[0.06em] text-slate-400 shrink-0 mr-0.5">
        <Calendar className="h-3 w-3 text-nm-green" />
        <span>Catalysts</span>
      </span>
      {items.map((item) => (
        <span
          key={`${item.label}-${item.value}`}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0',
            item.tone === 'green'
              ? 'border-nm-green/35 bg-nm-green/10 text-nm-green'
              : item.tone === 'amber'
                ? 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber'
                : 'border-nm-blue/35 bg-nm-blue/10 text-nm-blue'
          )}
        >
          <span className="font-sans font-medium">{item.label}:</span>
          <span>{item.value}</span>
        </span>
      ))}
    </div>
  );
}

// ============================================================================
// 2. REVERSE VALUATION ("What Growth Is Priced In?")
// ============================================================================
export function ReverseValuationCard({
  price,
  currentPe,
  currencySymbol = '₹',
}: {
  price: number | null;
  currentPe: number | null;
  currencySymbol?: string;
}) {
  const [exitPe, setExitPe] = useState(20);
  const [showFormula, setShowFormula] = useState(false);

  const result = useMemo(
    () => computeImpliedGrowth5Y(currentPe, exitPe, 12, 5),
    [currentPe, exitPe]
  );

  if (!result || currentPe === null || currentPe <= 0) {
    return (
      <section
        aria-label="Implied growth valuation"
        className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-nm-blue shrink-0" />
            <span>What&apos;s Priced In?</span>
          </h2>
          <span className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 py-0.5 text-[10.5px] text-slate-400">
            Coverage expanding
          </span>
        </div>
        <p className="text-xs text-slate-400">
          Implied growth calculation requires positive trailing P/E data, which is currently unavailable for this security.
        </p>
      </section>
    );
  }

  const badgeClass =
    result.label === 'Low Expectations'
      ? 'border-nm-green/35 bg-nm-green/10 text-nm-green'
      : result.label === 'Moderate Growth'
        ? 'border-nm-blue/35 bg-nm-blue/10 text-nm-blue'
        : result.label === 'High Expectations'
          ? 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber'
          : 'border-nm-red/35 bg-nm-red/10 text-nm-red';

  const priceText = price !== null ? `${currencySymbol}${price.toLocaleString('en-IN', { maximumFractionDigits: 1 })}` : `this price`;

  return (
    <section
      aria-label="Implied growth valuation"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-nm-blue shrink-0" />
          <span>What Growth Is Priced In?</span>
        </h2>
        <span className={cn('rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap', badgeClass)}>
          {result.label}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-nm-text-primary">
        At <span className="font-mono font-semibold tabular-nums">{priceText}</span> ({result.currentPe.toFixed(1)}x P/E), the market expects roughly{' '}
        <span className="font-mono font-semibold tabular-nums text-nm-green">
          {result.impliedAnnualGrowthPct > 0 ? `~${result.impliedAnnualGrowthPct.toFixed(1)}%` : `${result.impliedAnnualGrowthPct.toFixed(1)}%`}
        </span>{' '}
        annual profit growth for 5 years.
      </p>

      <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="nm-exit-pe-slider" className="text-slate-400">
            Assumed P/E in 5 years (Conservative → Optimistic)
          </label>
          <span className="font-mono font-semibold tabular-nums text-nm-text-primary">{exitPe}x</span>
        </div>
        <input
          id="nm-exit-pe-slider"
          type="range"
          min={12}
          max={45}
          step={1}
          value={exitPe}
          onChange={(e) => setExitPe(Number(e.target.value))}
          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#3B82F6]"
        />
        <div className="flex justify-between font-mono text-[10px] text-slate-400">
          <span>12x Conservative</span>
          <span>20x Baseline</span>
          <span>45x Optimistic</span>
        </div>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-nm-text-primary cursor-pointer"
        >
          <span>Details</span>
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showFormula && 'rotate-180')} />
        </button>
        {showFormula && (
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            Solves <span className="font-mono">g = 1.12 × (Current P/E ÷ Exit P/E)^(1/5) − 1</span> assuming a 12% annual investor return hurdle. Illustrative expectation check — not a price target.
          </p>
        )}
      </div>
    </section>
  );
}

// ============================================================================
// 3. "WHO OWNS IT?" SMART FLOW (Clean stacked bar + expandable holders)
// ============================================================================
export function WhoOwnsItCard({ shareholding }: { shareholding: ShareholdingProfile }) {
  const reducedMotion = useNmReducedMotion();
  const [expanded, setExpanded] = useState(false);

  const prom = shareholding.promoterPct;
  const inst = shareholding.institutionsPct;
  const pub = shareholding.publicAndOtherPct;

  const hasData = prom !== null || inst !== null || pub !== null;

  if (!hasData) {
    return (
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
            <Users className="h-4 w-4 text-nm-green shrink-0" />
            <span>Who Owns It?</span>
          </h2>
          <span className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 py-0.5 text-[10.5px] text-slate-400">
            Coverage expanding
          </span>
        </div>
        <p className="text-xs text-slate-400">
          Verified ownership percentages are not yet available for this security.
        </p>
      </section>
    );
  }

  const pVal = Math.max(0, prom ?? 0);
  const iVal = Math.max(0, inst ?? 0);
  const rVal = Math.max(0, pub ?? Math.max(0, 100 - pVal - iVal));
  const total = Math.max(100, pVal + iVal + rVal);

  const segments = [
    { label: 'Promoters / Insiders', pct: pVal, width: (pVal / total) * 100, color: 'bg-nm-green', dot: 'bg-nm-green' },
    { label: 'Institutions (FII / DII)', pct: iVal, width: (iVal / total) * 100, color: 'bg-nm-blue', dot: 'bg-nm-blue' },
    { label: 'Retail & Public', pct: rVal, width: (rVal / total) * 100, color: 'bg-slate-500', dot: 'bg-slate-500' },
  ];

  // Headline takeaway
  const dominant = [...segments].sort((a, b) => b.pct - a.pct)[0];

  return (
    <section
      aria-label="Ownership breakdown"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-nm-green shrink-0" />
          <h2 className="text-sm font-semibold text-nm-text-primary">Who Owns It?</h2>
        </div>
        <span className="font-mono text-[10.5px] text-slate-400">
          {shareholding.quality.reportingPeriod}
        </span>
      </div>

      <p className="text-xs text-slate-300">
        Majority held by <span className="font-semibold text-nm-text-primary">{dominant.label}</span>{' '}
        (<span className="font-mono tabular-nums text-nm-green">{dominant.pct.toFixed(1)}%</span>).{' '}
        <span className="text-slate-400">FII/DII split &amp; QoQ delta appear where filings report them separately.</span>
      </p>

      <div className="h-3 w-full overflow-hidden rounded-full bg-nm-bg-elevated flex">
        {segments.map((seg) => (
          <motion.div
            key={seg.label}
            initial={reducedMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.45, ease: EASE }}
            style={{ width: `${seg.width}%`, transformOrigin: 'left center' }}
            className={cn('h-full', seg.color)}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2 text-xs">
        {segments.map((seg) => (
          <div key={seg.label} className="flex items-center justify-between gap-2 rounded border border-nm-border-subtle bg-nm-bg-secondary px-2.5 py-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={cn('h-2 w-2 rounded-full shrink-0', seg.dot)} />
              <span className="text-[11px] text-slate-300 truncate">{seg.label}</span>
            </div>
            <span className="font-mono font-semibold tabular-nums text-nm-text-primary shrink-0">
              {seg.pct.toFixed(1)}%
            </span>
          </div>
        ))}
      </div>

      {shareholding.topInstitutions.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-nm-text-primary cursor-pointer"
          >
            <span>Top disclosed holders ({shareholding.topInstitutions.length})</span>
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')} />
          </button>
          {expanded && (
            <div className="mt-2 divide-y divide-nm-border-subtle rounded border border-nm-border-subtle bg-nm-bg-secondary text-xs">
              {shareholding.topInstitutions.slice(0, 6).map((h) => (
                <div key={h.organization} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="truncate text-nm-text-primary">{h.organization}</span>
                  <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                    {h.pctChange !== null && h.pctChange !== 0 && (
                      <span className={cn('text-[10.5px]', h.pctChange > 0 ? 'text-nm-green' : 'text-nm-red')}>
                        {h.pctChange > 0 ? '+' : ''}
                        {h.pctChange.toFixed(2)}%
                      </span>
                    )}
                    <span className="text-nm-blue">{h.pctHeld !== null ? `${h.pctHeld.toFixed(2)}%` : '—'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 4. VISUAL PEER BATTLE (Animated bars vs top 3 peers, no dense wall)
// ============================================================================
export function VisualPeerBattleCard({
  currentSymbol,
  peers,
}: {
  currentSymbol: string;
  peers: PeerComparisonRow[];
}) {
  const reducedMotion = useNmReducedMotion();
  const [metric, setMetric] = useState<'ebitdaMarginPct' | 'roePct' | 'revenueGrowthPct' | 'pe'>('roePct');

  const topPeers = useMemo(() => {
    const clean = currentSymbol.toUpperCase();
    const self = peers.find((p) => p.symbol.toUpperCase() === clean);
    const others = peers.filter((p) => p.symbol.toUpperCase() !== clean).slice(0, 3);
    return self ? [self, ...others] : peers.slice(0, 4);
  }, [peers, currentSymbol]);

  const metricOptions: Array<{
    key: 'ebitdaMarginPct' | 'roePct' | 'revenueGrowthPct' | 'pe';
    label: string;
    suffix: string;
  }> = [
    { key: 'roePct', label: 'ROE', suffix: '%' },
    { key: 'ebitdaMarginPct', label: 'Op. Margin', suffix: '%' },
    { key: 'revenueGrowthPct', label: 'Rev Growth', suffix: '%' },
    { key: 'pe', label: 'P/E', suffix: 'x' },
  ];

  const activeOpt = metricOptions.find((m) => m.key === metric)!;
  const rowsWithVal = topPeers
    .map((p) => ({ row: p, val: p[metric] }))
    .filter((x): x is { row: PeerComparisonRow; val: number } => typeof x.val === 'number' && Number.isFinite(x.val));

  if (peers.length === 0) {
    return (
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-nm-text-primary">Peer Battle</h2>
          <span className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 py-0.5 text-[10.5px] text-slate-400">
            Coverage expanding
          </span>
        </div>
        <p className="text-xs text-slate-400">No comparable peers matched in this industry group yet.</p>
      </section>
    );
  }

  const maxAbs = Math.max(1, ...rowsWithVal.map((x) => Math.abs(x.val)));

  return (
    <section
      aria-label="Visual peer comparison"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3.5"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-nm-text-primary">Peer Battle</h2>
          <p className="text-[11px] text-slate-400">Quick head-to-head vs top peers. Click any bar to switch stock.</p>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
          {metricOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setMetric(opt.key)}
              className={cn(
                'rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                metric === opt.key
                  ? 'bg-nm-bg-elevated text-nm-green'
                  : 'text-slate-400 hover:text-nm-text-primary'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {rowsWithVal.length === 0 ? (
        <p className="text-xs text-slate-400">
          {activeOpt.label} data is unavailable across peers for this industry right now.
        </p>
      ) : (
        <div className="space-y-2.5">
          {rowsWithVal.map(({ row, val }) => {
            const isSelf = row.symbol.toUpperCase() === currentSymbol.toUpperCase();
            const widthPct = Math.max(6, (Math.abs(val) / maxAbs) * 100);
            return (
              <Link
                key={row.isin}
                to={`/stocks/${encodeURIComponent(row.symbol)}`}
                className="block space-y-1 group"
              >
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0 truncate">
                    <span className={cn('font-mono font-semibold', isSelf ? 'text-nm-green' : 'text-nm-text-primary group-hover:text-nm-blue')}>
                      {row.symbol}
                    </span>
                    {isSelf && <span className="ml-1.5 text-[10px] text-nm-green">Target</span>}
                    <span className="ml-2 text-[11px] text-slate-400 truncate">{row.name}</span>
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-nm-text-primary shrink-0">
                    {val.toFixed(1)}
                    {activeOpt.suffix}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-nm-bg-secondary overflow-hidden">
                  <motion.div
                    initial={reducedMotion ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.42, ease: EASE }}
                    style={{ width: `${widthPct}%`, transformOrigin: 'left center' }}
                    className={cn(
                      'h-full rounded-full',
                      val < 0 ? 'bg-nm-red' : isSelf ? 'bg-nm-green' : 'bg-nm-blue/75'
                    )}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 5. QUARTERLY SIGNAL DIFF CHIPS (Only rendered when verified summaries exist)
// ============================================================================
export function QuarterlySignalChips({ signals }: { signals?: QuarterlySignalChip[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  if (!signals || signals.length === 0) return null;

  const active = openIdx !== null ? signals[openIdx] : null;

  return (
    <section
      aria-label="Key filing highlights"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-nm-text-primary">
          <Sparkles className="h-3.5 w-3.5 text-nm-amber shrink-0" />
          <span>Filing Signal Summary</span>
        </div>
        <span className="font-mono text-[10px] text-slate-400">{signals[0].period}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {signals.map((sig, i) => {
          const isOpen = openIdx === i;
          return (
            <button
              key={sig.category}
              type="button"
              onClick={() => setOpenIdx(isOpen ? null : i)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium cursor-pointer transition-all active:scale-[0.98]',
                sig.tone === 'positive'
                  ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                  : sig.tone === 'caution'
                    ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                    : 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue',
                isOpen && 'ring-1 ring-white/20'
              )}
            >
              <span>{sig.category}:</span>
              <span className="text-nm-text-primary">{sig.headline}</span>
            </button>
          );
        })}
      </div>

      {active && (
        <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 text-xs text-slate-300 space-y-1">
          <p className="leading-relaxed">{active.detail}</p>
          <div className="font-mono text-[10px] text-slate-400">
            Source: {active.source} · {active.period}
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 6. MACRO & FX SENSITIVITY CARD (Strictly real loaded historical series)
// ============================================================================
export function MacroSensitivityCard({
  stockSeries,
  benchmarkSeries,
  usdInrSeries,
  sp500Series,
  benchmarkLabel = 'Market Benchmark',
}: {
  stockSeries: TimeSeriesPoint[];
  benchmarkSeries?: TimeSeriesPoint[];
  usdInrSeries: TimeSeriesPoint[];
  sp500Series?: TimeSeriesPoint[];
  benchmarkLabel?: string;
}) {
  const drivers = useMemo(() => {
    const out: MacroDriverSensitivity[] = [];
    if (benchmarkSeries && benchmarkSeries.length >= 25) {
      const m = computeMacroDriverSensitivity(
        stockSeries,
        benchmarkSeries,
        'bench',
        benchmarkLabel,
        'tracks market',
        'moves opposite'
      );
      if (m) out.push(m);
    }
    if (usdInrSeries.length >= 25) {
      const fx = computeMacroDriverSensitivity(
        stockSeries,
        usdInrSeries,
        'usdinr',
        'USD/INR (Rupee Weakening)',
        'benefit if USD rises',
        'headwind if USD rises'
      );
      if (fx) out.push(fx);
    }
    if (sp500Series && sp500Series.length >= 25) {
      const sp = computeMacroDriverSensitivity(
        stockSeries,
        sp500Series,
        'sp500',
        'S&P 500 (Global Equities)',
        'global risk-on link',
        'defensive vs US stocks'
      );
      if (sp) out.push(sp);
    }
    return out;
  }, [stockSeries, benchmarkSeries, usdInrSeries, sp500Series, benchmarkLabel]);

  if (stockSeries.length < 25) return null;

  return (
    <section
      aria-label="Macro and FX sensitivity"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-nm-text-primary flex items-center gap-2">
          <Globe2 className="h-4 w-4 text-nm-blue shrink-0" />
          <span>FX &amp; Macro Sensitivity</span>
        </h2>
        <span className="font-mono text-[10px] text-slate-400">REAL OVERLAPPING RETURNS</span>
      </div>

      {drivers.length === 0 ? (
        <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
          <span>Historical macro reference series are still loading or unavailable.</span>
          <span className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 py-0.5 text-[10.5px]">
            Coverage expanding
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {drivers.map((d) => (
            <div
              key={d.id}
              className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-nm-text-primary truncate">{d.driverName}</span>
                <span className="font-mono text-xs font-semibold tabular-nums text-nm-text-primary shrink-0">
                  {d.correlation >= 0 ? '+' : ''}
                  {d.correlation.toFixed(2)}
                </span>
              </div>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
                  d.tone === 'positive'
                    ? 'border-nm-green/35 bg-nm-green/10 text-nm-green'
                    : d.tone === 'negative'
                      ? 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber'
                      : 'border-nm-border bg-nm-bg-card text-slate-300'
                )}
              >
                <Activity className="h-2.5 w-2.5 shrink-0" />
                <span>{d.pillText}</span>
              </span>
              <p className="text-[11px] leading-relaxed text-slate-400">{d.explanation}</p>
            </div>
          ))}
        </div>
      )}

      <p className="text-[10.5px] text-slate-400">
        Crude Oil &amp; US 10Y Yield historical feeds: <span className="text-slate-300">Coverage expanding</span> (not estimated or fabricated).
      </p>
    </section>
  );
}
