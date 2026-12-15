import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHistoricalInrSeries,
  computeIndexPerformanceStats,
  convertAmountToInr,
  convertRawMarketCapToInrCr,
  formatCompactMarketCap,
  formatCurrencyAmount,
  formatInrEquivalent,
  normalizeSecCompanyFacts,
} from './globalCalculations.ts';

test('formatCurrencyAmount formats native currencies and never fabricates missing values', () => {
  assert.equal(formatCurrencyAmount(250, 'USD', 'international'), '$250.00');
  assert.equal(formatCurrencyAmount(22500, 'INR', 'indian'), '₹22,500.00');
  assert.equal(formatCurrencyAmount(15432, 'JPY', 'international'), '¥15,432');
  assert.equal(formatCurrencyAmount(null, 'USD'), 'Unavailable');
  assert.equal(formatInrEquivalent(22500, 'indian'), '≈ ₹22,500.00');
  assert.equal(formatInrEquivalent(null, 'indian'), 'INR Unavailable');
});

test('formatCompactMarketCap handles trillion/billion USD and Indian Crores', () => {
  assert.equal(formatCompactMarketCap(3_420_000_000_000, 'USD'), '$3.42T');
  assert.equal(formatCompactMarketCap(428_500_000_000, 'USD'), '$428.50B');
  assert.equal(formatCompactMarketCap(1_500_000_000_000, 'INR', 'indian'), '₹1,50,000 Cr');
  assert.equal(formatCompactMarketCap(0, 'USD'), 'Unavailable');
});

test('convertAmountToInr & convertRawMarketCapToInrCr reject invalid or missing FX rates', () => {
  assert.equal(convertAmountToInr(250, 90), 22500);
  assert.equal(convertAmountToInr(250, null), null);
  assert.equal(convertAmountToInr(250, 0), null);
  // $100B at 90 INR/USD = ₹9,000,000,000,000 = 900,000 Cr
  assert.equal(convertRawMarketCapToInrCr(100_000_000_000, 90), 900000);
});

test('computeHistoricalInrSeries uses date-matched FX rates rather than spot FX', () => {
  const stockPoints = [
    { time: '2024-01-02', open: 100, high: 101, low: 99, close: 100, volume: 1000 },
    { time: '2024-06-03', open: 110, high: 112, low: 109, close: 110, volume: 1200 },
    { time: '2024-12-31', open: 120, high: 121, low: 119, close: 120, volume: 1100 },
  ];
  const fxRates = [
    { date: '2024-01-02', rate: 83.0 },
    { date: '2024-06-01', rate: 83.5 }, // Weekend/holiday prior date forward-filled to 2024-06-03
    { date: '2024-12-31', rate: 85.5 },
  ];

  const out = computeHistoricalInrSeries(stockPoints, fxRates);
  assert.equal(out.alignedCount, 3);
  assert.equal(out.pointsInr[0].closeInr, 8300);
  assert.equal(out.pointsInr[1].fxRateAtDate, 83.5);
  assert.equal(out.pointsInr[1].closeInr, 9185);
  assert.equal(out.pointsInr[2].closeInr, 10260);
  assert.equal(out.originalReturnPct, 20);
  // (10260 - 8300) / 8300 = +23.61%
  assert.equal(out.inrReturnPct, 23.61);
  assert.equal(out.fxImpactPct, 3.61);
});

test('computeIndexPerformanceStats calculates returns, CAGR, volatility, drawdown, and 52W range', () => {
  const series = [];
  const start = Date.parse('2022-01-01T00:00:00Z');
  for (let i = 0; i <= 1095; i += 3) {
    const dt = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    // Smooth climb with small oscillation so drawdown & vol are non-zero
    const wave = i % 6 === 0 ? 1.02 : 0.995;
    const base = 1000 * Math.pow(1.12, i / 365) * wave;
    series.push({ time: dt, close: Number(base.toFixed(2)) });
  }
  const stats = computeIndexPerformanceStats(series);
  assert.ok(stats.return1Y !== null);
  assert.ok(stats.cagr3Y !== null && stats.cagr3Y > 5 && stats.cagr3Y < 20);
  assert.ok(stats.volatilityAnnualizedPct !== null && stats.volatilityAnnualizedPct > 0);
  assert.ok(stats.maxDrawdownPct !== null && stats.maxDrawdownPct <= 0);
  assert.ok(stats.high52W !== null && stats.low52W !== null && stats.high52W >= stats.low52W);
});

test('normalizeSecCompanyFacts extracts annual 10-K revenue & income without keeping raw JSON', () => {
  const fakeFacts = {
    facts: {
      'us-gaap': {
        Revenues: {
          units: {
            USD: [
              { end: '2025-09-30', val: 400_000_000_000, form: '10-K', frame: 'CY2025' },
              { end: '2024-09-30', val: 380_000_000_000, form: '10-K', frame: 'CY2024' },
              { end: '2025-06-30', val: 95_000_000_000, form: '10-Q', frame: 'CY2025Q2' },
            ],
          },
        },
        NetIncomeLoss: {
          units: {
            USD: [
              { end: '2025-09-30', val: 100_000_000_000, form: '10-K', frame: 'CY2025' },
              { end: '2024-09-30', val: 94_000_000_000, form: '10-K', frame: 'CY2024' },
            ],
          },
        },
      },
    },
  };

  const normalized = normalizeSecCompanyFacts(fakeFacts);
  assert.deepEqual(normalized.annualPeriods, ['2025-09-30', '2024-09-30']);
  assert.equal(normalized.annualIncome[0].valuesByPeriod['2025-09-30'], 400000);
  assert.equal(normalized.annualIncome[3].valuesByPeriod['2025-09-30'], 100000);
});
