import type {
  CouponFrequency,
  DayCountConvention,
  DebtCashFlow,
  DebtValuationMetrics,
  DebtYieldShockScenario,
  FixedIncomePortfolioAnalyticsResult,
  FixedIncomeResearchHoldingInput,
  MutualFundHoldingEntry,
  MutualFundPeriodReturn,
  MutualFundRiskMetrics,
  MutualFundRollingStat,
  NavPoint,
} from '../types/multiAsset';

const MS_PER_DAY = 86_400_000;

export function parseIsoDateUTC(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function formatIsoDateUTC(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function diffDaysUTC(fromIso: string, toIso: string): number | null {
  const a = parseIsoDateUTC(fromIso);
  const b = parseIsoDateUTC(toIso);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / MS_PER_DAY);
}

// ============================================================================
// MUTUAL FUND & ETF RETURNS / RISK ENGINE
// ============================================================================

export function computeAbsoluteReturnPct(startNav: number, endNav: number): number | null {
  if (!Number.isFinite(startNav) || !Number.isFinite(endNav) || startNav <= 0 || endNav <= 0) {
    return null;
  }
  return Number((((endNav - startNav) / startNav) * 100).toFixed(2));
}

/**
 * Strictly computes CAGR only when holding period >= 365 calendar days.
 * Never misapplies annualized extrapolation to sub-1Y horizons.
 */
export function computeCagrPct(startNav: number, endNav: number, days: number): number | null {
  if (
    !Number.isFinite(startNav) ||
    !Number.isFinite(endNav) ||
    !Number.isFinite(days) ||
    startNav <= 0 ||
    endNav <= 0 ||
    days < 365
  ) {
    return null;
  }
  const years = days / 365.25;
  const cagr = (Math.pow(endNav / startNav, 1 / years) - 1) * 100;
  return Number.isFinite(cagr) ? Number(cagr.toFixed(2)) : null;
}

export function findNearestPointOnOrBefore(series: NavPoint[], targetIso: string, maxSlackDays = 14): NavPoint | null {
  if (series.length === 0) return null;
  const targetMs = parseIsoDateUTC(targetIso)?.getTime();
  if (targetMs === undefined) return null;

  let best: NavPoint | null = null;
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const pt = series[i];
    const ptMs = parseIsoDateUTC(pt.date)?.getTime();
    if (ptMs === undefined) continue;
    if (ptMs <= targetMs) {
      const gapDays = (targetMs - ptMs) / MS_PER_DAY;
      if (gapDays <= maxSlackDays) {
        best = pt;
      }
      break;
    }
  }
  return best;
}

export function computeHorizonReturnPct(series: NavPoint[], days: number): { value: number | null; type: 'Absolute' | 'CAGR' } {
  const type = days >= 365 ? 'CAGR' : 'Absolute';
  if (series.length < 2) return { value: null, type };

  const latest = series[series.length - 1];
  const latestDate = parseIsoDateUTC(latest.date);
  if (!latestDate) return { value: null, type };

  const targetDate = new Date(latestDate.getTime() - days * MS_PER_DAY);
  const startPt = findNearestPointOnOrBefore(series, formatIsoDateUTC(targetDate), 15);
  if (!startPt) return { value: null, type };

  const actualDays = diffDaysUTC(startPt.date, latest.date);
  if (actualDays === null || actualDays <= 0) return { value: null, type };

  if (days >= 365) {
    if (actualDays < 350) return { value: null, type };
    const years = actualDays / 365.25;
    const cagr = (Math.pow(latest.value / startPt.value, 1 / years) - 1) * 100;
    return { value: Number.isFinite(cagr) ? Number(cagr.toFixed(2)) : null, type: 'CAGR' };
  }

  return { value: computeAbsoluteReturnPct(startPt.value, latest.value), type: 'Absolute' };
}

export function computePeriodicReturnsTable(
  fundSeries: NavPoint[],
  benchmarkSeries: NavPoint[]
): MutualFundPeriodReturn[] {
  const horizons: Array<{ label: string; days: number }> = [
    { label: '1M', days: 30 },
    { label: '3M', days: 91 },
    { label: '6M', days: 182 },
    { label: '1Y', days: 365 },
    { label: '3Y', days: 365 * 3 },
    { label: '5Y', days: 365 * 5 },
    { label: '10Y', days: 365 * 10 },
  ];

  const rows: MutualFundPeriodReturn[] = horizons.map((h) => {
    const f = computeHorizonReturnPct(fundSeries, h.days);
    const b = computeHorizonReturnPct(benchmarkSeries, h.days);
    const excess =
      f.value !== null && b.value !== null ? Number((f.value - b.value).toFixed(2)) : null;

    return {
      label: h.label,
      days: h.days,
      type: f.type,
      fundReturnPct: f.value,
      benchmarkReturnPct: b.value,
      excessReturnPct: excess,
      status: f.value !== null ? 'CALCULATED' : 'UNAVAILABLE',
      note: f.value === null ? `Insufficient history for ${h.label} window` : undefined,
    };
  });

  // Since inception CAGR (or Absolute if < 1Y)
  if (fundSeries.length >= 2) {
    const first = fundSeries[0];
    const last = fundSeries[fundSeries.length - 1];
    const totalDays = diffDaysUTC(first.date, last.date) ?? 0;
    const isCagr = totalDays >= 365;
    const val = isCagr
      ? computeCagrPct(first.value, last.value, totalDays)
      : computeAbsoluteReturnPct(first.value, last.value);
    const benchStart = findNearestPointOnOrBefore(benchmarkSeries, first.date, 15);
    const benchEnd = benchmarkSeries[benchmarkSeries.length - 1] ?? null;
    const benchVal =
      benchStart && benchEnd
        ? isCagr
          ? computeCagrPct(benchStart.value, benchEnd.value, diffDaysUTC(benchStart.date, benchEnd.date) ?? totalDays)
          : computeAbsoluteReturnPct(benchStart.value, benchEnd.value)
        : null;

    rows.push({
      label: 'Since Inception',
      days: totalDays,
      type: isCagr ? 'CAGR' : 'Absolute',
      fundReturnPct: val,
      benchmarkReturnPct: benchVal,
      excessReturnPct:
        val !== null && benchVal !== null ? Number((val - benchVal).toFixed(2)) : null,
      status: val !== null ? 'CALCULATED' : 'UNAVAILABLE',
      note: `From ${first.date} to ${last.date}`,
    });
  }

  return rows;
}

export function computeCalendarYearReturns(
  fundSeries: NavPoint[],
  benchmarkSeries: NavPoint[]
): Array<{ year: number; fundReturnPct: number | null; benchmarkReturnPct: number | null }> {
  if (fundSeries.length < 2) return [];
  const byYear = new Map<number, { first: NavPoint; last: NavPoint }>();
  for (const pt of fundSeries) {
    const year = Number(pt.date.slice(0, 4));
    const cur = byYear.get(year);
    if (!cur) {
      byYear.set(year, { first: pt, last: pt });
    } else {
      cur.last = pt;
    }
  }

  const benchByYear = new Map<number, { first: NavPoint; last: NavPoint }>();
  for (const pt of benchmarkSeries) {
    const year = Number(pt.date.slice(0, 4));
    const cur = benchByYear.get(year);
    if (!cur) {
      benchByYear.set(year, { first: pt, last: pt });
    } else {
      cur.last = pt;
    }
  }

  const years = Array.from(byYear.keys()).sort((a, b) => b - a).slice(0, 8);
  return years.map((year) => {
    const prevYearLast = byYear.get(year - 1)?.last;
    const curYear = byYear.get(year)!;
    const startPt = prevYearLast ?? curYear.first;
    const fundRet =
      startPt.date !== curYear.last.date
        ? computeAbsoluteReturnPct(startPt.value, curYear.last.value)
        : null;

    const prevBenchLast = benchByYear.get(year - 1)?.last;
    const curBench = benchByYear.get(year);
    const benchStart = prevBenchLast ?? curBench?.first;
    const benchRet =
      benchStart && curBench && benchStart.date !== curBench.last.date
        ? computeAbsoluteReturnPct(benchStart.value, curBench.last.value)
        : null;

    return {
      year,
      fundReturnPct: fundRet,
      benchmarkReturnPct: benchRet,
    };
  });
}

export function computeRollingReturnsStats(
  fundSeries: NavPoint[],
  benchmarkSeries: NavPoint[]
): MutualFundRollingStat[] {
  const configs: Array<{ label: MutualFundRollingStat['horizonLabel']; years: number }> = [
    { label: '1Y Rolling', years: 1 },
    { label: '3Y Rolling', years: 3 },
    { label: '5Y Rolling', years: 5 },
  ];

  // Index by YYYY-MM-DD for quick lookup and subsample monthly (~21 trading days) for speed & cleanliness
  return configs.map(({ label, years }) => {
    const days = Math.round(years * 365.25);
    const obsReturns: number[] = [];
    let beatCount = 0;
    let comparedCount = 0;

    for (let i = 0; i < fundSeries.length; i += 10) {
      const endPt = fundSeries[i];
      const endDt = parseIsoDateUTC(endPt.date);
      if (!endDt) continue;
      const startIso = formatIsoDateUTC(new Date(endDt.getTime() - days * MS_PER_DAY));
      const startPt = findNearestPointOnOrBefore(fundSeries.slice(0, i + 1), startIso, 15);
      if (!startPt) continue;
      const span = diffDaysUTC(startPt.date, endPt.date);
      if (!span || span < days - 20) continue;

      const fundRet = years === 1
        ? computeAbsoluteReturnPct(startPt.value, endPt.value)
        : computeCagrPct(startPt.value, endPt.value, span);
      if (fundRet === null) continue;
      obsReturns.push(fundRet);

      const bEnd = findNearestPointOnOrBefore(benchmarkSeries, endPt.date, 7);
      const bStart = findNearestPointOnOrBefore(benchmarkSeries, startPt.date, 7);
      if (bEnd && bStart) {
        const bSpan = diffDaysUTC(bStart.date, bEnd.date);
        if (bSpan && bSpan >= days - 30) {
          const bRet = years === 1
            ? computeAbsoluteReturnPct(bStart.value, bEnd.value)
            : computeCagrPct(bStart.value, bEnd.value, bSpan);
          if (bRet !== null) {
            comparedCount += 1;
            if (fundRet > bRet) beatCount += 1;
          }
        }
      }
    }

    if (obsReturns.length === 0) {
      return {
        horizonLabel: label,
        observations: 0,
        meanPct: null,
        medianPct: null,
        minPct: null,
        maxPct: null,
        pctPositive: null,
        pctBeatBenchmark: null,
      };
    }

    const sorted = [...obsReturns].sort((a, b) => a - b);
    const mean = obsReturns.reduce((s, v) => s + v, 0) / obsReturns.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const positiveCount = obsReturns.filter((r) => r > 0).length;

    return {
      horizonLabel: label,
      observations: obsReturns.length,
      meanPct: Number(mean.toFixed(2)),
      medianPct: Number(median.toFixed(2)),
      minPct: Number(sorted[0].toFixed(2)),
      maxPct: Number(sorted[sorted.length - 1].toFixed(2)),
      pctPositive: Number(((positiveCount / obsReturns.length) * 100).toFixed(1)),
      pctBeatBenchmark:
        comparedCount > 0 ? Number(((beatCount / comparedCount) * 100).toFixed(1)) : null,
    };
  });
}

export function alignDailyReturns(
  fundSeries: NavPoint[],
  benchmarkSeries: NavPoint[],
  lookbackDays = 365 * 3
): { dates: string[]; fundReturns: number[]; benchReturns: number[]; windowLabel: string } {
  if (fundSeries.length < 2) {
    return { dates: [], fundReturns: [], benchReturns: [], windowLabel: 'Insufficient history' };
  }
  const latestIso = fundSeries[fundSeries.length - 1].date;
  const latestMs = parseIsoDateUTC(latestIso)?.getTime() ?? Date.now();
  const cutoffMs = latestMs - lookbackDays * MS_PER_DAY;

  const filteredFund = fundSeries.filter((p) => {
    const ms = parseIsoDateUTC(p.date)?.getTime() ?? 0;
    return ms >= cutoffMs && p.value > 0;
  });
  if (filteredFund.length < 3) {
    return { dates: [], fundReturns: [], benchReturns: [], windowLabel: 'Insufficient history' };
  }

  const benchMap = new Map<string, number>();
  for (const b of benchmarkSeries) {
    if (b.value > 0) benchMap.set(b.date, b.value);
  }

  const dates: string[] = [];
  const fundReturns: number[] = [];
  const benchReturns: number[] = [];

  for (let i = 1; i < filteredFund.length; i += 1) {
    const prev = filteredFund[i - 1];
    const curr = filteredFund[i];
    const fr = (curr.value - prev.value) / prev.value;
    if (!Number.isFinite(fr)) continue;

    dates.push(curr.date);
    fundReturns.push(fr);

    const bCurr = benchMap.get(curr.date);
    const bPrev = benchMap.get(prev.date);
    if (bCurr && bPrev && bPrev > 0) {
      benchReturns.push((bCurr - bPrev) / bPrev);
    } else {
      benchReturns.push(Number.NaN);
    }
  }

  return {
    dates,
    fundReturns,
    benchReturns,
    windowLabel: `${filteredFund[0].date} to ${filteredFund[filteredFund.length - 1].date}`,
  };
}

export function computeMaxDrawdownAndRecovery(series: NavPoint[]): {
  maxDrawdownPct: number | null;
  peakDate: string | null;
  troughDate: string | null;
  recoveryDays: number | null;
  drawdownSeries: Array<{ date: string; drawdownPct: number }>;
} {
  if (series.length < 2) {
    return {
      maxDrawdownPct: null,
      peakDate: null,
      troughDate: null,
      recoveryDays: null,
      drawdownSeries: [],
    };
  }

  let peakVal = series[0].value;
  let peakDate = series[0].date;
  let maxDd = 0;
  let maxPeakDate: string | null = null;
  let maxTroughDate: string | null = null;
  let maxTroughIdx = -1;
  let peakAtMaxTrough = peakVal;
  const drawdownSeries: Array<{ date: string; drawdownPct: number }> = [];

  for (let i = 0; i < series.length; i += 1) {
    const pt = series[i];
    if (pt.value >= peakVal) {
      peakVal = pt.value;
      peakDate = pt.date;
    }
    const dd = peakVal > 0 ? ((pt.value - peakVal) / peakVal) * 100 : 0;
    drawdownSeries.push({ date: pt.date, drawdownPct: Number(dd.toFixed(2)) });

    if (dd < maxDd) {
      maxDd = dd;
      maxPeakDate = peakDate;
      maxTroughDate = pt.date;
      maxTroughIdx = i;
      peakAtMaxTrough = peakVal;
    }
  }

  let recoveryDays: number | null = null;
  if (maxTroughIdx >= 0 && maxTroughDate) {
    for (let j = maxTroughIdx + 1; j < series.length; j += 1) {
      if (series[j].value >= peakAtMaxTrough) {
        recoveryDays = diffDaysUTC(maxTroughDate, series[j].date);
        break;
      }
    }
  }

  return {
    maxDrawdownPct: maxDd < 0 ? Number(maxDd.toFixed(2)) : 0,
    peakDate: maxPeakDate,
    troughDate: maxTroughDate,
    recoveryDays,
    drawdownSeries,
  };
}

export function computeFundRiskMetrics(
  fundSeries: NavPoint[],
  benchmarkSeries: NavPoint[],
  riskFreeRateAnnualPct = 6.25
): MutualFundRiskMetrics {
  const { fundReturns, benchReturns, windowLabel } = alignDailyReturns(fundSeries, benchmarkSeries, 365 * 3);
  const dd = computeMaxDrawdownAndRecovery(fundSeries.slice(-756));

  if (fundReturns.length < 20) {
    return {
      volatilityPct: null,
      sharpeRatio: null,
      sortinoRatio: null,
      maxDrawdownPct: dd.maxDrawdownPct,
      maxDrawdownPeakDate: dd.peakDate,
      maxDrawdownTroughDate: dd.troughDate,
      recoveryDays: dd.recoveryDays,
      beta: null,
      alphaPct: null,
      rSquared: null,
      informationRatio: null,
      trackingErrorPct: null,
      upsideCapturePct: null,
      downsideCapturePct: null,
      riskFreeRateUsedPct: riskFreeRateAnnualPct,
      observationCount: fundReturns.length,
      windowLabel,
    };
  }

  const tradingDays = 252;
  const meanDaily = fundReturns.reduce((s, r) => s + r, 0) / fundReturns.length;
  const variance =
    fundReturns.reduce((s, r) => s + Math.pow(r - meanDaily, 2), 0) / (fundReturns.length - 1);
  const dailyStd = Math.sqrt(variance);
  const volatilityPct = dailyStd * Math.sqrt(tradingDays) * 100;

  const rfDaily = riskFreeRateAnnualPct / 100 / tradingDays;
  const annReturn = meanDaily * tradingDays;
  const sharpeRatio =
    volatilityPct > 0 ? (annReturn - riskFreeRateAnnualPct / 100) / (volatilityPct / 100) : null;

  const downsideSq = fundReturns.reduce((s, r) => {
    const diff = r - rfDaily;
    return diff < 0 ? s + diff * diff : s;
  }, 0);
  const downsideDevAnn = Math.sqrt(downsideSq / fundReturns.length) * Math.sqrt(tradingDays);
  const sortinoRatio =
    downsideDevAnn > 0 ? (annReturn - riskFreeRateAnnualPct / 100) / downsideDevAnn : null;

  // Aligned benchmark stats
  const pairedFund: number[] = [];
  const pairedBench: number[] = [];
  for (let i = 0; i < fundReturns.length; i += 1) {
    if (Number.isFinite(benchReturns[i])) {
      pairedFund.push(fundReturns[i]);
      pairedBench.push(benchReturns[i]);
    }
  }

  let beta: number | null = null;
  let alphaPct: number | null = null;
  let rSquared: number | null = null;
  let trackingErrorPct: number | null = null;
  let informationRatio: number | null = null;
  let upsideCapturePct: number | null = null;
  let downsideCapturePct: number | null = null;

  if (pairedFund.length >= 20) {
    const n = pairedFund.length;
    const meanF = pairedFund.reduce((s, x) => s + x, 0) / n;
    const meanB = pairedBench.reduce((s, x) => s + x, 0) / n;
    let cov = 0;
    let varB = 0;
    let varF = 0;
    for (let i = 0; i < n; i += 1) {
      const df = pairedFund[i] - meanF;
      const db = pairedBench[i] - meanB;
      cov += df * db;
      varB += db * db;
      varF += df * df;
    }
    if (varB > 0 && varF > 0) {
      beta = cov / varB;
      const corr = cov / Math.sqrt(varB * varF);
      rSquared = corr * corr;
      const annF = meanF * tradingDays;
      const annB = meanB * tradingDays;
      const rf = riskFreeRateAnnualPct / 100;
      alphaPct = (annF - (rf + beta * (annB - rf))) * 100;

      const activeReturns = pairedFund.map((f, i) => f - pairedBench[i]);
      const meanActive = activeReturns.reduce((s, x) => s + x, 0) / n;
      const varActive =
        activeReturns.reduce((s, x) => s + Math.pow(x - meanActive, 2), 0) / (n - 1);
      const te = Math.sqrt(varActive) * Math.sqrt(tradingDays) * 100;
      trackingErrorPct = te;
      informationRatio = te > 0 ? ((annF - annB) * 100) / te : null;
    }

    // Upside / Downside capture ratios
    let upF = 1;
    let upB = 1;
    let upCount = 0;
    let dnF = 1;
    let dnB = 1;
    let dnCount = 0;
    for (let i = 0; i < n; i += 1) {
      if (pairedBench[i] > 0) {
        upF *= 1 + pairedFund[i];
        upB *= 1 + pairedBench[i];
        upCount += 1;
      } else if (pairedBench[i] < 0) {
        dnF *= 1 + pairedFund[i];
        dnB *= 1 + pairedBench[i];
        dnCount += 1;
      }
    }
    if (upCount >= 10 && upB - 1 !== 0) {
      upsideCapturePct = ((upF - 1) / (upB - 1)) * 100;
    }
    if (dnCount >= 10 && dnB - 1 !== 0) {
      downsideCapturePct = ((dnF - 1) / (dnB - 1)) * 100;
    }
  }

  return {
    volatilityPct: Number(volatilityPct.toFixed(2)),
    sharpeRatio: sharpeRatio !== null ? Number(sharpeRatio.toFixed(2)) : null,
    sortinoRatio: sortinoRatio !== null ? Number(sortinoRatio.toFixed(2)) : null,
    maxDrawdownPct: dd.maxDrawdownPct,
    maxDrawdownPeakDate: dd.peakDate,
    maxDrawdownTroughDate: dd.troughDate,
    recoveryDays: dd.recoveryDays,
    beta: beta !== null ? Number(beta.toFixed(2)) : null,
    alphaPct: alphaPct !== null ? Number(alphaPct.toFixed(2)) : null,
    rSquared: rSquared !== null ? Number(rSquared.toFixed(2)) : null,
    informationRatio: informationRatio !== null ? Number(informationRatio.toFixed(2)) : null,
    trackingErrorPct: trackingErrorPct !== null ? Number(trackingErrorPct.toFixed(2)) : null,
    upsideCapturePct: upsideCapturePct !== null ? Number(upsideCapturePct.toFixed(1)) : null,
    downsideCapturePct: downsideCapturePct !== null ? Number(downsideCapturePct.toFixed(1)) : null,
    riskFreeRateUsedPct: riskFreeRateAnnualPct,
    observationCount: fundReturns.length,
    windowLabel,
  };
}

export function computeCorrelationBetweenSeries(seriesA: NavPoint[], seriesB: NavPoint[]): number | null {
  const mapB = new Map<string, number>();
  for (const pt of seriesB) {
    if (pt.value > 0) mapB.set(pt.date, pt.value);
  }
  const retA: number[] = [];
  const retB: number[] = [];
  for (let i = 1; i < seriesA.length; i += 1) {
    const prevA = seriesA[i - 1];
    const currA = seriesA[i];
    const bCurr = mapB.get(currA.date);
    const bPrev = mapB.get(prevA.date);
    if (prevA.value > 0 && currA.value > 0 && bCurr && bPrev && bPrev > 0) {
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
  return Number((cov / Math.sqrt(vA * vB)).toFixed(2));
}

export function computePortfolioOverlapPct(
  holdingsA: MutualFundHoldingEntry[],
  holdingsB: MutualFundHoldingEntry[]
): number | null {
  if (holdingsA.length === 0 || holdingsB.length === 0) return null;
  const mapA = new Map<string, number>();
  for (const h of holdingsA) {
    const key = (h.isin || h.symbol || h.instrumentName).trim().toUpperCase();
    mapA.set(key, (mapA.get(key) ?? 0) + h.weightPct);
  }
  let overlap = 0;
  for (const h of holdingsB) {
    const key = (h.isin || h.symbol || h.instrumentName).trim().toUpperCase();
    const wA = mapA.get(key);
    if (wA !== undefined) {
      overlap += Math.min(wA, h.weightPct);
    }
  }
  return Number(overlap.toFixed(2));
}

export function computePremiumDiscountPct(marketPrice: number | null, nav: number | null): number | null {
  if (marketPrice === null || nav === null || !Number.isFinite(marketPrice) || !Number.isFinite(nav) || nav <= 0) {
    return null;
  }
  return Number((((marketPrice - nav) / nav) * 100).toFixed(2));
}

// ============================================================================
// FIXED INCOME & BOND VALUATION ENGINE
// ============================================================================

export function yearFraction(fromIso: string, toIso: string, convention: DayCountConvention = 'ACT/365'): number {
  const a = parseIsoDateUTC(fromIso);
  const b = parseIsoDateUTC(toIso);
  if (!a || !b) return 0;
  if (b.getTime() <= a.getTime()) return 0;

  if (convention === '30/360') {
    const y1 = a.getUTCFullYear();
    const m1 = a.getUTCMonth() + 1;
    const d1 = Math.min(a.getUTCDate(), 30);
    const y2 = b.getUTCFullYear();
    const m2 = b.getUTCMonth() + 1;
    const d2 = d1 === 30 ? Math.min(b.getUTCDate(), 30) : b.getUTCDate();
    return ((y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1)) / 360;
  }
  const days = (b.getTime() - a.getTime()) / MS_PER_DAY;
  return days / (convention === 'ACT/ACT' ? 365.25 : 365);
}

export function addMonthsIso(iso: string, months: number): string {
  const dt = parseIsoDateUTC(iso);
  if (!dt) return iso;
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth();
  const d = dt.getUTCDate();
  const target = new Date(Date.UTC(y, m + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return formatIsoDateUTC(target);
}

export function generateBondCashFlows(params: {
  settlementDate: string;
  maturityDate: string;
  faceValue: number;
  couponRatePct: number;
  frequency: CouponFrequency;
  dayCount?: DayCountConvention;
}): { cashFlows: DebtCashFlow[]; prevCouponDate: string | null; nextCouponDate: string | null } {
  const { settlementDate, maturityDate, faceValue, couponRatePct, frequency, dayCount = 'ACT/365' } = params;
  const setDt = parseIsoDateUTC(settlementDate);
  const matDt = parseIsoDateUTC(maturityDate);
  if (!setDt || !matDt || matDt.getTime() <= setDt.getTime()) {
    return { cashFlows: [], prevCouponDate: null, nextCouponDate: null };
  }

  // Zero-coupon or Treasury Bill
  if (frequency === 0 || couponRatePct <= 0) {
    const t = yearFraction(settlementDate, maturityDate, dayCount);
    return {
      cashFlows: [
        {
          date: maturityDate,
          label: 'Maturity Redemption',
          couponAmount: 0,
          principalAmount: faceValue,
          totalCashFlow: faceValue,
          yearFraction: Number(t.toFixed(4)),
        },
      ],
      prevCouponDate: null,
      nextCouponDate: maturityDate,
    };
  }

  const stepMonths = Math.round(12 / frequency);
  const couponDatesDesc: string[] = [];
  let cursor = maturityDate;
  let guard = 0;
  while (guard < 400) {
    couponDatesDesc.push(cursor);
    const prev = addMonthsIso(cursor, -stepMonths);
    const prevDt = parseIsoDateUTC(prev);
    if (!prevDt || prevDt.getTime() <= setDt.getTime()) {
      couponDatesDesc.push(prev);
      break;
    }
    cursor = prev;
    guard += 1;
  }

  const ordered = couponDatesDesc.reverse();
  const prevCouponDate = ordered[0] ?? null;
  const futureDates = ordered.filter((d) => {
    const dt = parseIsoDateUTC(d);
    return dt !== null && dt.getTime() > setDt.getTime();
  });

  const perPeriodCoupon = (faceValue * (couponRatePct / 100)) / frequency;
  const cashFlows: DebtCashFlow[] = futureDates.map((d, idx) => {
    const isMat = idx === futureDates.length - 1;
    const principalAmount = isMat ? faceValue : 0;
    const couponAmount = Number(perPeriodCoupon.toFixed(4));
    const totalCashFlow = Number((couponAmount + principalAmount).toFixed(4));
    return {
      date: d,
      label: isMat ? 'Final Coupon + Principal' : `Coupon #${idx + 1}`,
      couponAmount,
      principalAmount,
      totalCashFlow,
      yearFraction: Number(yearFraction(settlementDate, d, dayCount).toFixed(4)),
    };
  });

  return {
    cashFlows,
    prevCouponDate,
    nextCouponDate: futureDates[0] ?? null,
  };
}

export function computeAccruedInterest(params: {
  settlementDate: string;
  prevCouponDate: string | null;
  nextCouponDate: string | null;
  faceValue: number;
  couponRatePct: number;
  frequency: CouponFrequency;
  dayCount?: DayCountConvention;
}): number {
  const { settlementDate, prevCouponDate, nextCouponDate, faceValue, couponRatePct, frequency, dayCount = 'ACT/365' } = params;
  if (frequency === 0 || couponRatePct <= 0 || !prevCouponDate || !nextCouponDate) return 0;

  const totalPeriodDays = diffDaysUTC(prevCouponDate, nextCouponDate);
  const accruedDays = diffDaysUTC(prevCouponDate, settlementDate);
  if (!totalPeriodDays || totalPeriodDays <= 0 || accruedDays === null || accruedDays <= 0) {
    return 0;
  }

  const perPeriodCoupon = (faceValue * (couponRatePct / 100)) / frequency;
  if (dayCount === '30/360') {
    const periodFrac = yearFraction(prevCouponDate, nextCouponDate, '30/360');
    const accFrac = yearFraction(prevCouponDate, settlementDate, '30/360');
    return periodFrac > 0 ? Number((perPeriodCoupon * (accFrac / periodFrac)).toFixed(4)) : 0;
  }

  return Number((perPeriodCoupon * Math.min(1, accruedDays / totalPeriodDays)).toFixed(4));
}

export function priceFromYtm(
  cashFlows: DebtCashFlow[],
  ytmPct: number,
  frequency: CouponFrequency
): number {
  const y = ytmPct / 100;
  const compounding = frequency === 0 ? 1 : frequency;
  let pv = 0;
  for (const cf of cashFlows) {
    const df = Math.pow(1 + y / compounding, cf.yearFraction * compounding);
    pv += cf.totalCashFlow / df;
  }
  return pv;
}

/**
 * Solves exact Yield-to-Maturity (YTM %) from Dirty Price & Cash Flows
 * using Newton-Raphson with bracketed bisection fallback.
 */
export function solveExactYtmPct(
  cashFlows: DebtCashFlow[],
  dirtyPrice: number,
  frequency: CouponFrequency
): number | null {
  if (cashFlows.length === 0 || !Number.isFinite(dirtyPrice) || dirtyPrice <= 0) return null;

  // For zero-coupon single cashflow, closed-form solution when compounding annual
  if (cashFlows.length === 1 && cashFlows[0].couponAmount === 0) {
    const cf = cashFlows[0];
    if (cf.yearFraction <= 0) return null;
    const y = Math.pow(cf.totalCashFlow / dirtyPrice, 1 / cf.yearFraction) - 1;
    return Number.isFinite(y) ? Number((y * 100).toFixed(4)) : null;
  }

  const f = (yPct: number) => priceFromYtm(cashFlows, yPct, frequency) - dirtyPrice;

  // Try Newton-Raphson first
  let guess = 7.0;
  for (let iter = 0; iter < 40; iter += 1) {
    const val = f(guess);
    if (Math.abs(val) < 1e-6) return Number(guess.toFixed(4));
    const eps = 1e-4;
    const deriv = (f(guess + eps) - f(guess - eps)) / (2 * eps);
    if (Math.abs(deriv) < 1e-9) break;
    const next = guess - val / deriv;
    if (!Number.isFinite(next) || next < -50 || next > 200) break;
    guess = next;
  }

  // Robust Bisection Fallback (-10% to +100%)
  let lo = -10;
  let hi = 100;
  let fLo = f(lo);
  let fHi = f(hi);
  if (fLo * fHi > 0) return null;

  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    const fMid = f(mid);
    if (Math.abs(fMid) < 1e-6 || Math.abs(hi - lo) < 1e-6) {
      return Number(mid.toFixed(4));
    }
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return Number(((lo + hi) / 2).toFixed(4));
}

export function computeBondDurationAndConvexity(
  cashFlows: DebtCashFlow[],
  ytmPct: number,
  frequency: CouponFrequency
): { macaulayDuration: number | null; modifiedDuration: number | null; convexity: number | null; dv01Per100: number | null } {
  if (cashFlows.length === 0 || !Number.isFinite(ytmPct)) {
    return { macaulayDuration: null, modifiedDuration: null, convexity: null, dv01Per100: null };
  }
  const y = ytmPct / 100;
  const k = frequency === 0 ? 1 : frequency;
  let dirtyPrice = 0;
  let weightedTime = 0;
  let convSum = 0;

  for (const cf of cashFlows) {
    const t = cf.yearFraction;
    const nPeriods = t * k;
    const pv = cf.totalCashFlow / Math.pow(1 + y / k, nPeriods);
    dirtyPrice += pv;
    weightedTime += t * pv;
    convSum += (pv * t * (t + 1 / k)) / Math.pow(1 + y / k, 2);
  }

  if (dirtyPrice <= 0) {
    return { macaulayDuration: null, modifiedDuration: null, convexity: null, dv01Per100: null };
  }

  const macaulayDuration = weightedTime / dirtyPrice;
  const modifiedDuration = macaulayDuration / (1 + y / k);
  const convexity = convSum / dirtyPrice;
  const dv01Per100 = (modifiedDuration * dirtyPrice * 0.0001);

  return {
    macaulayDuration: Number(macaulayDuration.toFixed(3)),
    modifiedDuration: Number(modifiedDuration.toFixed(3)),
    convexity: Number(convexity.toFixed(2)),
    dv01Per100: Number(dv01Per100.toFixed(4)),
  };
}

export function evaluateDebtSecurity(params: {
  settlementDate: string;
  maturityDate: string | null;
  faceValue: number;
  couponRatePct: number | null;
  frequency: CouponFrequency;
  cleanPriceInput?: number | null;
  targetYtmPctInput?: number | null;
  benchmarkTenorYieldPct?: number | null;
  dayCount?: DayCountConvention;
  priceStatus?: DebtValuationMetrics['priceProvenanceStatus'];
}): {
  valuation: DebtValuationMetrics;
  cashFlows: DebtCashFlow[];
  scenarios: DebtYieldShockScenario[];
} {
  const {
    settlementDate,
    maturityDate,
    faceValue,
    couponRatePct,
    frequency,
    cleanPriceInput = null,
    targetYtmPctInput = null,
    benchmarkTenorYieldPct = null,
    dayCount = 'ACT/365',
    priceStatus = 'UNAVAILABLE',
  } = params;

  const coupon = couponRatePct ?? 0;
  if (!maturityDate) {
    return {
      valuation: {
        settlementDate,
        faceValue,
        cleanPrice: cleanPriceInput,
        accruedInterest: null,
        dirtyPrice: null,
        ytmPct: targetYtmPctInput,
        currentYieldPct: cleanPriceInput && cleanPriceInput > 0 && coupon > 0 ? Number((((coupon / 100) * faceValue) / cleanPriceInput * 100).toFixed(2)) : null,
        ytcPct: null,
        ytpPct: null,
        macaulayDurationYears: null,
        modifiedDurationYears: null,
        dv01Per100: null,
        convexity: null,
        benchmarkTenorYieldPct,
        creditSpreadBps: null,
        dayCountConvention: dayCount,
        priceProvenanceStatus: priceStatus,
        valuationMethodNote: 'Maturity date is unavailable; discounted cash-flow valuation cannot be computed.',
      },
      cashFlows: [],
      scenarios: [],
    };
  }

  const { cashFlows, prevCouponDate, nextCouponDate } = generateBondCashFlows({
    settlementDate,
    maturityDate,
    faceValue,
    couponRatePct: coupon,
    frequency,
    dayCount,
  });

  const accruedInterest = computeAccruedInterest({
    settlementDate,
    prevCouponDate,
    nextCouponDate,
    faceValue,
    couponRatePct: coupon,
    frequency,
    dayCount,
  });

  let cleanPrice = cleanPriceInput;
  let dirtyPrice = cleanPrice !== null ? Number((cleanPrice + accruedInterest).toFixed(4)) : null;
  let ytmPct: number | null = targetYtmPctInput;
  let resolvedStatus = priceStatus;

  if (dirtyPrice !== null && cashFlows.length > 0) {
    ytmPct = solveExactYtmPct(cashFlows, dirtyPrice, frequency);
    resolvedStatus = priceStatus === 'UNAVAILABLE' ? 'CALCULATED' : priceStatus;
  } else if (ytmPct !== null && cashFlows.length > 0) {
    dirtyPrice = Number(priceFromYtm(cashFlows, ytmPct, frequency).toFixed(4));
    cleanPrice = Number((dirtyPrice - accruedInterest).toFixed(4));
    resolvedStatus = priceStatus === 'UNAVAILABLE' ? 'ESTIMATED' : priceStatus;
  }

  const currentYieldPct =
    cleanPrice !== null && cleanPrice > 0 && coupon > 0
      ? Number((((coupon / 100) * faceValue) / cleanPrice * 100).toFixed(2))
      : null;

  const risk =
    ytmPct !== null && cashFlows.length > 0
      ? computeBondDurationAndConvexity(cashFlows, ytmPct, frequency)
      : { macaulayDuration: null, modifiedDuration: null, convexity: null, dv01Per100: null };

  const creditSpreadBps =
    ytmPct !== null && benchmarkTenorYieldPct !== null
      ? Math.round((ytmPct - benchmarkTenorYieldPct) * 100)
      : null;

  const scenarios: DebtYieldShockScenario[] = [];
  if (ytmPct !== null && dirtyPrice !== null && dirtyPrice > 0 && cashFlows.length > 0) {
    for (const shockBps of [-100, -50, -25, 25, 50, 100]) {
      const shockedYield = Math.max(0.01, ytmPct + shockBps / 100);
      const estDirty = priceFromYtm(cashFlows, shockedYield, frequency);
      const estClean = estDirty - accruedInterest;
      const changeAbs = estDirty - dirtyPrice;
      const changePct = (changeAbs / dirtyPrice) * 100;
      scenarios.push({
        shockBps,
        label: `${shockBps > 0 ? '+' : ''}${shockBps} bps`,
        newYieldPct: Number(shockedYield.toFixed(2)),
        estimatedDirtyPrice: Number(estDirty.toFixed(2)),
        estimatedCleanPrice: Number(estClean.toFixed(2)),
        priceChangeAbs: Number(changeAbs.toFixed(2)),
        priceChangePct: Number(changePct.toFixed(2)),
        status: 'ESTIMATED',
      });
    }
  }

  return {
    valuation: {
      settlementDate,
      faceValue,
      cleanPrice: cleanPrice !== null ? Number(cleanPrice.toFixed(2)) : null,
      accruedInterest: Number(accruedInterest.toFixed(2)),
      dirtyPrice: dirtyPrice !== null ? Number(dirtyPrice.toFixed(2)) : null,
      ytmPct: ytmPct !== null ? Number(ytmPct.toFixed(2)) : null,
      currentYieldPct,
      ytcPct: null,
      ytpPct: null,
      macaulayDurationYears: risk.macaulayDuration,
      modifiedDurationYears: risk.modifiedDuration,
      dv01Per100: risk.dv01Per100,
      convexity: risk.convexity,
      benchmarkTenorYieldPct,
      creditSpreadBps,
      dayCountConvention: dayCount,
      priceProvenanceStatus: resolvedStatus,
      valuationMethodNote:
        cleanPriceInput !== null
          ? 'Exact discounted cash-flow YTM solved via Newton-Raphson from provided clean price + accrued interest.'
          : ytmPct !== null
            ? 'Modelled theoretical price discounted from benchmark/reference yield curve; no live OTC trade print assumed.'
            : 'No verified OTC market price available.',
    },
    cashFlows,
    scenarios,
  };
}

export function computeFixedIncomePortfolioAnalytics(
  holdings: FixedIncomeResearchHoldingInput[],
  settlementDate = new Date().toISOString().slice(0, 10)
): FixedIncomePortfolioAnalyticsResult {
  if (holdings.length === 0) {
    return {
      holdingsCount: 0,
      totalFaceValue: 0,
      totalMarketValue: 0,
      weightedAvgYtmPct: null,
      weightedAvgCouponPct: null,
      weightedAvgMaturityYears: null,
      portfolioModifiedDuration: null,
      portfolioConvexity: null,
      portfolioDv01: null,
      maturityLadder: [],
      ratingBreakdown: [],
      issuerConcentration: [],
      scheduledCashFlows: [],
      stressScenarios: [],
      evaluatedHoldings: [],
    };
  }

  let totalFaceValue = 0;
  let totalMarketValue = 0;
  let weightedYtmSum = 0;
  let weightedCouponSum = 0;
  let weightedMatSum = 0;
  let weightedModDurSum = 0;
  let weightedConvSum = 0;
  let totalDv01 = 0;

  const ladderBuckets = new Map<string, number>([
    ['< 1 Year', 0],
    ['1 – 3 Years', 0],
    ['3 – 5 Years', 0],
    ['5 – 10 Years', 0],
    ['10+ Years', 0],
  ]);
  const ratingMap = new Map<string, number>();
  const issuerMap = new Map<string, number>();
  const quarterCfMap = new Map<string, { coupon: number; principal: number }>();

  const evaluatedHoldings: FixedIncomePortfolioAnalyticsResult['evaluatedHoldings'] = [];

  for (const h of holdings) {
    const faceAmt = h.quantityUnits * h.faceValue;
    const marketValue = faceAmt * (h.cleanPricePer100 / 100);
    const remYears = yearFraction(settlementDate, h.maturityDate, 'ACT/365');
    const evalRes = evaluateDebtSecurity({
      settlementDate,
      maturityDate: h.maturityDate,
      faceValue: 100,
      couponRatePct: h.couponRatePct,
      frequency: h.couponFrequency,
      cleanPriceInput: h.cleanPricePer100,
      targetYtmPctInput: h.ytmPct,
    });

    const modDur = evalRes.valuation.modifiedDurationYears ?? remYears;
    const conv = evalRes.valuation.convexity ?? 0;
    const ytmUsed = evalRes.valuation.ytmPct ?? h.ytmPct;

    totalFaceValue += faceAmt;
    totalMarketValue += marketValue;
    weightedYtmSum += marketValue * ytmUsed;
    weightedCouponSum += marketValue * h.couponRatePct;
    weightedMatSum += marketValue * remYears;
    weightedModDurSum += marketValue * modDur;
    weightedConvSum += marketValue * conv;
    totalDv01 += marketValue * modDur * 0.0001;

    const bucket =
      remYears < 1
        ? '< 1 Year'
        : remYears < 3
          ? '1 – 3 Years'
          : remYears < 5
            ? '3 – 5 Years'
            : remYears < 10
              ? '5 – 10 Years'
              : '10+ Years';
    ladderBuckets.set(bucket, (ladderBuckets.get(bucket) ?? 0) + marketValue);
    ratingMap.set(h.creditRating || 'Unrated', (ratingMap.get(h.creditRating || 'Unrated') ?? 0) + marketValue);
    issuerMap.set(h.issuerName, (issuerMap.get(h.issuerName) ?? 0) + marketValue);

    const scale = faceAmt / 100;
    for (const cf of evalRes.cashFlows.slice(0, 24)) {
      const yr = Number(cf.date.slice(0, 4));
      const q = Math.ceil(Number(cf.date.slice(5, 7)) / 3);
      const qKey = `${yr} Q${q}`;
      const existing = quarterCfMap.get(qKey) ?? { coupon: 0, principal: 0 };
      existing.coupon += cf.couponAmount * scale;
      existing.principal += cf.principalAmount * scale;
      quarterCfMap.set(qKey, existing);
    }

    evaluatedHoldings.push({
      ...h,
      marketValue: Number(marketValue.toFixed(2)),
      weightPct: 0,
      modifiedDuration: evalRes.valuation.modifiedDurationYears,
      remainingYears: Number(remYears.toFixed(2)),
    });
  }

  for (const row of evaluatedHoldings) {
    row.weightPct = totalMarketValue > 0 ? Number(((row.marketValue / totalMarketValue) * 100).toFixed(2)) : 0;
  }

  const portModDur = totalMarketValue > 0 ? weightedModDurSum / totalMarketValue : 0;
  const portConv = totalMarketValue > 0 ? weightedConvSum / totalMarketValue : 0;

  const stressScenarios = [-100, -50, -25, 25, 50, 100].map((bps) => {
    const dy = bps / 10000;
    const pctChange = (-portModDur * dy + 0.5 * portConv * dy * dy) * 100;
    return {
      shockBps: bps,
      label: `${bps > 0 ? '+' : ''}${bps} bps`,
      estimatedValueChange: Number(((totalMarketValue * pctChange) / 100).toFixed(2)),
      estimatedReturnPct: Number(pctChange.toFixed(2)),
    };
  });

  return {
    holdingsCount: holdings.length,
    totalFaceValue: Number(totalFaceValue.toFixed(2)),
    totalMarketValue: Number(totalMarketValue.toFixed(2)),
    weightedAvgYtmPct: totalMarketValue > 0 ? Number((weightedYtmSum / totalMarketValue).toFixed(2)) : null,
    weightedAvgCouponPct: totalMarketValue > 0 ? Number((weightedCouponSum / totalMarketValue).toFixed(2)) : null,
    weightedAvgMaturityYears: totalMarketValue > 0 ? Number((weightedMatSum / totalMarketValue).toFixed(2)) : null,
    portfolioModifiedDuration: totalMarketValue > 0 ? Number(portModDur.toFixed(2)) : null,
    portfolioConvexity: totalMarketValue > 0 ? Number(portConv.toFixed(2)) : null,
    portfolioDv01: totalMarketValue > 0 ? Number(totalDv01.toFixed(2)) : null,
    maturityLadder: Array.from(ladderBuckets.entries()).map(([bucket, mv]) => ({
      bucket,
      marketValue: Number(mv.toFixed(2)),
      weightPct: totalMarketValue > 0 ? Number(((mv / totalMarketValue) * 100).toFixed(1)) : 0,
    })),
    ratingBreakdown: Array.from(ratingMap.entries())
      .map(([rating, mv]) => ({
        rating,
        marketValue: Number(mv.toFixed(2)),
        weightPct: totalMarketValue > 0 ? Number(((mv / totalMarketValue) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.marketValue - a.marketValue),
    issuerConcentration: Array.from(issuerMap.entries())
      .map(([issuerName, mv]) => ({
        issuerName,
        marketValue: Number(mv.toFixed(2)),
        weightPct: totalMarketValue > 0 ? Number(((mv / totalMarketValue) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.marketValue - a.marketValue),
    scheduledCashFlows: Array.from(quarterCfMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 12)
      .map(([quarter, v]) => ({
        quarter,
        couponAmount: Number(v.coupon.toFixed(2)),
        principalAmount: Number(v.principal.toFixed(2)),
        totalAmount: Number((v.coupon + v.principal).toFixed(2)),
      })),
    stressScenarios,
    evaluatedHoldings,
  };
}
