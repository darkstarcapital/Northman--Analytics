import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFinancialRatioSuite,
  computeMedian,
  filterAndSortUniverseStocks,
  parseYahooField,
  safeDivide,
} from './financialCalculations';
import { classifyMarketCap, mapToNorthManIndustryHierarchy, slugifyIndustry } from './industryTaxonomy';
import type { IndianEquitySummary } from '../types/equity';

test('parseYahooField guards missing zero-fmt objects and retains true zeros', () => {
  assert.equal(parseYahooField({ raw: 0, fmt: null }), null);
  assert.equal(parseYahooField({ raw: 0, fmt: '' }), null);
  assert.equal(parseYahooField({}), null);
  assert.equal(parseYahooField(undefined), null);
  assert.equal(parseYahooField({ raw: 0, fmt: '0.00' }), 0);
  assert.equal(parseYahooField({ raw: 1450.25, fmt: '1,450.25' }), 1450.25);
});

test('safeDivide and computeMedian handle zero denominators and missing entries safely', () => {
  assert.equal(safeDivide(100, 0), null);
  assert.equal(safeDivide(null, 10), null);
  assert.equal(safeDivide(250, 50), 5);
  assert.equal(computeMedian([null, undefined]), null);
  assert.equal(computeMedian([10, 30, 20, null]), 20);
  assert.equal(computeMedian([10, 20, 30, 40]), 25);
});

test('computeFinancialRatioSuite adapts industrial vs banking companies cleanly', () => {
  const industrial = computeFinancialRatioSuite({
    isFinancialSector: false,
    price: 1000,
    marketCapCr: 100000,
    enterpriseValueCr: 110000,
    trailingPe: 25,
    priceToBook: 4.2,
    dividendYieldPct: 1.5,
    revenueCr: 50000,
    grossProfitCr: 20000,
    ebitdaCr: 12000,
    ebitCr: 10000,
    interestExpenseCr: 1000,
    netIncomeCr: 4000,
    totalAssetsCr: 80000,
    currentAssetsCr: 30000,
    currentLiabilitiesCr: 15000,
    stockholdersEquityCr: 25000,
    totalDebtCr: 15000,
    cashAndEquivalentsCr: 5000,
    inventoryCr: 6000,
    receivablesCr: 8000,
    payablesCr: 4000,
    costOfRevenueCr: 30000,
  });

  const prof = industrial.find((g) => g.category === 'Profitability')!;
  const roe = prof.items.find((i) => i.key === 'roe')!;
  const roce = prof.items.find((i) => i.key === 'roce')!;
  assert.equal(roe.value, 16); // 4000 / 25000 * 100
  assert.equal(roce.status, 'Available');
  assert.ok(Math.abs((roce.value ?? 0) - 15.38) < 0.05); // 10000 / (80000 - 15000)

  const bank = computeFinancialRatioSuite({
    isFinancialSector: true,
    price: 1700,
    marketCapCr: 1300000,
    enterpriseValueCr: null,
    trailingPe: 19,
    priceToBook: 2.8,
    dividendYieldPct: 1.1,
    revenueCr: 250000,
    grossProfitCr: null,
    ebitdaCr: null,
    ebitCr: null,
    interestExpenseCr: 180000,
    netInterestIncomeCr: 120000,
    netIncomeCr: 65000,
    totalAssetsCr: 3600000,
    currentAssetsCr: null,
    currentLiabilitiesCr: null,
    stockholdersEquityCr: 450000,
    totalDebtCr: 650000,
    cashAndEquivalentsCr: 250000,
    inventoryCr: null,
    receivablesCr: null,
    payablesCr: null,
    costOfRevenueCr: null,
  });

  const bankProf = bank.find((g) => g.category === 'Profitability')!;
  assert.equal(bankProf.items.find((i) => i.key === 'roce')?.status, 'Not applicable');
  const bankLiq = bank.find((g) => g.category === 'Liquidity')!;
  assert.equal(bankLiq.items.find((i) => i.key === 'currentRatio')?.status, 'Not applicable');
  const bankVal = bank.find((g) => g.category === 'Valuation')!;
  assert.equal(bankVal.items.find((i) => i.key === 'evEbitda')?.status, 'Not applicable');
});

test('filterAndSortUniverseStocks supports ISIN, BSE scrip code, NSE symbol, SME segment, and null-last sorting', () => {
  const mk = (over: Partial<IndianEquitySummary>): IndianEquitySummary => ({
    isin: 'INE000A01000',
    name: 'Sample Corp',
    primarySymbol: 'SAMPLE',
    nseSymbol: 'SAMPLE',
    exchanges: 'NSE',
    marketSegment: 'Mainboard',
    securityType: 'Ordinary Equity',
    listingStatus: 'Active',
    yahooTicker: 'SAMPLE.NS',
    macroSector: 'Industrials',
    sector: 'Capital Goods',
    industry: 'Infrastructure & Engineering',
    basicIndustry: 'Heavy Engineering',
    industrySlug: 'infrastructure-and-engineering',
    marketCapCategory: 'Mid Cap',
    price: 500,
    changeAbs: 10,
    changePercent: 2.0,
    previousClose: 490,
    marketCapCr: 10000,
    pe: 20,
    pb: 3,
    roe: 15,
    roce: null,
    debtToEquity: 0.4,
    dividendYield: 1.2,
    revenueGrowth: 12,
    profitGrowth: 15,
    week52High: 600,
    week52Low: 400,
    volume: 100000,
    quoteStatus: 'closed',
    quoteUpdatedAt: '2026-12-09T10:00:00Z',
    ...over,
  });

  const universe: IndianEquitySummary[] = [
    mk({ isin: 'INE002A01018', name: 'Reliance Industries Limited', primarySymbol: 'RELIANCE', nseSymbol: 'RELIANCE', bseCode: '500325', exchanges: 'Both', marketCapCr: 1800000 }),
    mk({ isin: 'INE0KCM01010', name: 'Ekennis Software Service Limited', primarySymbol: 'EKENNIS', nseSymbol: undefined, bseSymbol: 'EKENNIS', bseCode: '543475', exchanges: 'BSE', marketSegment: 'SME', marketCapCr: null, price: null }),
    mk({ isin: 'INE999X01011', name: 'Suspended Test Ltd', primarySymbol: 'SUSPEND', exchanges: 'BSE', listingStatus: 'Suspended', marketCapCr: 200 }),
  ];

  // ActiveOnly hides suspended stocks by default
  const active = filterAndSortUniverseStocks(universe, {});
  assert.equal(active.length, 2);
  assert.equal(active[0].primarySymbol, 'RELIANCE'); // unquoted null pushed after RELIANCE

  // Search by BSE scrip code
  const byBseCode = filterAndSortUniverseStocks(universe, { q: '543475' });
  assert.equal(byBseCode.length, 1);
  assert.equal(byBseCode[0].primarySymbol, 'EKENNIS');

  // Search by ISIN
  const byIsin = filterAndSortUniverseStocks(universe, { q: 'INE002A01018' });
  assert.equal(byIsin.length, 1);
  assert.equal(byIsin[0].bseCode, '500325');

  // Filter SME segment
  const smeOnly = filterAndSortUniverseStocks(universe, { segment: 'SME' });
  assert.equal(smeOnly.length, 1);
  assert.equal(smeOnly[0].marketSegment, 'SME');
});

test('industryTaxonomy and classifyMarketCap maintain consistent hierarchy and bounds', () => {
  assert.equal(classifyMarketCap(25000), 'Large Cap');
  assert.equal(classifyMarketCap(8000), 'Mid Cap');
  assert.equal(classifyMarketCap(1200), 'Small Cap');
  assert.equal(classifyMarketCap(150), 'Micro Cap');
  assert.equal(classifyMarketCap(null), 'Unclassified');

  const h = mapToNorthManIndustryHierarchy({
    companyName: 'Hindustan Aeronautics',
    northmanIndexId: 'defense',
    northmanSector: 'Aerospace & Defence',
  });
  assert.equal(h.macroSector, 'Industrials');
  assert.equal(h.industry, 'Aerospace & Defense');
  assert.equal(slugifyIndustry(h.industry), 'aerospace-and-defense');
});
