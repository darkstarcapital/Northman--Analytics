import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatINR,
  formatCrores,
  formatSignedPercent,
  formatSignedNumber,
  cleanTickerSymbol,
} from './formatters';
import {
  computeTopMovers,
  computeMarketBreadth,
  filterConstituents,
  calculatePortfolioMetrics,
  filterNewsArticles,
} from './marketMath';
import type { Constituent, NewsArticle, PortfolioHoldingInput } from '../types/terminal';

test('Indian number and currency formatting formats lakhs and crores accurately', () => {
  assert.equal(formatINR(125450), '₹1,25,450.00');
  assert.equal(formatINR(-4250.5), '-₹4,250.50');
  assert.equal(formatCrores(842650), '₹8,42,650 Cr');
  assert.equal(formatSignedPercent(2.45), '+2.45%');
  assert.equal(formatSignedPercent(-1.28), '-1.28%');
  assert.equal(formatSignedNumber(2699.95), '+2,699.95');
});

test('cleanTickerSymbol strips NSE_EQ pipe prefix safely', () => {
  assert.equal(cleanTickerSymbol('NSE_EQ|INE009A01021'), 'INE009A01021');
  assert.equal(cleanTickerSymbol('HAL'), 'HAL');
});

const sampleConstituents: Constituent[] = [
  {
    symbol: 'HAL',
    name: 'Hindustan Aeronautics',
    price: 4215,
    changePercent: 3.14,
    changeAbs: 128.3,
    weight: 21.5,
    marketCapCr: 281900,
    category: 'Core Defence',
    sector: 'Aerospace & Defence',
    indexId: 'defense',
  },
  {
    symbol: 'BEL',
    name: 'Bharat Electronics',
    price: 287.65,
    changePercent: 2.67,
    changeAbs: 7.48,
    weight: 16.4,
    marketCapCr: 210200,
    category: 'Core Defence',
    sector: 'Defence Electronics',
    indexId: 'defense',
  },
  {
    symbol: 'BDL',
    name: 'Bharat Dynamics',
    price: 1120,
    changePercent: 1.12,
    changeAbs: 12.4,
    weight: 8.2,
    marketCapCr: 41000,
    category: 'Core Defence',
    sector: 'Missiles & Systems',
    indexId: 'defense',
  },
  {
    symbol: 'COCHINSHIP',
    name: 'Cochin Shipyard',
    price: 1540,
    changePercent: -1.2,
    changeAbs: -18.7,
    weight: 5.4,
    marketCapCr: 40500,
    category: 'Strategic Defence',
    sector: 'Naval Shipbuilding',
    indexId: 'defense',
  },
  {
    symbol: 'MAZDOCK',
    name: 'Mazagon Dock Shipbuilders',
    price: 2290,
    changePercent: -0.95,
    changeAbs: -21.95,
    weight: 6.1,
    marketCapCr: 92300,
    category: 'Core Defence',
    sector: 'Naval Shipbuilding',
    indexId: 'defense',
  },
];

test('computeTopMovers strictly separates positive gainers and negative losers', () => {
  const { gainers, losers } = computeTopMovers(sampleConstituents, 3);
  assert.deepEqual(
    gainers.map((g) => g.symbol),
    ['HAL', 'BEL', 'BDL']
  );
  assert.deepEqual(
    losers.map((l) => l.symbol),
    ['COCHINSHIP', 'MAZDOCK']
  );
  assert.equal(
    losers.some((l) => l.changePercent >= 0),
    false
  );
});

test('computeMarketBreadth counts advances and declines accurately', () => {
  const breadth = computeMarketBreadth(sampleConstituents);
  assert.equal(breadth.advances, 3);
  assert.equal(breadth.declines, 2);
  assert.equal(breadth.unchanged, 0);
  assert.equal(breadth.advanceRatio, 60);
});

test('filterConstituents filters by search query and category', () => {
  assert.equal(filterConstituents(sampleConstituents, 'ship').length, 2);
  assert.equal(filterConstituents(sampleConstituents, '', 'Strategic Defence').length, 1);
});

test('calculatePortfolioMetrics computes invested, current value, P&L, and sector allocation', () => {
  const holdings: PortfolioHoldingInput[] = [
    { id: '1', symbol: 'HAL', name: 'Hindustan Aeronautics', quantity: 10, avgPrice: 4000, addedAt: '2026-01-01' },
    { id: '2', symbol: 'INFY', name: 'Infosys', quantity: 20, avgPrice: 1500, addedAt: '2026-01-01' },
  ];
  const catalog = {
    HAL: { price: 4215, changePercent: 3.14, sector: 'Aerospace & Defence' },
    INFY: { price: 1450, changePercent: 1.2, sector: 'IT Software & Consulting' },
  };

  const summary = calculatePortfolioMetrics(holdings, catalog);
  assert.equal(summary.totalInvested, 70000);
  assert.equal(summary.currentValue, 71150);
  assert.equal(summary.totalPnlAbs, 1150);
  assert.equal(summary.holdingsCount, 2);
  assert.equal(summary.sectorAllocation.length, 2);
  assert.equal(Math.round(summary.valuations[0].allocationPercent + summary.valuations[1].allocationPercent), 100);
});

test('filterNewsArticles filters by category and search query', () => {
  const articles: NewsArticle[] = [
    {
      id: '1',
      title: 'HAL secures major avionics upgrade contract',
      summary: 'Defence PSU expands order book.',
      source: 'LiveMint',
      publishedAt: '2026-12-08T08:00:00Z',
      timestampMs: 2000,
      category: 'Defense & Banking',
      tags: ['HAL', 'Defense'],
      url: 'https://example.com/1',
    },
    {
      id: '2',
      title: 'RBI holds repo rate steady',
      summary: 'Monetary policy committee maintains neutral stance.',
      source: 'Economic Times',
      publishedAt: '2026-12-08T07:00:00Z',
      timestampMs: 1000,
      category: 'Economy',
      tags: ['RBI', 'Policy'],
      url: 'https://example.com/2',
    },
  ];

  assert.equal(filterNewsArticles(articles, 'Defense & Banking', '').length, 1);
  assert.equal(filterNewsArticles(articles, 'All', 'repo').length, 1);
});

import { computeSectorHeatmap, getRollingNewsWindow, selectTickerEquities } from './marketMath';
import { NORTHMAN_INDICES_SEED, ALL_CONSTITUENTS } from '../data/indicesData';

test('computeSectorHeatmap computes supported primary sectors accurately', () => {
  const indexList = [
    NORTHMAN_INDICES_SEED.defense,
    NORTHMAN_INDICES_SEED.bank,
    NORTHMAN_INDICES_SEED.it,
  ];
  const summary = computeSectorHeatmap(indexList, 'sectors');
  assert.equal(summary.tiles.length, 3);
  assert.deepEqual(
    summary.tiles.map((t) => t.indexCode),
    ['NM-DEF', 'NM-BNK', 'NM-IT']
  );
  assert.equal(summary.positiveCount, 3);
  assert.equal(
    summary.totalAdvances + summary.totalDeclines + summary.totalUnchanged,
    ALL_CONSTITUENTS.length
  );
});

test('computeSectorHeatmap segments mode derives negative Naval Shipbuilding and positive Core Defence from real constituents', () => {
  const indexList = [
    NORTHMAN_INDICES_SEED.defense,
    NORTHMAN_INDICES_SEED.bank,
    NORTHMAN_INDICES_SEED.it,
  ];
  const summary = computeSectorHeatmap(indexList, 'segments');
  assert.equal(summary.tiles.length, 8);
  const naval = summary.tiles.find((t) => t.id === 'seg-naval');
  const coreDef = summary.tiles.find((t) => t.id === 'seg-core-defence');
  assert.ok(naval);
  assert.ok(coreDef);
  assert.equal(naval.advances, 0);
  assert.equal(naval.declines, 3);
  assert.ok(naval.changePercent < 0);
  assert.ok(coreDef.changePercent > 0);
});

test('selectTickerEquities interleaves symbols across all indices without duplicates', () => {
  const selected = selectTickerEquities(ALL_CONSTITUENTS, 12);
  assert.equal(selected.length, 12);
  const symbols = new Set(selected.map((s) => s.symbol));
  assert.equal(symbols.size, 12);
  assert.equal(selected[0].indexId, 'defense');
  assert.equal(selected[1].indexId, 'bank');
  assert.equal(selected[2].indexId, 'it');
});

test('getRollingNewsWindow wraps smoothly and never duplicates on short feeds', () => {
  const sample = ['A', 'B', 'C', 'D', 'E'];
  assert.deepEqual(getRollingNewsWindow(sample, 0, 4), ['A', 'B', 'C', 'D']);
  assert.deepEqual(getRollingNewsWindow(sample, 3, 4), ['D', 'E', 'A', 'B']);
  assert.deepEqual(getRollingNewsWindow(sample, -1, 3), ['E', 'A', 'B']);
  assert.deepEqual(getRollingNewsWindow(['X', 'Y'], 0, 4), ['X', 'Y']);
  assert.deepEqual(getRollingNewsWindow([], 0, 3), []);
});
