import type { IndianIndexConstituentItem } from '../types/global';

export interface OhlcSeriesPoint {
  time: string;
  close: number;
  open?: number;
  high?: number;
  low?: number;
}

export interface SeriesRiskStats {
  ytdReturnPct: number | null;
  currentDrawdownPct: number | null;
  maxDrawdownPct: number | null;
  annualizedVolPct: number | null;
  periodReturnPct: number | null;
  observations: number;
  startDate: string | null;
  endDate: string | null;
  hasOhlc: boolean;
}

function isIsoDateLike(t: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(t);
}

function toDisplayDate(t: string): string {
  if (isIsoDateLike(t)) return t.slice(0, 10);
  if (/^\d+$/.test(t)) {
    const ms = Number(t) * 1000;
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }
  return t;
}

export function computeSeriesRiskStats(points: OhlcSeriesPoint[]): SeriesRiskStats {
  const valid = points.filter((p) => Number.isFinite(p.close) && p.close > 0);
  if (valid.length === 0) {
    return {
      ytdReturnPct: null,
      currentDrawdownPct: null,
      maxDrawdownPct: null,
      annualizedVolPct: null,
      periodReturnPct: null,
      observations: 0,
      startDate: null,
      endDate: null,
      hasOhlc: false,
    };
  }

  const first = valid[0];
  const last = valid[valid.length - 1];
  const periodReturnPct =
    valid.length >= 2 && first.close > 0
      ? ((last.close - first.close) / first.close) * 100
      : null;

  // Peak-to-trough max drawdown and current drawdown from peak
  let peak = valid[0].close;
  let maxDd = 0;
  for (const pt of valid) {
    if (pt.close > peak) peak = pt.close;
    const dd = peak > 0 ? ((pt.close - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;
  }
  const currentDrawdownPct = peak > 0 ? ((last.close - peak) / peak) * 100 : null;

  // YTD return: require an observation in the prior calendar year or first Jan trading day
  const endDateStr = toDisplayDate(last.time);
  const currentYear = endDateStr.slice(0, 4);
  let ytdReturnPct: number | null = null;
  if (/^\d{4}$/.test(currentYear)) {
    const prevYearPts = valid.filter((p) => toDisplayDate(p.time).slice(0, 4) < currentYear);
    if (prevYearPts.length > 0) {
      const prevYearClose = prevYearPts[prevYearPts.length - 1].close;
      if (prevYearClose > 0) {
        ytdReturnPct = ((last.close - prevYearClose) / prevYearClose) * 100;
      }
    }
  }

  // Annualized volatility only when observations are daily-like (>= 20 points, distinct dates)
  let annualizedVolPct: number | null = null;
  const distinctDays = new Set(valid.map((p) => toDisplayDate(p.time)));
  if (valid.length >= 20 && distinctDays.size >= 15) {
    const rets: number[] = [];
    for (let i = 1; i < valid.length; i++) {
      const prev = valid[i - 1].close;
      const cur = valid[i].close;
      if (prev > 0 && cur > 0) {
        rets.push(Math.log(cur / prev));
      }
    }
    if (rets.length >= 15) {
      const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
      const variance =
        rets.reduce((sum, r) => sum + (r - mean) * (r - mean), 0) / (rets.length - 1);
      if (Number.isFinite(variance) && variance >= 0) {
        annualizedVolPct = Math.sqrt(variance) * Math.sqrt(252) * 100;
      }
    }
  }

  const hasOhlc =
    valid.length >= 2 &&
    valid.every(
      (p) =>
        p.open !== undefined &&
        p.high !== undefined &&
        p.low !== undefined &&
        Number.isFinite(p.open) &&
        Number.isFinite(p.high) &&
        Number.isFinite(p.low)
    );

  return {
    ytdReturnPct,
    currentDrawdownPct: valid.length >= 2 ? currentDrawdownPct : null,
    maxDrawdownPct: valid.length >= 2 ? maxDd : null,
    annualizedVolPct,
    periodReturnPct,
    observations: valid.length,
    startDate: toDisplayDate(first.time),
    endDate: endDateStr,
    hasOhlc,
  };
}

export function normalizeToBase100(
  points: OhlcSeriesPoint[]
): Array<{ time: string; value: number }> {
  const valid = points.filter((p) => Number.isFinite(p.close) && p.close > 0);
  if (valid.length === 0) return [];
  const base = valid[0].close;
  if (base <= 0) return [];
  return valid.map((p) => ({
    time: p.time,
    value: Number(((p.close / base) * 100).toFixed(2)),
  }));
}

export function computePairwiseCorrelation(
  pointsA: OhlcSeriesPoint[],
  pointsB: OhlcSeriesPoint[]
): number | null {
  const mapA = new Map<string, number>();
  for (const p of pointsA) {
    if (Number.isFinite(p.close) && p.close > 0) {
      mapA.set(toDisplayDate(p.time), p.close);
    }
  }
  const mapB = new Map<string, number>();
  for (const p of pointsB) {
    if (Number.isFinite(p.close) && p.close > 0) {
      mapB.set(toDisplayDate(p.time), p.close);
    }
  }

  const commonDates = Array.from(mapA.keys())
    .filter((d) => mapB.has(d))
    .sort();
  if (commonDates.length < 16) return null;

  const retA: number[] = [];
  const retB: number[] = [];
  for (let i = 1; i < commonDates.length; i++) {
    const a0 = mapA.get(commonDates[i - 1])!;
    const a1 = mapA.get(commonDates[i])!;
    const b0 = mapB.get(commonDates[i - 1])!;
    const b1 = mapB.get(commonDates[i])!;
    if (a0 > 0 && a1 > 0 && b0 > 0 && b1 > 0) {
      retA.push(Math.log(a1 / a0));
      retB.push(Math.log(b1 / b0));
    }
  }
  if (retA.length < 15) return null;

  const meanA = retA.reduce((s, v) => s + v, 0) / retA.length;
  const meanB = retB.reduce((s, v) => s + v, 0) / retB.length;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < retA.length; i++) {
    const da = retA[i] - meanA;
    const db = retB[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  if (!Number.isFinite(denom) || denom <= 0) return null;
  return num / denom;
}

export interface ConstituentBreadth {
  total: number;
  advances: number;
  declines: number;
  unchanged: number;
  noPriceData: number;
  hasOfficialWeights: boolean;
  top5WeightPct: number | null;
  top10WeightPct: number | null;
  industryCounts: Array<{ name: string; count: number; pct: number }>;
}

export function computeConstituentBreadth(
  constituents: IndianIndexConstituentItem[]
): ConstituentBreadth {
  let advances = 0;
  let declines = 0;
  let unchanged = 0;
  let noPriceData = 0;

  const industryMap = new Map<string, number>();
  const validWeights: number[] = [];

  for (const c of constituents) {
    if (c.changePercent === null || !Number.isFinite(c.changePercent)) {
      noPriceData++;
    } else if (c.changePercent > 0.0001) {
      advances++;
    } else if (c.changePercent < -0.0001) {
      declines++;
    } else {
      unchanged++;
    }

    const ind = (c.industry || 'Unclassified').trim() || 'Unclassified';
    industryMap.set(ind, (industryMap.get(ind) ?? 0) + 1);

    if (c.weightPct !== null && Number.isFinite(c.weightPct) && c.weightPct >= 0) {
      validWeights.push(c.weightPct);
    }
  }

  const hasOfficialWeights = validWeights.length > 0 && validWeights.length === constituents.length;
  let top5WeightPct: number | null = null;
  let top10WeightPct: number | null = null;
  if (hasOfficialWeights) {
    const sorted = [...validWeights].sort((a, b) => b - a);
    top5WeightPct = sorted.slice(0, 5).reduce((s, v) => s + v, 0);
    top10WeightPct = sorted.slice(0, 10).reduce((s, v) => s + v, 0);
  }

  const total = constituents.length;
  const industryCounts = Array.from(industryMap.entries())
    .map(([name, count]) => ({
      name,
      count,
      pct: total > 0 ? (count / total) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    total,
    advances,
    declines,
    unchanged,
    noPriceData,
    hasOfficialWeights,
    top5WeightPct,
    top10WeightPct,
    industryCounts,
  };
}
