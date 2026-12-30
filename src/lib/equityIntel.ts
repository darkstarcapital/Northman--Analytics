/**
 * Pure TypeScript Equity Intelligence Calculations for NorthMan Equity.
 *
 * - Zero external API calls, zero DOM dependencies, zero mock numbers.
 * - All outputs gracefully return null when inputs are insufficient or degenerate.
 */

import { computeCorrelation, normalizeSeries, type TimeSeriesPoint } from './northmanEngine.ts';

export interface ImpliedGrowthResult {
  currentPe: number;
  exitPe: number;
  years: number;
  impliedAnnualGrowthPct: number;
  label: 'Low Expectations' | 'Moderate Growth' | 'High Expectations' | 'Very Demanding';
  plainEnglish: string;
}

/**
 * Computes the constant annual EPS growth rate implied by a stock's current
 * trailing P/E converging to an assumed terminal exit P/E over N years at a
 * target hurdle return (default 12% p.a. equity cost of capital).
 *
 * Formula:
 *   P0 * (1 + r)^N = EPS0 * (1 + g)^N * exitPe
 *   Since P0 / EPS0 = currentPe:
 *   g = (1 + r) * (currentPe / exitPe)^(1 / N) - 1
 */
export function computeImpliedGrowth5Y(
  currentPe: number | null,
  exitPe = 20,
  hurdleReturnPct = 12,
  years = 5
): ImpliedGrowthResult | null {
  if (
    currentPe === null ||
    !Number.isFinite(currentPe) ||
    currentPe <= 0 ||
    !Number.isFinite(exitPe) ||
    exitPe <= 0 ||
    years <= 0
  ) {
    return null;
  }

  const r = hurdleReturnPct / 100;
  const g = (1 + r) * Math.pow(currentPe / exitPe, 1 / years) - 1;
  const impliedAnnualGrowthPct = Number((g * 100).toFixed(1));

  let label: ImpliedGrowthResult['label'] = 'Moderate Growth';
  if (impliedAnnualGrowthPct < 8) label = 'Low Expectations';
  else if (impliedAnnualGrowthPct < 15) label = 'Moderate Growth';
  else if (impliedAnnualGrowthPct < 24) label = 'High Expectations';
  else label = 'Very Demanding';

  const plainEnglish =
    impliedAnnualGrowthPct <= 0
      ? `At ${currentPe.toFixed(1)}x P/E, the market prices in flat or declining profits (assuming a ${exitPe}x exit multiple).`
      : `At ${currentPe.toFixed(1)}x P/E, the market expects ~${impliedAnnualGrowthPct.toFixed(1)}% annual profit growth for ${years} years (to earn ${hurdleReturnPct}%/yr at ${exitPe}x exit P/E).`;

  return {
    currentPe: Number(currentPe.toFixed(1)),
    exitPe: Number(exitPe.toFixed(1)),
    years,
    impliedAnnualGrowthPct,
    label,
    plainEnglish,
  };
}

export interface MacroDriverSensitivity {
  id: string;
  driverName: string;
  correlation: number;
  beta: number | null;
  observations: number;
  pillText: string;
  tone: 'positive' | 'negative' | 'neutral';
  explanation: string;
}

/**
 * Computes real overlapping daily-return correlation and beta of a stock against
 * a real macro/market driver time series (e.g., USD/INR, NIFTY 50, S&P 500).
 * Returns null if fewer than 25 overlapping daily returns exist.
 */
export function computeMacroDriverSensitivity(
  stockRaw: TimeSeriesPoint[],
  driverRaw: TimeSeriesPoint[],
  id: string,
  driverName: string,
  positiveLabel: string,
  negativeLabel: string
): MacroDriverSensitivity | null {
  const corrOut = computeCorrelation(stockRaw, driverRaw);
  if (!corrOut) return null;

  const a = normalizeSeries(stockRaw);
  const b = normalizeSeries(driverRaw);
  const mapB = new Map(b.map((p) => [p.date, p.value]));
  const retA: number[] = [];
  const retB: number[] = [];

  for (let i = 1; i < a.length; i += 1) {
    const prevA = a[i - 1];
    const currA = a[i];
    const bCurr = mapB.get(currA.date);
    const bPrev = mapB.get(prevA.date);
    if (bCurr && bPrev && prevA.value > 0 && bPrev > 0) {
      retA.push((currA.value - prevA.value) / prevA.value);
      retB.push((bCurr - bPrev) / bPrev);
    }
  }

  let beta: number | null = null;
  if (retA.length >= 20) {
    const mA = retA.reduce((s, x) => s + x, 0) / retA.length;
    const mB = retB.reduce((s, x) => s + x, 0) / retB.length;
    let cov = 0;
    let varB = 0;
    for (let i = 0; i < retA.length; i += 1) {
      cov += (retA[i] - mA) * (retB[i] - mB);
      varB += (retB[i] - mB) ** 2;
    }
    if (varB > 0) beta = Number((cov / varB).toFixed(2));
  }

  const r = corrOut.correlation;
  let pillText = 'Low direct link';
  let tone: MacroDriverSensitivity['tone'] = 'neutral';
  let explanation = `Daily moves show little consistent historical linkage to ${driverName} (corr ${r >= 0 ? '+' : ''}${r.toFixed(2)}).`;

  if (r >= 0.45) {
    pillText = `Strong ${positiveLabel}`;
    tone = 'positive';
    explanation = `Historically tends to move together with ${driverName} (corr +${r.toFixed(2)}${beta !== null ? `, beta ${beta.toFixed(2)}` : ''}).`;
  } else if (r >= 0.2) {
    pillText = `Moderate ${positiveLabel}`;
    tone = 'positive';
    explanation = `Shows a modest positive tendency alongside ${driverName} (corr +${r.toFixed(2)}).`;
  } else if (r <= -0.45) {
    pillText = `Strong ${negativeLabel}`;
    tone = 'negative';
    explanation = `Historically tends to move opposite to ${driverName} (corr ${r.toFixed(2)}).`;
  } else if (r <= -0.2) {
    pillText = `Moderate ${negativeLabel}`;
    tone = 'negative';
    explanation = `Shows a mild inverse tendency versus ${driverName} (corr ${r.toFixed(2)}).`;
  }

  return {
    id,
    driverName,
    correlation: r,
    beta,
    observations: corrOut.observations,
    pillText,
    tone,
    explanation,
  };
}
