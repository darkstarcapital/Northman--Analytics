import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAbsoluteReturnPct,
  computeCagrPct,
  computeCorrelationBetweenSeries,
  computeFixedIncomePortfolioAnalytics,
  computeFundRiskMetrics,
  computeMaxDrawdownAndRecovery,
  computePeriodicReturnsTable,
  computePortfolioOverlapPct,
  computePremiumDiscountPct,
  evaluateDebtSecurity,
  generateBondCashFlows,
  priceFromYtm,
  solveExactYtmPct,
} from './multiAssetCalculations.ts';
import type { NavPoint } from '../types/multiAsset.ts';

test('computeCagrPct strictly rejects sub-1Y horizons and computes exact multi-year CAGR', () => {
  assert.equal(computeCagrPct(100, 121, 180), null);
  assert.equal(computeCagrPct(100, 121, 364), null);
  assert.equal(computeAbsoluteReturnPct(100, 121), 21);

  const twoYr = computeCagrPct(100, 144, 731); // ~2 years
  assert.ok(twoYr !== null && Math.abs(twoYr - 20) < 0.15);
});

test('computeMaxDrawdownAndRecovery tracks exact peak, trough, and recovery days', () => {
  const series: NavPoint[] = [
    { date: '2024-01-01', value: 100 },
    { date: '2024-02-01', value: 120 }, // Peak
    { date: '2024-03-01', value: 90 },  // -25% trough
    { date: '2024-04-15', value: 108 },
    { date: '2024-06-01', value: 125 }, // Recovered > 120 after 92 days
  ];
  const dd = computeMaxDrawdownAndRecovery(series);
  assert.equal(dd.maxDrawdownPct, -25);
  assert.equal(dd.peakDate, '2024-02-01');
  assert.equal(dd.troughDate, '2024-03-01');
  assert.equal(dd.recoveryDays, 92);
});

test('computeFundRiskMetrics computes volatility, Sharpe, beta, and tracking error cleanly', () => {
  // Deterministic synthetic smooth upward series + higher-beta fund
  const fund: NavPoint[] = [];
  const bench: NavPoint[] = [];
  const start = new Date(Date.UTC(2024, 0, 1));
  let fVal = 100;
  let bVal = 100;
  for (let i = 0; i < 260; i += 1) {
    const dt = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const bStep = i % 2 === 0 ? 0.008 : -0.005;
    const fStep = i % 2 === 0 ? 0.011 : -0.006;
    bVal *= 1 + bStep;
    fVal *= 1 + fStep;
    bench.push({ date: dt, value: Number(bVal.toFixed(4)) });
    fund.push({ date: dt, value: Number(fVal.toFixed(4)) });
  }

  const risk = computeFundRiskMetrics(fund, bench, 6.0);
  assert.ok(risk.volatilityPct !== null && risk.volatilityPct > 0);
  assert.ok(risk.sharpeRatio !== null);
  assert.ok(risk.beta !== null && risk.beta > 1.0);
  assert.ok(risk.rSquared !== null && risk.rSquared > 0.9);
  assert.ok(risk.trackingErrorPct !== null && risk.trackingErrorPct > 0);

  const periods = computePeriodicReturnsTable(fund, bench);
  assert.ok(periods.some((p) => p.label === '6M' && p.type === 'Absolute'));
  assert.ok(periods.some((p) => p.label === '5Y' && p.fundReturnPct === null));

  const corr = computeCorrelationBetweenSeries(fund, bench);
  assert.ok(corr !== null && corr > 0.95);
});

test('computePortfolioOverlapPct & computePremiumDiscountPct handle edge cases accurately', () => {
  const overlap = computePortfolioOverlapPct(
    [
      { instrumentName: 'HDFC Bank', isin: 'INE040A01034', assetType: 'Equity', sectorOrRating: 'Financials', weightPct: 8.5 },
      { instrumentName: 'Infosys', isin: 'INE009A01021', assetType: 'Equity', sectorOrRating: 'IT', weightPct: 6.0 },
    ],
    [
      { instrumentName: 'HDFC Bank', isin: 'INE040A01034', assetType: 'Equity', sectorOrRating: 'Financials', weightPct: 5.0 },
      { instrumentName: 'TCS', isin: 'INE467B01029', assetType: 'Equity', sectorOrRating: 'IT', weightPct: 7.0 },
    ]
  );
  assert.equal(overlap, 5.0);
  assert.equal(computePremiumDiscountPct(101.5, 100), 1.5);
  assert.equal(computePremiumDiscountPct(null, 100), null);
  assert.equal(computePremiumDiscountPct(100, 0), null);
});

test('Bond valuation engine matches par yield, exact Newton-Raphson YTM, duration, and yield shocks', () => {
  // Semi-annual 7.00% bond maturing in exactly 5 years priced at 100 on coupon date => YTM ~ 7.00%
  const { cashFlows } = generateBondCashFlows({
    settlementDate: '2026-01-15',
    maturityDate: '2031-01-15',
    faceValue: 100,
    couponRatePct: 7.0,
    frequency: 2,
    dayCount: 'ACT/365',
  });
  assert.equal(cashFlows.length, 10);

  const parDirty = priceFromYtm(cashFlows, 7.0, 2);
  assert.ok(Math.abs(parDirty - 100) < 0.05);

  const solvedYtm = solveExactYtmPct(cashFlows, parDirty, 2);
  assert.ok(solvedYtm !== null && Math.abs(solvedYtm - 7.0) < 0.01);

  const evalRes = evaluateDebtSecurity({
    settlementDate: '2026-01-15',
    maturityDate: '2031-01-15',
    faceValue: 100,
    couponRatePct: 7.0,
    frequency: 2,
    cleanPriceInput: 100,
    benchmarkTenorYieldPct: 6.75,
    priceStatus: 'HISTORICAL',
  });

  assert.ok(evalRes.valuation.ytmPct !== null && Math.abs(evalRes.valuation.ytmPct - 7.0) < 0.05);
  assert.ok(
    evalRes.valuation.modifiedDurationYears !== null &&
      evalRes.valuation.modifiedDurationYears > 3.8 &&
      evalRes.valuation.modifiedDurationYears < 4.5
  );
  assert.ok(evalRes.valuation.creditSpreadBps !== null);
  assert.equal(evalRes.scenarios.length, 6);
  // Upward yield shock (+100 bps) must reduce price
  const plus100 = evalRes.scenarios.find((s) => s.shockBps === 100);
  assert.ok(plus100 && plus100.priceChangePct < 0);
});

test('Zero-coupon T-Bill valuation & Fixed Income Portfolio Analytics compute weighted duration & ladder', () => {
  const tbill = evaluateDebtSecurity({
    settlementDate: '2026-01-01',
    maturityDate: '2026-07-02', // 182 days
    faceValue: 100,
    couponRatePct: 0,
    frequency: 0,
    cleanPriceInput: 96.8,
    priceStatus: 'CALCULATED',
  });
  assert.ok(tbill.valuation.ytmPct !== null && tbill.valuation.ytmPct > 6.2 && tbill.valuation.ytmPct < 7.0);
  assert.equal(tbill.valuation.accruedInterest, 0);

  const port = computeFixedIncomePortfolioAnalytics(
    [
      {
        id: '1',
        isin: 'IN0020240126',
        name: 'GOI 6.79% 2034',
        issuerName: 'Government of India',
        category: 'G-Sec',
        creditRating: 'SOV',
        quantityUnits: 100,
        faceValue: 100,
        couponRatePct: 6.79,
        couponFrequency: 2,
        maturityDate: '2034-10-07',
        cleanPricePer100: 100.5,
        ytmPct: 6.71,
      },
      {
        id: '2',
        isin: 'INE053F08411',
        name: 'IRFC 7.37% 2029',
        issuerName: 'IRFC',
        category: 'Corporate Bond / NCD',
        creditRating: 'AAA',
        quantityUnits: 100,
        faceValue: 100,
        couponRatePct: 7.37,
        couponFrequency: 1,
        maturityDate: '2029-04-15',
        cleanPricePer100: 100.0,
        ytmPct: 7.37,
      },
    ],
    '2026-01-15'
  );

  assert.equal(port.holdingsCount, 2);
  assert.ok(port.totalMarketValue > 20000);
  assert.ok(port.weightedAvgYtmPct !== null && port.weightedAvgYtmPct > 6.7 && port.weightedAvgYtmPct < 7.4);
  assert.ok(port.portfolioModifiedDuration !== null && port.portfolioModifiedDuration > 3);
  assert.equal(port.stressScenarios.length, 6);
});
