import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSchemeBaseKey,
  computeSipBacktest,
  computeXirrPct,
  estimateSipFutureValueGap,
  formatInrCompact,
  formatRecoveryDuration,
  formatSchemeName,
  hasBenchmarkVariance,
  isEtfScheme,
  isStaleNavDate,
} from './mutualFundHelpers.ts';
import type { NavPoint } from '../types/multiAsset.ts';

test('formatSchemeName converts ALL-CAPS names to Title Case while preserving acronyms', () => {
  assert.equal(
    formatSchemeName('ADITYA BIRLA SUN LIFE BAL BHAVISHYA YOJNA - WEALTH PLAN'),
    'Aditya Birla Sun Life Bal Bhavishya Yojna - Wealth Plan'
  );
  assert.equal(
    formatSchemeName('NIPPON INDIA ETF NIFTY PSU BANK BEES'),
    'Nippon India ETF Nifty PSU Bank Bees'
  );
  assert.equal(
    formatSchemeName('HDFC BSE 500 INDEX FUND - DIRECT PLAN'),
    'HDFC BSE 500 Index Fund - Direct Plan'
  );
  assert.equal(
    formatSchemeName('MIRAE ASSET ELSS TAX SAVER FUND'),
    'Mirae Asset ELSS Tax Saver Fund'
  );
  assert.equal(
    formatSchemeName('MOTILAL OSWAL MSCI INDIA ETF'),
    'Motilal Oswal MSCI India ETF'
  );
  // Leaves already mixed-case names untouched
  assert.equal(
    formatSchemeName('360 ONE Dynamic Term Fund - Direct Plan - Growth'),
    '360 ONE Dynamic Term Fund - Direct Plan - Growth'
  );
});

test('isEtfScheme identifies ETFs accurately without tagging FoFs or mutual funds', () => {
  assert.equal(isEtfScheme('HDFC Gold ETF', 'Other Scheme - Gold ETF'), true);
  assert.equal(isEtfScheme('Motilal Oswal MSCI India ETF', 'Index'), true);
  assert.equal(isEtfScheme('Nippon India Gold Savings Fund', 'Other Scheme - FoF Domestic'), false);
  assert.equal(isEtfScheme('Axis Gold ETF FoF - Direct Plan', 'FoF'), false);
  assert.equal(isEtfScheme('Parag Parikh Flexi Cap Fund', 'Equity Scheme - Flexi Cap Fund'), false);
});

test('hasBenchmarkVariance rejects flat dead proxies like unadjusted LIQUIDBEES.NS', () => {
  const flatSeries: NavPoint[] = Array.from({ length: 60 }, (_, i) => {
    const dt = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    return { date: dt, value: 1000.0 };
  });
  assert.equal(hasBenchmarkVariance(flatSeries), false);

  const realSeries: NavPoint[] = Array.from({ length: 60 }, (_, i) => {
    const dt = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    return { date: dt, value: Number((1000 * Math.pow(1.00025, i)).toFixed(4)) };
  });
  assert.equal(hasBenchmarkVariance(realSeries), true);
});

test('isStaleNavDate detects older NAV dates beside latest registry print', () => {
  assert.equal(isStaleNavDate('2026-12-28', '2026-12-29'), true);
  assert.equal(isStaleNavDate('2026-12-29', '2026-12-29'), false);
  assert.equal(isStaleNavDate(null, '2026-12-29'), false);
});

test('buildSchemeBaseKey pairs Direct and Regular plans for the same AMC and option', () => {
  const kDirect = buildSchemeBaseKey('HDFC Mutual Fund', 'HDFC Flexi Cap Fund - Direct Plan - Growth', 'Growth');
  const kRegular = buildSchemeBaseKey('HDFC Mutual Fund', 'HDFC Flexi Cap Fund - Regular Plan - Growth', 'Growth');
  assert.equal(kDirect, kRegular);
});

test('computeSipBacktest & computeXirrPct accurately compute units, gain, and annualized XIRR', () => {
  // Deterministic 12% p.a. smooth NAV series over ~3.2 years
  const startMs = Date.UTC(2022, 0, 1);
  const series: NavPoint[] = [];
  for (let d = 0; d <= 1160; d += 1) {
    const dt = new Date(startMs + d * 86_400_000).toISOString().slice(0, 10);
    const val = 100 * Math.pow(1.12, d / 365.25);
    series.push({ date: dt, value: Number(val.toFixed(4)) });
  }

  const bt = computeSipBacktest(series, 10000, 3);
  assert.ok(bt !== null);
  assert.equal(bt.monthsCount, 36);
  assert.equal(bt.totalInvested, 360000);
  assert.ok(bt.currentValue > bt.totalInvested);
  assert.ok(bt.xirrPct !== null && Math.abs(bt.xirrPct - 12.0) < 0.35);

  // Shorter history returns null cleanly for 10Y
  assert.equal(computeSipBacktest(series, 10000, 10), null);

  // Direct XIRR sanity test
  const xirr = computeXirrPct([
    { date: '2023-01-01', amount: -100000 },
    { date: '2024-01-01', amount: 115000 },
  ]);
  assert.ok(xirr !== null && Math.abs(xirr - 15) < 0.25);
});

test('estimateSipFutureValueGap and formatters produce institutional output', () => {
  const gap = estimateSipFutureValueGap(10000, 13.0, 12.0, 10);
  assert.ok(gap > 100000 && gap < 200000);
  assert.equal(formatInrCompact(1250000), '₹12.50 L');
  assert.equal(formatInrCompact(14500000), '₹1.45 Cr');
  assert.equal(formatRecoveryDuration(null), 'Still below peak');
  assert.equal(formatRecoveryDuration(18), 'Recovered in 18 days');
  assert.equal(formatRecoveryDuration(240), 'Recovered in 8 months');
  assert.equal(formatRecoveryDuration(540), 'Recovered in 1.5 yrs (18 mo)');
});
