import assert from 'node:assert/strict';
import { test } from 'node:test';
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
  hasRealVariance,
  normalizeSeries,
  type TimeSeriesPoint,
} from './northmanEngine.ts';

function buildSyntheticSeries(
  startYear: number,
  days: number,
  dailyFn: (i: number, prev: number) => number,
  startValue = 100
): TimeSeriesPoint[] {
  const pts: TimeSeriesPoint[] = [];
  let val = startValue;
  const startMs = Date.UTC(startYear, 0, 1);
  for (let i = 0; i < days; i += 1) {
    const dt = new Date(startMs + i * 86_400_000).toISOString().slice(0, 10);
    if (i > 0) val = dailyFn(i, val);
    pts.push({ date: dt, value: Number(val.toFixed(4)) });
  }
  return pts;
}

test('normalizeSeries deduplicates, drops invalid points, and sorts ascending', () => {
  const norm = normalizeSeries([
    { date: '2024-01-03', value: 103 },
    { date: '2024-01-01', value: 100 },
    { date: '2024-01-01', value: 101 },
    { date: '2024-01-02', value: -5 },
    { date: 'bad-date', value: 102 },
    { date: '2024-01-04', value: null },
  ]);
  assert.deepEqual(norm, [
    { date: '2024-01-01', value: 101 },
    { date: '2024-01-03', value: 103 },
  ]);
});

test('hasRealVariance rejects flat series', () => {
  const flat = buildSyntheticSeries(2022, 60, () => 100);
  const moving = buildSyntheticSeries(2022, 60, (_, prev) => prev * 1.002);
  assert.equal(hasRealVariance(flat), false);
  assert.equal(hasRealVariance(moving), true);
});

test('computeDrawdownAndPatience finds peak, trough, recovery, and longest underwater', () => {
  const pts: TimeSeriesPoint[] = [
    { date: '2022-01-01', value: 100 },
    { date: '2022-02-01', value: 120 }, // peak
    { date: '2022-03-01', value: 90 }, // -25% trough
    { date: '2022-06-01', value: 110 },
    { date: '2022-09-01', value: 125 }, // recovered
  ];
  const dd = computeDrawdownAndPatience(pts);
  assert.equal(dd.maxDrawdownPct, -25);
  assert.equal(dd.peakDate, '2022-02-01');
  assert.equal(dd.troughDate, '2022-03-01');
  assert.equal(dd.recoveryDate, '2022-09-01');
  assert.equal(dd.recoveryDays, 184);
  assert.ok(dd.longestUnderwaterMonths > 6.5);
  assert.equal(dd.currentDrawdownPct, 0);
});

test('computeRollingConsistency ignores flat benchmark and scores positive windows', () => {
  const up = buildSyntheticSeries(2019, 1900, (_, prev) => prev * 1.0004);
  const flatBench = buildSyntheticSeries(2019, 1900, () => 500, 500);
  const out = computeRollingConsistency(up, flatBench);
  assert.equal(out.length, 3);
  assert.equal(out[0].positivePct, 100);
  assert.equal(out[1].positivePct, 100);
  assert.equal(out[0].benchmarkAvailable, false);
  assert.equal(out[0].beatBenchmarkPct, null);
});

test('computeSipBacktest and computeSwpBacktest handle growth and depletion', () => {
  const up = buildSyntheticSeries(2019, 2000, (_, prev) => prev * 1.0004);
  const sip = computeSipBacktest(up, 10000, 3);
  assert.ok(sip);
  assert.ok(sip.currentValue > sip.totalInvested);
  assert.ok(sip.approxXirr !== null && sip.approxXirr > 10);

  const swpSurvive = computeSwpBacktest(up, 5_000_000, 15_000, 3);
  assert.ok(swpSurvive);
  assert.equal(swpSurvive.survivedFullPeriod, true);
  assert.equal(swpSurvive.exhaustedMonth, null);

  const flat = buildSyntheticSeries(2020, 1500, () => 100);
  const swpDeplete = computeSwpBacktest(flat, 100_000, 20_000, 3);
  assert.ok(swpDeplete);
  assert.equal(swpDeplete.survivedFullPeriod, false);
  assert.equal(swpDeplete.exhaustedMonth, 5);
});

test('computeTimingRealityCheck produces ordered worst <= median <= best', () => {
  const cyclic = buildSyntheticSeries(2018, 2200, (i, prev) => {
    const wave = Math.sin(i / 120) * 0.004;
    return prev * (1 + 0.0003 + wave);
  });
  const res = computeTimingRealityCheck(cyclic, 3);
  assert.ok(res);
  assert.ok(res.worstEntryCagrPct <= res.medianEntryCagrPct);
  assert.ok(res.medianEntryCagrPct <= res.bestEntryCagrPct);
  assert.ok(res.sipBeatLumpSumPct >= 0 && res.sipBeatLumpSumPct <= 100);
});

test('computeMissedBestDays penalizes missing strongest sessions', () => {
  const s = buildSyntheticSeries(2020, 1200, (i, prev) => (i % 100 === 0 ? prev * 1.06 : prev * 1.0001));
  const missed = computeMissedBestDays(s, 10, 5);
  assert.ok(missed);
  assert.ok(missed.stayInvestedValue1L > missed.missedBestValue1L);
  assert.ok(missed.penaltyInr > 0);
  assert.equal(missed.missedDaysDates.length, 10);
});

test('computeCorrelation distinguishes high overlap vs strong diversifier', () => {
  const base = buildSyntheticSeries(2021, 300, (i, prev) => prev * (1 + Math.sin(i / 5) * 0.01));
  const same = base.map((p) => ({ date: p.date, value: p.value * 2 }));
  const inverse = buildSyntheticSeries(2021, 300, (i, prev) => prev * (1 - Math.sin(i / 5) * 0.01));

  const cSame = computeCorrelation(base, same);
  const cInv = computeCorrelation(base, inverse);
  assert.ok(cSame);
  assert.equal(cSame.label, 'High Overlap');
  assert.ok(cSame.correlation > 0.99);
  assert.ok(cInv);
  assert.equal(cInv.label, 'Strong Diversifier');
  assert.ok(cInv.correlation < -0.95);
});

test('computeRebalanceBonus compares 50/50 annual rebalance vs buy-and-hold', () => {
  const a = buildSyntheticSeries(2020, 900, (i, prev) => prev * (i < 450 ? 1.002 : 0.999));
  const b = buildSyntheticSeries(2020, 900, (i, prev) => prev * (i < 450 ? 0.999 : 1.002));
  const res = computeRebalanceBonus(a, b, 0.5);
  assert.ok(res);
  assert.ok(res.annualRebalance.cagrPct > res.buyAndHold.cagrPct);
  assert.ok(res.cagrBonusPct > 0);
});

test('computeRealReturn applies Fisher formula correctly', () => {
  const res = computeRealReturn(12, [
    { year: 2021, inflationPct: 5 },
    { year: 2022, inflationPct: 7 },
  ]);
  assert.ok(res);
  // ((1.12 / 1.06) - 1) * 100 = 5.66%
  assert.equal(res.avgInflationPct, 6);
  assert.equal(res.realReturnPct, 5.66);
  assert.equal(computeRealReturn(null, [{ year: 2022, inflationPct: 6 }]), null);
});

test('computeCurrencyAdjustedReturn adjusts INR returns by USD/INR change', () => {
  const asset = [
    { date: '2020-01-01', value: 100 },
    { date: '2022-01-01', value: 120 },
  ];
  const fx = [
    { date: '2020-01-01', value: 70 },
    { date: '2022-01-01', value: 84 }, // +20% INR depreciation -> 0% USD return
  ];
  const out = computeCurrencyAdjustedReturn(asset, fx, 'USD');
  assert.ok(out);
  assert.equal(out.fxChangePct, 20);
  assert.equal(out.cagrPct, 0);
});

test('computePostTaxEstimate computes STCG, LTCG (>1.25L exempt), debt slab, and losses', () => {
  const loss = computePostTaxEstimate(-10000, 500, 'equity');
  assert.equal(loss.taxType, 'No Tax');
  assert.equal(loss.estimatedTax, 0);

  const stcg = computePostTaxEstimate(100_000, 200, 'equity');
  assert.equal(stcg.taxType, 'STCG');
  assert.equal(stcg.estimatedTax, 20_000);

  const ltcg = computePostTaxEstimate(225_000, 500, 'equity');
  assert.equal(ltcg.taxType, 'LTCG');
  assert.equal(ltcg.taxableGain, 100_000);
  assert.equal(ltcg.estimatedTax, 12_500);

  const debt = computePostTaxEstimate(100_000, 800, 'debt', 0.3);
  assert.equal(debt.taxType, 'Slab Rate');
  assert.equal(debt.estimatedTax, 30_000);
});

test('computeGoalSip returns ordered conservative >= median >= strong monthly amounts', () => {
  const g = computeGoalSip(5_000_000, 10, 8, 12, 16);
  assert.ok(g.conservativeMonthly > g.medianMonthly);
  assert.ok(g.medianMonthly > g.strongMonthly);
});

test('computeMacroRegimePerformance evaluates COVID & high-inflation CPI windows', () => {
  const s = buildSyntheticSeries(2020, 1300, (i, prev) => {
    if (i > 20 && i < 80) return prev * 0.996;
    return prev * 1.0006;
  });
  const regimes = [
    ...DEFAULT_MACRO_REGIMES,
    ...buildHighInflationRegimes([{ year: 2022, inflationPct: 6.7 }]),
  ];
  const out = computeMacroRegimePerformance(s, regimes);
  assert.equal(out.length, 3);
  assert.ok(out[0].returnPct !== null && out[0].returnPct < 0);
  assert.ok(out[2].id === 'high-inf-2022' && out[2].returnPct !== null);
});

test('generatePlainEnglishVerdict returns deterministic 3 bullets and hero pills', () => {
  const v = generatePlainEnglishVerdict({
    beatBenchmark3YPct: 82,
    positive3YPct: 96,
    volatilityPct: 12.1,
    benchmarkVolatilityPct: 14.5,
    longestUnderwaterMonths: 14,
    maxDrawdownPct: -21.4,
  });
  assert.equal(v.bullets.length, 3);
  assert.equal(v.beatBenchmarkPill, '82%');
  assert.equal(v.positivePctPill, '96%');
  assert.ok(v.bullets[0].includes('82%'));
  assert.ok(v.bullets[1].includes('Lower'));
  assert.ok(v.bullets[2].includes('14 months'));
});
