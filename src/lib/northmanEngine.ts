/**
 * Shared Pure TypeScript Quantitative Analytics Engine for NorthMan Analytics.
 *
 * Operates strictly on real, validated ascending time series { date, value }[].
 * Zero external API calls, zero DOM dependencies, zero mock/fabricated values.
 * When required inputs are missing or degenerate (e.g. flat benchmark series),
 * functions return null / honest flags instead of silent 0.00% fallbacks.
 */

export interface TimeSeriesPoint {
  date: string; // ISO YYYY-MM-DD ascending
  value: number;
}

export interface CpiObservation {
  year: number;
  inflationPct: number; // e.g. 5.1 for 5.1%
}

export interface MacroRegimeWindow {
  id: string;
  label: string;
  startDate: string; // ISO YYYY-MM-DD
  endDate: string; // ISO YYYY-MM-DD
  note?: string;
}

const MS_PER_DAY = 86_400_000;

function parseDateMs(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const clean = iso.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  const dt = Date.UTC(y, m - 1, d);
  return Number.isFinite(dt) ? dt : null;
}

function toIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function diffDays(fromIso: string, toIso: string): number | null {
  const a = parseDateMs(fromIso);
  const b = parseDateMs(toIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / MS_PER_DAY);
}

/**
 * Sanitizes, filters invalid/non-positive values, deduplicates dates (keeping
 * latest), and sorts ascending by ISO date.
 */
export function normalizeSeries(raw: ReadonlyArray<{ date: string; value: number | null | undefined }>): TimeSeriesPoint[] {
  const map = new Map<string, number>();
  for (const pt of raw) {
    if (!pt || typeof pt.date !== 'string') continue;
    const ms = parseDateMs(pt.date);
    if (ms === null) continue;
    const val = pt.value;
    if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) continue;
    map.set(pt.date.slice(0, 10), val);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

export function hasRealVariance(series: TimeSeriesPoint[], minPoints = 30): boolean {
  if (series.length < 2) return false;
  let min = Infinity;
  let max = -Infinity;
  for (const pt of series) {
    if (pt.value < min) min = pt.value;
    if (pt.value > max) max = pt.value;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0) return false;
  const spread = (max - min) / min;
  return series.length >= minPoints ? spread >= 0.0005 : spread > 0;
}

function findPointOnOrBefore(series: TimeSeriesPoint[], targetIso: string, maxSlackDays = 15): TimeSeriesPoint | null {
  const targetMs = parseDateMs(targetIso);
  if (targetMs === null || series.length === 0) return null;
  // Binary search for rightmost date <= targetIso
  let lo = 0;
  let hi = series.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].date <= targetIso) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (ans < 0) return null;
  const pt = series[ans];
  const ptMs = parseDateMs(pt.date);
  if (ptMs === null) return null;
  if ((targetMs - ptMs) / MS_PER_DAY > maxSlackDays) return null;
  return pt;
}

function computeCagr(startVal: number, endVal: number, days: number): number | null {
  if (startVal <= 0 || endVal <= 0 || days < 350) return null;
  const years = days / 365.25;
  const cagr = (Math.pow(endVal / startVal, 1 / years) - 1) * 100;
  return Number.isFinite(cagr) ? Number(cagr.toFixed(2)) : null;
}

function computeXirrFromFlows(cashFlows: Array<{ date: string; amount: number }>): number | null {
  if (cashFlows.length < 2) return null;
  const firstMs = parseDateMs(cashFlows[0].date);
  if (firstMs === null) return null;
  const flows = cashFlows
    .map((cf) => {
      const ms = parseDateMs(cf.date);
      return ms === null ? null : { years: (ms - firstMs) / (365.25 * MS_PER_DAY), amount: cf.amount };
    })
    .filter((f): f is { years: number; amount: number } => f !== null);

  if (!flows.some((f) => f.amount > 0) || !flows.some((f) => f.amount < 0)) return null;

  const npv = (r: number) => flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, f.years), 0);

  let guess = 0.12;
  for (let i = 0; i < 40; i += 1) {
    const val = npv(guess);
    if (!Number.isFinite(val)) break;
    if (Math.abs(val) < 1e-2) return Number((guess * 100).toFixed(2));
    const eps = 1e-5;
    const deriv = (npv(guess + eps) - npv(guess - eps)) / (2 * eps);
    if (!Number.isFinite(deriv) || Math.abs(deriv) < 1e-9) break;
    const next = guess - val / deriv;
    if (!Number.isFinite(next) || next <= -0.95 || next > 10) break;
    guess = next;
  }

  let lo = -0.9;
  let hi = 5.0;
  let fLo = npv(lo);
  const fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null;
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (!Number.isFinite(fMid)) return null;
    if (Math.abs(fMid) < 1e-1 || Math.abs(hi - lo) < 1e-6) return Number((mid * 100).toFixed(2));
    if (fLo * fMid <= 0) hi = mid;
    else {
      lo = mid;
      fLo = fMid;
    }
  }
  return Number((((lo + hi) / 2) * 100).toFixed(2));
}

// ============================================================================
// 1. DRAWDOWN & PATIENCE
// ============================================================================
export interface DrawdownPatienceResult {
  maxDrawdownPct: number | null;
  peakDate: string | null;
  troughDate: string | null;
  recoveryDate: string | null;
  recoveryDays: number | null;
  longestUnderwaterMonths: number;
  currentDrawdownPct: number;
  underwaterSeries: Array<{ date: string; drawdownPct: number }>;
}

export function computeDrawdownAndPatience(rawSeries: TimeSeriesPoint[]): DrawdownPatienceResult {
  const series = normalizeSeries(rawSeries);
  if (series.length < 2) {
    return {
      maxDrawdownPct: null,
      peakDate: null,
      troughDate: null,
      recoveryDate: null,
      recoveryDays: null,
      longestUnderwaterMonths: 0,
      currentDrawdownPct: 0,
      underwaterSeries: [],
    };
  }

  let peakVal = series[0].value;
  let peakDate = series[0].date;
  let maxDd = 0;
  let maxPeakDate: string | null = null;
  let maxTroughDate: string | null = null;
  let maxTroughIdx = -1;
  let maxPeakVal = peakVal;

  let underwaterStartDate: string | null = null;
  let longestUnderwaterDays = 0;

  const underwaterSeries: Array<{ date: string; drawdownPct: number }> = [];

  for (let i = 0; i < series.length; i += 1) {
    const pt = series[i];
    if (pt.value >= peakVal) {
      if (underwaterStartDate !== null) {
        const uwDays = diffDays(underwaterStartDate, pt.date) ?? 0;
        if (uwDays > longestUnderwaterDays) longestUnderwaterDays = uwDays;
        underwaterStartDate = null;
      }
      peakVal = pt.value;
      peakDate = pt.date;
    } else if (underwaterStartDate === null) {
      underwaterStartDate = peakDate;
    }

    const ddPct = peakVal > 0 ? ((pt.value - peakVal) / peakVal) * 100 : 0;
    underwaterSeries.push({ date: pt.date, drawdownPct: Number(ddPct.toFixed(2)) });

    if (ddPct < maxDd) {
      maxDd = ddPct;
      maxPeakDate = peakDate;
      maxTroughDate = pt.date;
      maxTroughIdx = i;
      maxPeakVal = peakVal;
    }
  }

  // If still underwater at end of series, include ongoing spell
  if (underwaterStartDate !== null) {
    const ongoingDays = diffDays(underwaterStartDate, series[series.length - 1].date) ?? 0;
    if (ongoingDays > longestUnderwaterDays) longestUnderwaterDays = ongoingDays;
  }

  let recoveryDate: string | null = null;
  let recoveryDays: number | null = null;
  if (maxTroughIdx >= 0 && maxTroughDate) {
    for (let j = maxTroughIdx + 1; j < series.length; j += 1) {
      if (series[j].value >= maxPeakVal) {
        recoveryDate = series[j].date;
        recoveryDays = diffDays(maxTroughDate, series[j].date);
        break;
      }
    }
  }

  return {
    maxDrawdownPct: maxDd < 0 ? Number(maxDd.toFixed(2)) : 0,
    peakDate: maxPeakDate,
    troughDate: maxTroughDate,
    recoveryDate,
    recoveryDays,
    longestUnderwaterMonths: Number((longestUnderwaterDays / 30.4375).toFixed(1)),
    currentDrawdownPct: underwaterSeries[underwaterSeries.length - 1]?.drawdownPct ?? 0,
    underwaterSeries,
  };
}

// ============================================================================
// 2. ROLLING CONSISTENCY
// ============================================================================
export interface RollingWindowStat {
  label: '1Y' | '3Y' | '5Y';
  years: 1 | 3 | 5;
  observations: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  positivePct: number | null;
  beatBenchmarkPct: number | null;
  benchmarkAvailable: boolean;
}

export function computeRollingConsistency(
  rawSeries: TimeSeriesPoint[],
  rawBenchmark?: TimeSeriesPoint[]
): RollingWindowStat[] {
  const series = normalizeSeries(rawSeries);
  const benchNorm = rawBenchmark ? normalizeSeries(rawBenchmark) : [];
  const benchValid = benchNorm.length >= 2 && hasRealVariance(benchNorm);

  const configs: Array<{ label: '1Y' | '3Y' | '5Y'; years: 1 | 3 | 5 }> = [
    { label: '1Y', years: 1 },
    { label: '3Y', years: 3 },
    { label: '5Y', years: 5 },
  ];

  return configs.map(({ label, years }) => {
    const days = Math.round(years * 365.25);
    const returns: number[] = [];
    let beatCount = 0;
    let comparedCount = 0;

    // Sample roughly every ~10 points for crisp performance
    const step = Math.max(1, Math.min(10, Math.floor(series.length / 80) || 1));
    for (let i = 0; i < series.length; i += step) {
      const endPt = series[i];
      const endMs = parseDateMs(endPt.date);
      if (endMs === null) continue;
      const startIso = toIsoDate(endMs - days * MS_PER_DAY);
      const startPt = findPointOnOrBefore(series, startIso, 15);
      if (!startPt) continue;
      const span = diffDays(startPt.date, endPt.date);
      if (span === null || span < days - 20) continue;

      const ret =
        years === 1
          ? Number((((endPt.value - startPt.value) / startPt.value) * 100).toFixed(2))
          : computeCagr(startPt.value, endPt.value, span);
      if (ret === null) continue;
      returns.push(ret);

      if (benchValid) {
        const bEnd = findPointOnOrBefore(benchNorm, endPt.date, 7);
        const bStart = findPointOnOrBefore(benchNorm, startPt.date, 7);
        if (bEnd && bStart) {
          const bSpan = diffDays(bStart.date, bEnd.date);
          if (bSpan !== null && bSpan >= days - 30) {
            const bRet =
              years === 1
                ? Number((((bEnd.value - bStart.value) / bStart.value) * 100).toFixed(2))
                : computeCagr(bStart.value, bEnd.value, bSpan);
            if (bRet !== null) {
              comparedCount += 1;
              if (ret > bRet) beatCount += 1;
            }
          }
        }
      }
    }

    if (returns.length === 0) {
      return {
        label,
        years,
        observations: 0,
        mean: null,
        min: null,
        max: null,
        positivePct: null,
        beatBenchmarkPct: null,
        benchmarkAvailable: benchValid,
      };
    }

    const sorted = [...returns].sort((a, b) => a - b);
    const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
    const posCount = returns.filter((r) => r > 0).length;

    return {
      label,
      years,
      observations: returns.length,
      mean: Number(mean.toFixed(2)),
      min: Number(sorted[0].toFixed(2)),
      max: Number(sorted[sorted.length - 1].toFixed(2)),
      positivePct: Number(((posCount / returns.length) * 100).toFixed(1)),
      beatBenchmarkPct:
        benchValid && comparedCount > 0 ? Number(((beatCount / comparedCount) * 100).toFixed(1)) : null,
      benchmarkAvailable: benchValid && comparedCount > 0,
    };
  });
}

// ============================================================================
// 3. SIP BACKTEST
// ============================================================================
export interface SipBacktestOutput {
  monthlyAmount: number;
  years: number;
  monthsCount: number;
  startDate: string;
  endDate: string;
  totalInvested: number;
  currentValue: number;
  absoluteGain: number;
  gainPct: number;
  approxXirr: number | null;
  unitsAccumulated: number;
}

export function computeSipBacktest(
  rawSeries: TimeSeriesPoint[],
  monthlyAmount: number,
  years: number
): SipBacktestOutput | null {
  const series = normalizeSeries(rawSeries);
  if (series.length < 15 || monthlyAmount <= 0 || years <= 0) return null;

  const latest = series[series.length - 1];
  const totalSpan = diffDays(series[0].date, latest.date) ?? 0;
  if (totalSpan < years * 365 - 20) return null;

  const latestDt = new Date(parseDateMs(latest.date)!);
  const startDt = new Date(
    Date.UTC(latestDt.getUTCFullYear() - years, latestDt.getUTCMonth(), latestDt.getUTCDate())
  );

  const purchases: Array<{ date: string; value: number }> = [];
  let cursor = 0;
  const maxMonths = years * 12;

  for (let m = 0; m < maxMonths; m += 1) {
    const targetIso = new Date(
      Date.UTC(startDt.getUTCFullYear(), startDt.getUTCMonth() + m, startDt.getUTCDate())
    )
      .toISOString()
      .slice(0, 10);
    if (targetIso >= latest.date) break;
    while (cursor < series.length && series[cursor].date < targetIso) cursor += 1;
    if (cursor >= series.length) break;
    const pt = series[cursor];
    if (purchases.length > 0 && purchases[purchases.length - 1].date === pt.date) continue;
    purchases.push(pt);
  }

  if (purchases.length < 3) return null;

  let units = 0;
  const flows: Array<{ date: string; amount: number }> = [];
  for (const p of purchases) {
    units += monthlyAmount / p.value;
    flows.push({ date: p.date, amount: -monthlyAmount });
  }

  const totalInvested = purchases.length * monthlyAmount;
  const currentValue = units * latest.value;
  const absoluteGain = currentValue - totalInvested;
  const gainPct = (absoluteGain / totalInvested) * 100;
  flows.push({ date: latest.date, amount: currentValue });

  return {
    monthlyAmount,
    years,
    monthsCount: purchases.length,
    startDate: purchases[0].date,
    endDate: latest.date,
    totalInvested: Math.round(totalInvested),
    currentValue: Math.round(currentValue),
    absoluteGain: Math.round(absoluteGain),
    gainPct: Number(gainPct.toFixed(2)),
    approxXirr: computeXirrFromFlows(flows),
    unitsAccumulated: Number(units.toFixed(3)),
  };
}

// ============================================================================
// 4. SWP BACKTEST (SYSTEMATIC WITHDRAWAL PLAN)
// ============================================================================
export interface SwpBacktestOutput {
  initialCorpus: number;
  monthlyWithdrawal: number;
  years: number;
  monthsRun: number;
  startDate: string;
  endDate: string;
  totalWithdrawn: number;
  finalValue: number;
  survivedFullPeriod: boolean;
  exhaustedMonth: number | null;
}

export function computeSwpBacktest(
  rawSeries: TimeSeriesPoint[],
  initialCorpus: number,
  monthlyWithdrawal: number,
  years: number
): SwpBacktestOutput | null {
  const series = normalizeSeries(rawSeries);
  if (series.length < 15 || initialCorpus <= 0 || monthlyWithdrawal <= 0 || years <= 0) return null;

  const latest = series[series.length - 1];
  const totalSpan = diffDays(series[0].date, latest.date) ?? 0;
  if (totalSpan < years * 365 - 20) return null;

  const latestDt = new Date(parseDateMs(latest.date)!);
  const startTargetIso = new Date(
    Date.UTC(latestDt.getUTCFullYear() - years, latestDt.getUTCMonth(), latestDt.getUTCDate())
  )
    .toISOString()
    .slice(0, 10);

  let startIdx = series.findIndex((p) => p.date >= startTargetIso);
  if (startIdx < 0) startIdx = 0;

  let units = initialCorpus / series[startIdx].value;
  let totalWithdrawn = 0;
  let monthsRun = 0;
  let exhaustedMonth: number | null = null;
  let cursor = startIdx;

  const startDt = new Date(parseDateMs(series[startIdx].date)!);
  const totalMonths = years * 12;

  for (let m = 1; m <= totalMonths; m += 1) {
    const targetIso = new Date(
      Date.UTC(startDt.getUTCFullYear(), startDt.getUTCMonth() + m, startDt.getUTCDate())
    )
      .toISOString()
      .slice(0, 10);
    if (targetIso > latest.date) break;
    while (cursor < series.length && series[cursor].date < targetIso) cursor += 1;
    if (cursor >= series.length) break;

    const nav = series[cursor].value;
    const corpusValue = units * nav;
    monthsRun += 1;

    if (corpusValue <= monthlyWithdrawal) {
      totalWithdrawn += corpusValue;
      units = 0;
      exhaustedMonth = m;
      break;
    } else {
      units -= monthlyWithdrawal / nav;
      totalWithdrawn += monthlyWithdrawal;
    }
  }

  const finalValue = units * latest.value;
  return {
    initialCorpus: Math.round(initialCorpus),
    monthlyWithdrawal: Math.round(monthlyWithdrawal),
    years,
    monthsRun,
    startDate: series[startIdx].date,
    endDate: latest.date,
    totalWithdrawn: Math.round(totalWithdrawn),
    finalValue: Math.round(finalValue),
    survivedFullPeriod: exhaustedMonth === null,
    exhaustedMonth,
  };
}

// ============================================================================
// 5. TIMING REALITY CHECK (WORST PEAK vs BEST DIP vs MEDIAN ENTRY)
// ============================================================================
export interface TimingRealityOutput {
  years: number;
  windowsEvaluated: number;
  worstEntryCagrPct: number;
  worstEntryStart: string;
  worstEntryValue1L: number;
  bestEntryCagrPct: number;
  bestEntryStart: string;
  bestEntryValue1L: number;
  medianEntryCagrPct: number;
  medianEntryValue1L: number;
  sipBeatLumpSumPct: number;
}

export function computeTimingRealityCheck(
  rawSeries: TimeSeriesPoint[],
  years = 3
): TimingRealityOutput | null {
  const series = normalizeSeries(rawSeries);
  if (series.length < 60 || years <= 0) return null;

  const days = Math.round(years * 365.25);
  const windows: Array<{ start: string; cagr: number; lumpFinal: number; sipBeat: boolean }> = [];

  const step = Math.max(5, Math.floor(series.length / 60));
  for (let i = 0; i < series.length; i += step) {
    const startPt = series[i];
    const startMs = parseDateMs(startPt.date);
    if (startMs === null) continue;
    const endIso = toIsoDate(startMs + days * MS_PER_DAY);
    const endPt = findPointOnOrBefore(series, endIso, 15);
    if (!endPt) continue;
    const span = diffDays(startPt.date, endPt.date);
    if (span === null || span < days - 25) continue;

    const cagr = computeCagr(startPt.value, endPt.value, span);
    if (cagr === null) continue;

    const lumpFinal = 100_000 * (endPt.value / startPt.value);

    // Compare against equal-total monthly SIP over the same window
    const months = years * 12;
    const sipAmt = 100_000 / months;
    let sipUnits = 0;
    let cIdx = i;
    let count = 0;
    const sDt = new Date(startMs);
    for (let m = 0; m < months; m += 1) {
      const tIso = new Date(Date.UTC(sDt.getUTCFullYear(), sDt.getUTCMonth() + m, sDt.getUTCDate()))
        .toISOString()
        .slice(0, 10);
      if (tIso > endPt.date) break;
      while (cIdx < series.length && series[cIdx].date < tIso) cIdx += 1;
      if (cIdx >= series.length) break;
      sipUnits += sipAmt / series[cIdx].value;
      count += 1;
    }
    const sipFinal = count > 0 ? sipUnits * endPt.value * (months / count) : lumpFinal;
    windows.push({ start: startPt.date, cagr, lumpFinal, sipBeat: sipFinal > lumpFinal });
  }

  if (windows.length < 3) return null;

  const sorted = [...windows].sort((a, b) => a.cagr - b.cagr);
  const worst = sorted[0];
  const best = sorted[sorted.length - 1];
  const mid = sorted[Math.floor(sorted.length / 2)];
  const sipBeatCount = windows.filter((w) => w.sipBeat).length;

  return {
    years,
    windowsEvaluated: windows.length,
    worstEntryCagrPct: worst.cagr,
    worstEntryStart: worst.start,
    worstEntryValue1L: Math.round(worst.lumpFinal),
    bestEntryCagrPct: best.cagr,
    bestEntryStart: best.start,
    bestEntryValue1L: Math.round(best.lumpFinal),
    medianEntryCagrPct: mid.cagr,
    medianEntryValue1L: Math.round(mid.lumpFinal),
    sipBeatLumpSumPct: Number(((sipBeatCount / windows.length) * 100).toFixed(0)),
  };
}

// ============================================================================
// 6. MISSED BEST TRADING DAYS
// ============================================================================
export interface MissedBestDaysOutput {
  topN: number;
  startDate: string;
  endDate: string;
  yearsSpan: number;
  stayInvestedValue1L: number;
  stayInvestedCagrPct: number;
  missedBestValue1L: number;
  missedBestCagrPct: number;
  penaltyInr: number;
  missedDaysDates: string[];
}

export function computeMissedBestDays(
  rawSeries: TimeSeriesPoint[],
  topN = 10,
  maxYears = 10
): MissedBestDaysOutput | null {
  const full = normalizeSeries(rawSeries);
  if (full.length < 60) return null;

  const latestMs = parseDateMs(full[full.length - 1].date)!;
  const cutoffIso = toIsoDate(latestMs - Math.round(maxYears * 365.25) * MS_PER_DAY);
  const series = full.filter((p) => p.date >= cutoffIso);
  if (series.length < 40) return null;

  const dailyReturns: Array<{ date: string; ret: number }> = [];
  for (let i = 1; i < series.length; i += 1) {
    const r = (series[i].value - series[i - 1].value) / series[i - 1].value;
    if (Number.isFinite(r)) {
      dailyReturns.push({ date: series[i].date, ret: r });
    }
  }
  if (dailyReturns.length <= topN + 5) return null;

  const bestSorted = [...dailyReturns].sort((a, b) => b.ret - a.ret).slice(0, topN);
  const bestDates = new Set(bestSorted.map((d) => d.date));

  let stayVal = 100_000;
  let missedVal = 100_000;
  for (const d of dailyReturns) {
    stayVal *= 1 + d.ret;
    if (!bestDates.has(d.date)) {
      missedVal *= 1 + d.ret;
    }
  }

  const spanDays = diffDays(series[0].date, series[series.length - 1].date) ?? 1;
  const yearsSpan = Number((spanDays / 365.25).toFixed(1));
  const stayCagr = (Math.pow(stayVal / 100_000, 365.25 / spanDays) - 1) * 100;
  const missedCagr = (Math.pow(missedVal / 100_000, 365.25 / spanDays) - 1) * 100;

  return {
    topN,
    startDate: series[0].date,
    endDate: series[series.length - 1].date,
    yearsSpan,
    stayInvestedValue1L: Math.round(stayVal),
    stayInvestedCagrPct: Number(stayCagr.toFixed(2)),
    missedBestValue1L: Math.round(missedVal),
    missedBestCagrPct: Number(missedCagr.toFixed(2)),
    penaltyInr: Math.round(stayVal - missedVal),
    missedDaysDates: bestSorted.map((d) => d.date),
  };
}

// ============================================================================
// 7. CORRELATION & DIVERSIFIER SCORE
// ============================================================================
export interface CorrelationOutput {
  correlation: number;
  label: 'High Overlap' | 'Moderate' | 'Strong Diversifier';
  observations: number;
}

export function computeCorrelation(
  rawA: TimeSeriesPoint[],
  rawB: TimeSeriesPoint[]
): CorrelationOutput | null {
  const a = normalizeSeries(rawA);
  const b = normalizeSeries(rawB);
  if (a.length < 25 || b.length < 25) return null;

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

  if (retA.length < 20) return null;
  const n = retA.length;
  const mA = retA.reduce((s, x) => s + x, 0) / n;
  const mB = retB.reduce((s, x) => s + x, 0) / n;
  let cov = 0;
  let vA = 0;
  let vB = 0;
  for (let i = 0; i < n; i += 1) {
    const da = retA[i] - mA;
    const db = retB[i] - mB;
    cov += da * db;
    vA += da * da;
    vB += db * db;
  }
  if (vA <= 0 || vB <= 0) return null;
  const corr = Math.max(-1, Math.min(1, cov / Math.sqrt(vA * vB)));
  const rounded = Number(corr.toFixed(2));
  const label: CorrelationOutput['label'] =
    rounded >= 0.72 ? 'High Overlap' : rounded >= 0.35 ? 'Moderate' : 'Strong Diversifier';

  return { correlation: rounded, label, observations: n };
}

// ============================================================================
// 8. REBALANCE BONUS (50/50 ANNUAL REBALANCE vs BUY & HOLD)
// ============================================================================
export interface PortfolioStatsSlice {
  cagrPct: number;
  volatilityPct: number;
  maxDrawdownPct: number;
  finalValue1L: number;
}

export interface RebalanceBonusOutput {
  weightA: number;
  startDate: string;
  endDate: string;
  yearsSpan: number;
  buyAndHold: PortfolioStatsSlice;
  annualRebalance: PortfolioStatsSlice;
  cagrBonusPct: number;
  drawdownReductionPct: number;
}

function summarizeCurve(curve: TimeSeriesPoint[]): PortfolioStatsSlice {
  const first = curve[0];
  const last = curve[curve.length - 1];
  const spanDays = Math.max(1, diffDays(first.date, last.date) ?? 1);
  const cagr = (Math.pow(last.value / first.value, 365.25 / spanDays) - 1) * 100;

  const rets: number[] = [];
  for (let i = 1; i < curve.length; i += 1) {
    rets.push((curve[i].value - curve[i - 1].value) / curve[i - 1].value);
  }
  const mean = rets.reduce((s, r) => s + r, 0) / Math.max(1, rets.length);
  const variance =
    rets.reduce((s, r) => s + Math.pow(r - mean, 2), 0) / Math.max(1, rets.length - 1);
  const volAnn = Math.sqrt(variance) * Math.sqrt(252) * 100;
  const dd = computeDrawdownAndPatience(curve);

  return {
    cagrPct: Number(cagr.toFixed(2)),
    volatilityPct: Number(volAnn.toFixed(2)),
    maxDrawdownPct: dd.maxDrawdownPct ?? 0,
    finalValue1L: Math.round(last.value),
  };
}

export function computeRebalanceBonus(
  rawA: TimeSeriesPoint[],
  rawB: TimeSeriesPoint[],
  weightA = 0.5
): RebalanceBonusOutput | null {
  const a = normalizeSeries(rawA);
  const b = normalizeSeries(rawB);
  const mapB = new Map(b.map((p) => [p.date, p.value]));
  const aligned: Array<{ date: string; a: number; b: number }> = [];
  for (const pt of a) {
    const bv = mapB.get(pt.date);
    if (bv !== undefined) aligned.push({ date: pt.date, a: pt.value, b: bv });
  }
  if (aligned.length < 40) return null;

  const spanDays = diffDays(aligned[0].date, aligned[aligned.length - 1].date) ?? 0;
  if (spanDays < 365) return null;

  const wA = Math.max(0.05, Math.min(0.95, weightA));
  const wB = 1 - wA;
  const startA = aligned[0].a;
  const startB = aligned[0].b;

  // Buy & Hold
  const bhUnitsA = (100_000 * wA) / startA;
  const bhUnitsB = (100_000 * wB) / startB;
  const bhCurve: TimeSeriesPoint[] = aligned.map((pt) => ({
    date: pt.date,
    value: bhUnitsA * pt.a + bhUnitsB * pt.b,
  }));

  // Annual Rebalance on year transitions
  let rbUnitsA = bhUnitsA;
  let rbUnitsB = bhUnitsB;
  let lastYear = aligned[0].date.slice(0, 4);
  const rbCurve: TimeSeriesPoint[] = aligned.map((pt) => {
    const yr = pt.date.slice(0, 4);
    const totalVal = rbUnitsA * pt.a + rbUnitsB * pt.b;
    if (yr !== lastYear) {
      rbUnitsA = (totalVal * wA) / pt.a;
      rbUnitsB = (totalVal * wB) / pt.b;
      lastYear = yr;
    }
    return { date: pt.date, value: totalVal };
  });

  const buyAndHold = summarizeCurve(bhCurve);
  const annualRebalance = summarizeCurve(rbCurve);

  return {
    weightA: wA,
    startDate: aligned[0].date,
    endDate: aligned[aligned.length - 1].date,
    yearsSpan: Number((spanDays / 365.25).toFixed(1)),
    buyAndHold,
    annualRebalance,
    cagrBonusPct: Number((annualRebalance.cagrPct - buyAndHold.cagrPct).toFixed(2)),
    drawdownReductionPct: Number(
      (Math.abs(buyAndHold.maxDrawdownPct) - Math.abs(annualRebalance.maxDrawdownPct)).toFixed(2)
    ),
  };
}

// ============================================================================
// 9. REAL (INFLATION-ADJUSTED) RETURN — FISHER FORMULA
// ============================================================================
export function computeRealReturn(
  nominalCagrPct: number | null,
  cpiSeries: CpiObservation[]
): { realReturnPct: number; avgInflationPct: number; yearsCovered: number } | null {
  if (nominalCagrPct === null || !Number.isFinite(nominalCagrPct) || cpiSeries.length === 0) {
    return null;
  }
  const valid = cpiSeries.filter((c) => Number.isFinite(c.inflationPct));
  if (valid.length === 0) return null;
  const recent = valid.slice(-5);
  const avgInf = recent.reduce((s, c) => s + c.inflationPct, 0) / recent.length;
  const real = ((1 + nominalCagrPct / 100) / (1 + avgInf / 100) - 1) * 100;
  return {
    realReturnPct: Number(real.toFixed(2)),
    avgInflationPct: Number(avgInf.toFixed(2)),
    yearsCovered: recent.length,
  };
}

// ============================================================================
// 10. CURRENCY-ADJUSTED RETURN (INR <-> USD)
// ============================================================================
export function computeCurrencyAdjustedReturn(
  rawSeries: TimeSeriesPoint[],
  rawFxUsdInr: TimeSeriesPoint[],
  targetCurrency: 'USD' | 'INR' = 'USD'
): { adjustedSeries: TimeSeriesPoint[]; cagrPct: number | null; fxChangePct: number } | null {
  const series = normalizeSeries(rawSeries);
  const fx = normalizeSeries(rawFxUsdInr);
  if (series.length < 2 || fx.length < 2) return null;

  const adjusted: TimeSeriesPoint[] = [];
  for (const pt of series) {
    const fxPt = findPointOnOrBefore(fx, pt.date, 15);
    if (!fxPt || fxPt.value <= 0) continue;
    const conv = targetCurrency === 'USD' ? pt.value / fxPt.value : pt.value * fxPt.value;
    adjusted.push({ date: pt.date, value: Number(conv.toFixed(4)) });
  }
  if (adjusted.length < 2) return null;

  const firstFx = findPointOnOrBefore(fx, adjusted[0].date, 15);
  const lastFx = findPointOnOrBefore(fx, adjusted[adjusted.length - 1].date, 15);
  const fxChg =
    firstFx && lastFx && firstFx.value > 0
      ? ((lastFx.value - firstFx.value) / firstFx.value) * 100
      : 0;
  const spanDays = diffDays(adjusted[0].date, adjusted[adjusted.length - 1].date) ?? 0;

  return {
    adjustedSeries: adjusted,
    cagrPct: computeCagr(adjusted[0].value, adjusted[adjusted.length - 1].value, spanDays),
    fxChangePct: Number(fxChg.toFixed(2)),
  };
}

// ============================================================================
// 11. ILLUSTRATIVE INDIA POST-TAX ESTIMATE
// ============================================================================
export interface PostTaxEstimateOutput {
  grossGain: number;
  taxableGain: number;
  estimatedTax: number;
  netGain: number;
  taxType: 'STCG' | 'LTCG' | 'Slab Rate' | 'No Tax';
  rateLabel: string;
  disclaimer: 'Illustrative estimate';
}

export function computePostTaxEstimate(
  gain: number,
  holdingDays: number,
  assetType: 'equity' | 'debt',
  slabRate = 0.3
): PostTaxEstimateOutput {
  if (!Number.isFinite(gain) || gain <= 0) {
    return {
      grossGain: Math.round(gain || 0),
      taxableGain: 0,
      estimatedTax: 0,
      netGain: Math.round(gain || 0),
      taxType: 'No Tax',
      rateLabel: 'No tax on losses',
      disclaimer: 'Illustrative estimate',
    };
  }

  if (assetType === 'debt') {
    const tax = gain * slabRate;
    return {
      grossGain: Math.round(gain),
      taxableGain: Math.round(gain),
      estimatedTax: Math.round(tax),
      netGain: Math.round(gain - tax),
      taxType: 'Slab Rate',
      rateLabel: `${Math.round(slabRate * 100)}% slab rate`,
      disclaimer: 'Illustrative estimate',
    };
  }

  // Equity: STCG 20% (<365d), LTCG 12.5% above ₹1,25,000 exemption (>=365d)
  if (holdingDays < 365) {
    const tax = gain * 0.2;
    return {
      grossGain: Math.round(gain),
      taxableGain: Math.round(gain),
      estimatedTax: Math.round(tax),
      netGain: Math.round(gain - tax),
      taxType: 'STCG',
      rateLabel: '20% STCG (<1Y)',
      disclaimer: 'Illustrative estimate',
    };
  }

  const exemption = 125_000;
  const taxable = Math.max(0, gain - exemption);
  const tax = taxable * 0.125;
  return {
    grossGain: Math.round(gain),
    taxableGain: Math.round(taxable),
    estimatedTax: Math.round(tax),
    netGain: Math.round(gain - tax),
    taxType: 'LTCG',
    rateLabel: '12.5% LTCG (>₹1.25L exempt)',
    disclaimer: 'Illustrative estimate',
  };
}

// ============================================================================
// 12. REVERSE GOAL SIP PLANNER
// ============================================================================
export interface GoalSipOutput {
  targetAmount: number;
  years: number;
  conservativeMonthly: number;
  medianMonthly: number;
  strongMonthly: number;
  conservativeRate: number;
  medianRate: number;
  strongRate: number;
}

function requiredMonthlySip(target: number, annualPct: number, years: number): number {
  const n = years * 12;
  const r = Math.pow(1 + annualPct / 100, 1 / 12) - 1;
  if (Math.abs(r) < 1e-7) return Math.round(target / n);
  const factor = ((Math.pow(1 + r, n) - 1) / r) * (1 + r);
  return Math.round(target / factor);
}

export function computeGoalSip(
  targetAmount: number,
  years: number,
  conservativeRate: number,
  medianRate: number,
  strongRate: number
): GoalSipOutput {
  return {
    targetAmount: Math.round(targetAmount),
    years,
    conservativeRate: Number(conservativeRate.toFixed(1)),
    medianRate: Number(medianRate.toFixed(1)),
    strongRate: Number(strongRate.toFixed(1)),
    conservativeMonthly: requiredMonthlySip(targetAmount, conservativeRate, years),
    medianMonthly: requiredMonthlySip(targetAmount, medianRate, years),
    strongMonthly: requiredMonthlySip(targetAmount, strongRate, years),
  };
}

// ============================================================================
// 13. MACRO REGIME PERFORMANCE
// ============================================================================
export interface MacroRegimeSlice {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  returnPct: number | null;
  note?: string;
}

export const DEFAULT_MACRO_REGIMES: MacroRegimeWindow[] = [
  { id: 'covid-2020', label: '2020 Crash', startDate: '2020-01-20', endDate: '2020-03-25', note: 'COVID drawdown window' },
  { id: 'rate-hike-22-23', label: 'Rate Hikes 2022–23', startDate: '2022-04-01', endDate: '2023-03-31', note: 'RBI & Fed tightening cycle' },
];

export function buildHighInflationRegimes(cpiSeries: CpiObservation[]): MacroRegimeWindow[] {
  const highYears = cpiSeries.filter((c) => c.inflationPct >= 6.0).sort((a, b) => a.year - b.year);
  if (highYears.length === 0) return [];
  // Pick most recent high inflation year cleanly
  const latest = highYears[highYears.length - 1];
  return [
    {
      id: `high-inf-${latest.year}`,
      label: `High Inflation (${latest.year})`,
      startDate: `${latest.year}-01-01`,
      endDate: `${latest.year}-12-31`,
      note: `India CPI ${latest.inflationPct.toFixed(1)}% (>6%)`,
    },
  ];
}

export function computeMacroRegimePerformance(
  rawSeries: TimeSeriesPoint[],
  regimes: MacroRegimeWindow[]
): MacroRegimeSlice[] {
  const series = normalizeSeries(rawSeries);
  if (series.length < 2) return [];

  return regimes.map((r) => {
    const windowPts = series.filter((p) => p.date >= r.startDate && p.date <= r.endDate);
    if (windowPts.length < 2) {
      return {
        id: r.id,
        label: r.label,
        startDate: r.startDate,
        endDate: r.endDate,
        returnPct: null,
        note: r.note,
      };
    }
    const startVal = windowPts[0].value;
    const endVal = windowPts[windowPts.length - 1].value;
    const ret = ((endVal - startVal) / startVal) * 100;
    return {
      id: r.id,
      label: r.label,
      startDate: windowPts[0].date,
      endDate: windowPts[windowPts.length - 1].date,
      returnPct: Number(ret.toFixed(2)),
      note: r.note,
    };
  });
}

// ============================================================================
// 14. DETERMINISTIC PLAIN-ENGLISH VERDICT (ZERO LLM)
// ============================================================================
export interface VerdictInput {
  beatBenchmark3YPct?: number | null;
  positive3YPct?: number | null;
  volatilityPct?: number | null;
  benchmarkVolatilityPct?: number | null;
  longestUnderwaterMonths?: number | null;
  maxDrawdownPct?: number | null;
}

export interface PlainEnglishVerdict {
  bullets: string[];
  beatBenchmarkPill: string | null;
  positivePctPill: string | null;
}

export function generatePlainEnglishVerdict(stats: VerdictInput): PlainEnglishVerdict {
  const bullets: string[] = [];

  if (typeof stats.beatBenchmark3YPct === 'number') {
    bullets.push(`Beat its benchmark in ${stats.beatBenchmark3YPct.toFixed(0)}% of rolling 3Y windows.`);
  } else if (typeof stats.positive3YPct === 'number') {
    bullets.push(`Delivered positive returns in ${stats.positive3YPct.toFixed(0)}% of rolling 3Y windows.`);
  } else {
    bullets.push('Benchmark-relative rolling window history is still building for this security.');
  }

  if (typeof stats.volatilityPct === 'number' && typeof stats.benchmarkVolatilityPct === 'number') {
    const cmp = stats.volatilityPct < stats.benchmarkVolatilityPct ? 'Lower' : 'Higher';
    bullets.push(
      `${cmp} annualized volatility (${stats.volatilityPct.toFixed(1)}%) vs benchmark (${stats.benchmarkVolatilityPct.toFixed(1)}%).`
    );
  } else if (typeof stats.volatilityPct === 'number') {
    bullets.push(`Annualized historical volatility stands at ${stats.volatilityPct.toFixed(1)}%.`);
  } else {
    bullets.push('Volatility profile requires more daily trading history.');
  }

  if (typeof stats.longestUnderwaterMonths === 'number' && stats.longestUnderwaterMonths > 0) {
    bullets.push(
      `Longest recovery underwater took ${Math.round(stats.longestUnderwaterMonths)} months${
        typeof stats.maxDrawdownPct === 'number' ? ` (worst fall ${stats.maxDrawdownPct.toFixed(1)}%)` : ''
      }.`
    );
  } else if (typeof stats.maxDrawdownPct === 'number') {
    bullets.push(`Worst historical peak-to-trough decline observed was ${stats.maxDrawdownPct.toFixed(1)}%.`);
  } else {
    bullets.push('Drawdown recovery length is unavailable due to short history.');
  }

  return {
    bullets: bullets.slice(0, 3),
    beatBenchmarkPill:
      typeof stats.beatBenchmark3YPct === 'number' ? `${stats.beatBenchmark3YPct.toFixed(0)}%` : null,
    positivePctPill:
      typeof stats.positive3YPct === 'number' ? `${stats.positive3YPct.toFixed(0)}%` : null,
  };
}
