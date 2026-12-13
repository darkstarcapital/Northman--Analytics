import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinedHeatmapLayout,
  computeSquarifiedTreemap,
  getHeatmapScaleBounds,
  getHeatmapTileColors,
  getHeatmapTileVisibility,
} from './treemap.ts';
import { resolveBenchmarkIndexRoute } from './indexMapping.ts';
import type { HeatmapStockNode } from '../types/heatmap.ts';

test('squarified treemap partitions container area proportionally without overlap or gaps', () => {
  const bounds = { x: 0, y: 0, width: 1000, height: 500 };
  const items = [
    { item: 'A', weight: 500 },
    { item: 'B', weight: 250 },
    { item: 'C', weight: 150 },
    { item: 'D', weight: 100 },
    { item: 'ZERO', weight: 0 },
    { item: 'NEG', weight: -10 },
  ];

  const rects = computeSquarifiedTreemap(items, bounds);
  assert.equal(rects.length, 4);

  const totalArea = rects.reduce((s, r) => s + r.width * r.height, 0);
  assert.ok(Math.abs(totalArea - 500_000) < 1e-3, `Expected area 500000, got ${totalArea}`);

  const rectA = rects.find((r) => r.item === 'A')!;
  const rectD = rects.find((r) => r.item === 'D')!;
  assert.ok(Math.abs((rectA.width * rectA.height) / (rectD.width * rectD.height) - 5) < 1e-6);

  // Check zero overlap and strict boundary containment
  for (let i = 0; i < rects.length; i += 1) {
    const a = rects[i];
    assert.ok(a.x >= -1e-6 && a.y >= -1e-6);
    assert.ok(a.x + a.width <= bounds.width + 1e-6);
    assert.ok(a.y + a.height <= bounds.height + 1e-6);
    for (let j = i + 1; j < rects.length; j += 1) {
      const b = rects[j];
      const overlapX = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
      const overlapY = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
      assert.ok(overlapX * overlapY < 1e-3, `Unexpected overlap between ${a.item} and ${b.item}`);
    }
  }
});

test('combined heatmap groups stocks inside proportional sector boxes', () => {
  const sampleStocks: HeatmapStockNode[] = [
    {
      id: 'AAPL',
      market: 'global',
      symbol: 'AAPL',
      routeSymbol: 'AAPL',
      name: 'Apple Inc.',
      exchange: 'NASDAQ',
      country: 'United States',
      sector: 'Technology',
      industry: 'Consumer Electronics',
      currency: 'USD',
      price: 230,
      priceInr: 19550,
      changePercent: 2.0,
      changeAbs: 4.5,
      marketCapWeight: 3_000_000_000_000,
      marketCapNative: 3_000_000_000_000,
      marketCapInrCr: 25500000,
      capBucket: 'Large Cap',
      volume: 45_000_000,
      lastUpdated: '2026-12-10T00:00:00Z',
      route: '/research?market=global&symbol=AAPL',
    },
    {
      id: 'MSFT',
      market: 'global',
      symbol: 'MSFT',
      routeSymbol: 'MSFT',
      name: 'Microsoft Corp.',
      exchange: 'NASDAQ',
      country: 'United States',
      sector: 'Technology',
      industry: 'Infrastructure Software',
      currency: 'USD',
      price: 420,
      priceInr: 35700,
      changePercent: 1.0,
      changeAbs: 4.2,
      marketCapWeight: 3_000_000_000_000,
      marketCapNative: 3_000_000_000_000,
      marketCapInrCr: 25500000,
      capBucket: 'Large Cap',
      volume: 20_000_000,
      lastUpdated: '2026-12-10T00:00:00Z',
      route: '/research?market=global&symbol=MSFT',
    },
    {
      id: 'JPM',
      market: 'global',
      symbol: 'JPM',
      routeSymbol: 'JPM',
      name: 'JPMorgan Chase',
      exchange: 'NYSE',
      country: 'United States',
      sector: 'Financials',
      industry: 'Diversified Banks',
      currency: 'USD',
      price: 240,
      priceInr: 20400,
      changePercent: -1.5,
      changeAbs: -3.6,
      marketCapWeight: 2_000_000_000_000,
      marketCapNative: 2_000_000_000_000,
      marketCapInrCr: 17000000,
      capBucket: 'Large Cap',
      volume: 10_000_000,
      lastUpdated: '2026-12-10T00:00:00Z',
      route: '/research?market=global&symbol=JPM',
    },
  ];

  const groups = buildCombinedHeatmapLayout(sampleStocks, { x: 0, y: 0, width: 800, height: 400 });
  assert.equal(groups.length, 2);
  const tech = groups.find((g) => g.sector.name === 'Technology')!;
  const fin = groups.find((g) => g.sector.name === 'Financials')!;
  assert.equal(tech.children.length, 2);
  assert.equal(fin.children.length, 1);
  assert.equal(tech.sector.changePercent, 1.5);
  assert.ok(Math.abs((tech.box.width * tech.box.height) / (fin.box.width * fin.box.height) - 3) < 1e-6);
});

test('heatmap color scale and tile visibility adapt to period and pixel size', () => {
  const scale1D = getHeatmapScaleBounds('1D');
  const scale1Y = getHeatmapScaleBounds('1Y');
  assert.equal(scale1D.maxAbsPct, 4);
  assert.equal(scale1Y.maxAbsPct, 40);

  const flat = getHeatmapTileColors(0.02, '1D');
  assert.equal(flat.bg, '#161A1E');
  const strongUp = getHeatmapTileColors(3.8, '1D');
  assert.equal(strongUp.border, '#00D084');
  const strongDown = getHeatmapTileColors(-3.8, '1D');
  assert.equal(strongDown.border, '#FF4567');

  assert.equal(getHeatmapTileVisibility(160, 100), 'full');
  assert.equal(getHeatmapTileVisibility(80, 50), 'compact');
  assert.equal(getHeatmapTileVisibility(45, 25), 'ticker');
  assert.equal(getHeatmapTileVisibility(24, 18), 'micro');
});

test('index route resolver maps Indian, Global, and NorthMan benchmarks cleanly', () => {
  assert.equal(resolveBenchmarkIndexRoute('nifty50'), '/markets/indices/nifty-50');
  assert.equal(resolveBenchmarkIndexRoute('sensex'), '/markets/indices/bse-sensex');
  assert.equal(resolveBenchmarkIndexRoute('sp500'), '/global/indices/sp500');
  assert.equal(resolveBenchmarkIndexRoute('nasdaq100'), '/global/indices/nasdaq100');
  assert.equal(resolveBenchmarkIndexRoute('defense'), '/index/defense');
  assert.equal(resolveBenchmarkIndexRoute(undefined, 'FTSE 100'), '/global/indices/ftse100');
});
