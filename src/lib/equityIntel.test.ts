import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeImpliedGrowth5Y,
  computeMacroDriverSensitivity,
} from './equityIntel.ts';
import {
  computeConcentrationBadge,
  getCountryRiskDetail,
  getCuratedSupplyChainSymbols,
  getSupplyChainForSymbol,
} from '../data/supplyChain.ts';
import type { TimeSeriesPoint } from './northmanEngine.ts';

function genSeries(days: number, fn: (i: number, prev: number) => number): TimeSeriesPoint[] {
  const pts: TimeSeriesPoint[] = [];
  let v = 100;
  const start = Date.UTC(2023, 0, 1);
  for (let i = 0; i < days; i += 1) {
    if (i > 0) v = fn(i, v);
    pts.push({
      date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
      value: Number(v.toFixed(4)),
    });
  }
  return pts;
}

test('computeImpliedGrowth5Y handles baseline, higher P/E, and invalid inputs', () => {
  const eq = computeImpliedGrowth5Y(20, 20, 12, 5);
  assert.ok(eq);
  assert.equal(eq.impliedAnnualGrowthPct, 12);
  assert.equal(eq.label, 'Moderate Growth');

  const high = computeImpliedGrowth5Y(60, 20, 12, 5);
  assert.ok(high);
  assert.ok(high.impliedAnnualGrowthPct > 30);
  assert.equal(high.label, 'Very Demanding');

  assert.equal(computeImpliedGrowth5Y(null, 20), null);
  assert.equal(computeImpliedGrowth5Y(-5, 20), null);
  assert.equal(computeImpliedGrowth5Y(25, 0), null);
});

test('computeMacroDriverSensitivity detects positive and inverse real correlations', () => {
  const driver = genSeries(120, (i, p) => p * (1 + Math.sin(i / 4) * 0.015));
  const aligned = genSeries(120, (i, p) => p * (1 + Math.sin(i / 4) * 0.012));
  const inverse = genSeries(120, (i, p) => p * (1 - Math.sin(i / 4) * 0.012));

  const pos = computeMacroDriverSensitivity(
    aligned,
    driver,
    'fx',
    'USD/INR',
    'benefit if USD rises',
    'headwind if USD rises'
  );
  assert.ok(pos);
  assert.ok(pos.correlation > 0.9);
  assert.equal(pos.tone, 'positive');
  assert.ok(pos.pillText.includes('benefit'));

  const neg = computeMacroDriverSensitivity(
    inverse,
    driver,
    'fx',
    'USD/INR',
    'benefit if USD rises',
    'headwind if USD rises'
  );
  assert.ok(neg);
  assert.ok(neg.correlation < -0.9);
  assert.equal(neg.tone, 'negative');
  assert.ok(neg.pillText.includes('headwind'));
});

test('curated supply chain dataset resolves symbols and computes concentration badges', () => {
  const syms = getCuratedSupplyChainSymbols();
  assert.deepEqual(syms.sort(), ['AAPL', 'HAL', 'INFY', 'RELIANCE', 'TCS']);

  const hal = getSupplyChainForSymbol('hal.ns');
  assert.ok(hal);
  const halBadge = computeConcentrationBadge(hal);
  assert.equal(halBadge.level, 'High Dependency');

  const tcs = getSupplyChainForSymbol('TCS');
  assert.ok(tcs);
  const tcsBadge = computeConcentrationBadge(tcs);
  assert.equal(tcsBadge.level, 'Moderate Concentration');

  const aapl = getSupplyChainForSymbol('aapl');
  assert.ok(aapl);
  assert.equal(aapl.nodes.some((n) => n.ticker === 'TSM'), true);

  assert.equal(getSupplyChainForSymbol('UNKNOWN_TICKER_XYZ'), null);
});

test('all FY25 supply chain profiles meet depth, graph cap, and Country Risk contracts', () => {
  const verifiedEconomiaSlugs = new Set([
    'india',
    'united-states',
    'china',
    'germany',
    'japan',
    'france',
    'united-kingdom',
    'russia',
  ]);

  for (const sym of getCuratedSupplyChainSymbols()) {
    const profile = getSupplyChainForSymbol(sym);
    assert.ok(profile, `missing profile for ${sym}`);
    assert.equal(profile.reportingPeriod, 'FY25', `${sym} reportingPeriod should be FY25`);

    const suppliers = profile.nodes.filter((n) => n.role === 'supplier');
    const customers = profile.nodes.filter((n) => n.role === 'customer');
    assert.ok(suppliers.length >= 6 && suppliers.length <= 8, `${sym} suppliers out of range: ${suppliers.length}`);
    assert.ok(customers.length >= 5 && customers.length <= 6, `${sym} customers out of range: ${customers.length}`);

    const graphSuppliers = suppliers.filter((n) => n.primaryGraph !== false);
    const graphCustomers = customers.filter((n) => n.primaryGraph !== false);
    assert.ok(graphSuppliers.length <= 6, `${sym} primaryGraph suppliers > 6`);
    assert.ok(graphCustomers.length <= 6, `${sym} primaryGraph customers > 6`);

    for (const node of profile.nodes) {
      assert.ok(node.whatIsTraded.trim().length > 0, `${node.id} missing whatIsTraded`);
      assert.ok(node.impactLine.trim().length > 0, `${node.id} missing impactLine`);
      assert.ok(node.substitutability, `${node.id} missing substitutability`);
      assert.ok(node.relationshipType, `${node.id} missing relationshipType`);
      assert.ok(node.source.trim().length > 0, `${node.id} missing source`);
      assert.ok(!node.period.includes('2024'), `${node.id} still tagged 2024`);
    }

    assert.ok(profile.countryRisks.length >= 4, `${sym} should have >=4 country risk profiles`);
    for (const cr of profile.countryRisks) {
      assert.equal(getCountryRiskDetail(profile, cr.countryCode)?.countryCode, cr.countryCode);
      assert.equal(cr.riskVectors.length, 3, `${sym}/${cr.countryCode} should have 3 risk vectors`);
      assert.ok(cr.whyExposed.length >= 1, `${sym}/${cr.countryCode} missing whyExposed`);
      if (cr.economiaSlug) {
        assert.ok(
          verifiedEconomiaSlugs.has(cr.economiaSlug),
          `unverified economiaSlug: ${cr.economiaSlug}`
        );
      }
    }
  }
});
