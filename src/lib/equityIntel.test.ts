import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeImpliedGrowth5Y,
  computeMacroDriverSensitivity,
} from './equityIntel.ts';
import {
  computeConcentrationBadge,
  getCountryRiskDetail,
  getCuratedIndiaSymbols,
  getCuratedSupplyChainSymbols,
  getCuratedUsSymbols,
  getSupplyChainForSymbol,
  type SupplyChainProfile,
} from '../data/supplyChain.ts';
import {
  getIndustryBlueprintCount,
  matchIndustryBlueprint,
} from '../data/industryValueChains.ts';
import {
  getValueChainForStock,
  isValidFilingValueChain,
} from '../data/valueChainResolver.ts';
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

test('curated supply chain dataset resolves all 12 Gold symbols and cross-border links', () => {
  const indiaSyms = getCuratedIndiaSymbols().sort();
  const usSyms = getCuratedUsSymbols().sort();
  assert.deepEqual(indiaSyms, ['HAL', 'INFY', 'RELIANCE', 'TCS']);
  assert.deepEqual(usSyms, ['AAPL', 'AMD', 'AMZN', 'BA', 'GOOGL', 'MSFT', 'NVDA', 'TSLA']);

  const syms = getCuratedSupplyChainSymbols().sort();
  assert.equal(syms.length, 12);
  assert.deepEqual(syms, [
    'AAPL',
    'AMD',
    'AMZN',
    'BA',
    'GOOGL',
    'HAL',
    'INFY',
    'MSFT',
    'NVDA',
    'RELIANCE',
    'TCS',
    'TSLA',
  ]);

  const hal = getSupplyChainForSymbol('hal.ns');
  assert.ok(hal);
  const halBadge = computeConcentrationBadge(hal);
  assert.equal(halBadge.level, 'High Dependency');
  assert.equal(hal.nodes.some((n) => n.ticker === 'GE'), true);

  const ba = getSupplyChainForSymbol('BA');
  assert.ok(ba);
  assert.equal(ba.nodes.some((n) => n.ticker === 'GE'), true);

  const tcs = getSupplyChainForSymbol('TCS');
  assert.ok(tcs);
  const tcsBadge = computeConcentrationBadge(tcs);
  assert.equal(tcsBadge.level, 'Moderate Concentration');

  const aapl = getSupplyChainForSymbol('aapl');
  assert.ok(aapl);
  assert.equal(aapl.nodes.some((n) => n.ticker === 'TSM'), true);

  const nvda = getSupplyChainForSymbol('nvda');
  assert.ok(nvda);
  for (const ticker of ['TSM', 'MSFT', 'AMZN', 'GOOGL']) {
    assert.equal(nvda.nodes.some((n) => n.ticker === ticker), true, `NVDA missing cross-border link ${ticker}`);
  }

  const amd = getSupplyChainForSymbol('amd');
  assert.ok(amd);
  for (const ticker of ['TSM', 'MSFT', 'ORCL']) {
    assert.equal(amd.nodes.some((n) => n.ticker === ticker), true, `AMD missing cross-border link ${ticker}`);
  }

  assert.equal(getSupplyChainForSymbol('UNKNOWN_TICKER_XYZ'), null);
});

test('all FY25/FY26 Gold supply chain profiles meet depth, graph cap, and Country Risk contracts', () => {
  const verifiedEconomiaSlugs = new Set([
    'india',
    'united-states',
    'china',
    'germany',
    'japan',
    'france',
    'united-kingdom',
    'russia',
    'australia',
    'brazil',
    'canada',
    'south-africa',
  ]);

  for (const sym of getCuratedSupplyChainSymbols()) {
    const profile = getSupplyChainForSymbol(sym);
    assert.ok(profile, `missing profile for ${sym}`);
    assert.ok(
      profile.reportingPeriod === 'FY25' || profile.reportingPeriod === 'FY25/FY26',
      `${sym} reportingPeriod unexpected: ${profile.reportingPeriod}`
    );

    const suppliers = profile.nodes.filter((n) => n.role === 'supplier');
    const customers = profile.nodes.filter((n) => n.role === 'customer');
    assert.ok(suppliers.length >= 6 && suppliers.length <= 8, `${sym} suppliers out of range: ${suppliers.length}`);
    assert.ok(customers.length >= 4 && customers.length <= 6, `${sym} customers out of range: ${customers.length}`);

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

test('getValueChainForStock enforces Gold > Silver > Bronze priority and validates Silver quotes', () => {
  const validSilverProfile: SupplyChainProfile = {
    symbol: 'TESTCO',
    companyName: 'TestCo Inc.',
    country: 'United States',
    sectorLabel: 'Technology',
    primarySource: 'FY25 Form 10-K',
    reportingPeriod: 'FY25',
    summaryNote: 'Extracted from FY25 Form 10-K.',
    nodes: [
      {
        id: 'testco-sup-1',
        name: 'Primary Wafer Partner',
        role: 'supplier',
        relationshipType: 'Foundry Partner',
        category: 'Semiconductor Wafers',
        whatIsTraded: 'Silicon wafers',
        impactLine: 'Wafer disruptions could delay deliveries.',
        substitutability: 'Single-Source',
        country: 'Taiwan',
        countryCode: 'TW',
        exposurePct: null,
        exposureLabel: 'Disclosed key supplier',
        basis: 'qualitative',
        period: 'FY25',
        source: 'FY25 Form 10-K',
        sourceQuote: 'Substantially all of our semiconductor wafers are sourced from a single foundry partner in Taiwan.',
        filingUrl: 'https://www.sec.gov/Archives/edgar/data/0000000000/test-10k.htm',
        note: 'Extracted from Item 1A.',
      },
    ],
    countryRisks: [],
  };

  assert.equal(isValidFilingValueChain(validSilverProfile), true);

  // Invalid Silver profile (missing sourceQuote / non-http URL) must be rejected
  const invalidSilverProfile: SupplyChainProfile = {
    ...validSilverProfile,
    symbol: 'BADCO',
    nodes: [
      {
        ...validSilverProfile.nodes[0],
        id: 'badco-sup-1',
        sourceQuote: 'too short',
        filingUrl: 'not-a-url',
      },
    ],
  };
  assert.equal(isValidFilingValueChain(invalidSilverProfile), false);

  // Gold overrides Silver even if present in filingStoreOverride
  const nvdaAsGold = getValueChainForStock({
    symbol: 'NVDA',
    companyName: 'NVIDIA Corporation',
    sector: 'Technology',
    country: 'United States',
    filingStoreOverride: {
      NVDA: { ...validSilverProfile, symbol: 'NVDA', companyName: 'NVIDIA Corporation' },
    },
  });
  assert.equal(nvdaAsGold.tier, 'gold');
  assert.ok(nvdaAsGold.tierLabel.startsWith('Verified'));

  // Valid Silver wins over Bronze
  const silverResolved = getValueChainForStock({
    symbol: 'TESTCO',
    companyName: 'TestCo Inc.',
    sector: 'Technology',
    country: 'United States',
    filingStoreOverride: { TESTCO: validSilverProfile },
  });
  assert.equal(silverResolved.tier, 'silver');
  assert.equal(silverResolved.tierShortLabel, 'From Filings');

  // Invalid Silver falls back honestly to Bronze
  const fallbackResolved = getValueChainForStock({
    symbol: 'BADCO',
    companyName: 'BadCo Inc.',
    sector: 'Technology',
    industry: 'Software - Infrastructure',
    country: 'United States',
    filingStoreOverride: { BADCO: invalidSilverProfile },
  });
  assert.equal(fallbackResolved.tier, 'bronze');
  assert.equal(fallbackResolved.tierLabel, 'Industry Model');
});

test('Bronze Industry Blueprint library covers 43 blueprints with zero fabricated partners', () => {
  const count = getIndustryBlueprintCount();
  assert.equal(count, 43);

  const sampleCases: Array<{
    symbol: string;
    companyName: string;
    sector?: string;
    industry?: string;
    basicIndustry?: string;
    country?: string;
  }> = [
    { symbol: 'HDFCBANK', companyName: 'HDFC Bank Ltd', sector: 'Financial Services', basicIndustry: 'Private Sector Bank', country: 'India' },
    { symbol: 'SUNPHARMA', companyName: 'Sun Pharmaceutical', sector: 'Healthcare', basicIndustry: 'Pharmaceuticals', country: 'India' },
    { symbol: 'TATASTEEL', companyName: 'Tata Steel Ltd', sector: 'Metals & Mining', basicIndustry: 'Iron & Steel', country: 'India' },
    { symbol: 'INDIGO', companyName: 'InterGlobe Aviation', sector: 'Services', basicIndustry: 'Airline', country: 'India' },
    { symbol: 'ZOMATO', companyName: 'Zomato Ltd', sector: 'Consumer Services', basicIndustry: 'E-Retail / E-Commerce', country: 'India' },
    { symbol: 'JPM', companyName: 'JPMorgan Chase & Co.', sector: 'Financial Services', industry: 'Banks - Diversified', country: 'United States' },
    { symbol: 'XOM', companyName: 'Exxon Mobil Corp.', sector: 'Energy', industry: 'Oil & Gas Integrated', country: 'United States' },
    { symbol: 'ASML', companyName: 'ASML Holding N.V.', sector: 'Technology', industry: 'Semiconductor Equipment & Materials', country: 'Netherlands' },
    { symbol: 'MYSTERY123', companyName: 'Mystery Holdings', sector: '', industry: '', country: 'India' },
  ];

  for (const stock of sampleCases) {
    const match = matchIndustryBlueprint({
      companyName: stock.companyName,
      sector: stock.sector,
      industry: stock.industry,
      basicIndustry: stock.basicIndustry,
    });
    assert.ok(match.blueprint.id, `no blueprint matched for ${stock.symbol}`);
    const resolved = getValueChainForStock(stock);
    assert.equal(resolved.tier, 'bronze');
    assert.equal(resolved.tierLabel, 'Industry Model');
    assert.ok(resolved.profile.nodes.length >= 6, `${stock.symbol} blueprint too sparse`);
    for (const node of resolved.profile.nodes) {
      assert.equal(node.exposurePct, null, `${stock.symbol}/${node.id} must not invent exposurePct`);
      assert.equal(node.basis, 'qualitative', `${stock.symbol}/${node.id} must be qualitative`);
      assert.equal(node.ticker, undefined, `${stock.symbol}/${node.id} must not fabricate ticker links`);
    }
  }

  const mysteryMatch = matchIndustryBlueprint({ companyName: 'Mystery Holdings' });
  assert.equal(mysteryMatch.blueprint.id, 'diversified-general');
});

