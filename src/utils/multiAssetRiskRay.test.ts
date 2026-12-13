import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateBondRiskRay,
  evaluateEtfRiskRay,
  evaluateMutualFundRiskRay,
} from './multiAssetRiskRay.ts';

test('evaluateMutualFundRiskRay computes partial completeness honestly when disclosures are absent', () => {
  const res = evaluateMutualFundRiskRay({
    schemeCode: '122639',
    broadCategory: 'Equity',
    volatilityPct: 14.2,
    maxDrawdownPct: -18.5,
    downsideCapturePct: 82,
    sharpeRatio: 1.15,
    expenseRatioPct: null,
    topHoldingsWeightPct: null,
    navAsOfDate: '2026-12-10',
    disclosureAsOfDate: null,
  });

  assert.equal(res.assetClass, 'mutual_fund');
  assert.equal(res.status, 'PARTIAL');
  assert.equal(res.dataCompletenessPct, 83);
  assert.ok(res.overallScore !== null && res.overallScore > 0 && res.overallScore < 100);
  const ter = res.factors.find((f) => f.id === 'mf-ter');
  assert.equal(ter?.status, 'UNAVAILABLE');
  assert.equal(ter?.score, null);
});

test('evaluateEtfRiskRay captures liquidity and tracking error risks distinctly', () => {
  const liquid = evaluateEtfRiskRay({
    symbol: 'NIFTYBEES',
    trackingError1YPct: 0.08,
    avgAbsPremiumDiscountPct: 0.09,
    avgDailyTurnoverInr: 150_00_00_000,
    volatilityPct: 13.5,
    maxDrawdownPct: -14.0,
    asOfDate: '2026-12-10',
  });
  const illiquid = evaluateEtfRiskRay({
    symbol: 'THIN_ETF',
    trackingError1YPct: 1.8,
    avgAbsPremiumDiscountPct: 1.1,
    avgDailyTurnoverInr: 5_00_000,
    volatilityPct: 18.0,
    maxDrawdownPct: -22.0,
    asOfDate: '2026-12-10',
  });

  assert.ok(liquid.overallScore !== null && illiquid.overallScore !== null);
  assert.ok(illiquid.overallScore > liquid.overallScore);
  assert.equal(liquid.dataCompletenessPct, 100);
});

test('evaluateBondRiskRay separates Sovereign G-Sec model from Corporate Bond credit model', () => {
  const gsec = evaluateBondRiskRay({
    isin: 'IN0020240126',
    isSovereign: true,
    creditRating: 'SOV',
    modifiedDurationYears: 6.2,
    convexity: 48,
    creditSpreadBps: 0,
    remainingYears: 8.1,
    issuerDebtToEquity: null,
    issuerInterestCoverage: null,
    hasLiveSecondaryQuote: false,
    asOfDate: '2026-12-10',
  });
  assert.equal(gsec.assetClass, 'gsec_tbill');
  assert.equal(gsec.dataCompletenessPct, 100);

  const corp = evaluateBondRiskRay({
    isin: 'INE053F08411',
    isSovereign: false,
    creditRating: 'AAA',
    modifiedDurationYears: 3.1,
    convexity: 12,
    creditSpreadBps: 65,
    remainingYears: 3.5,
    issuerDebtToEquity: null,
    issuerInterestCoverage: null,
    hasLiveSecondaryQuote: false,
    asOfDate: '2026-12-10',
  });
  assert.equal(corp.assetClass, 'corporate_bond');
  assert.equal(corp.status, 'PARTIAL');
  assert.ok(corp.factors.some((f) => f.id === 'bond-lev' && f.status === 'UNAVAILABLE'));
});
