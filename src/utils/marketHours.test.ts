import assert from 'node:assert/strict';
import test from 'node:test';
import { getExchangeMarketStatus } from './marketHours';

test('IST midnight weekday: India closed while US regular session is open', () => {
  // 2026-12-29 00:00 IST == 2026-12-28 18:30 UTC (Monday) == 13:30 EST (US open)
  const istMidnightMs = Date.parse('2026-12-28T18:30:00.000Z');

  const nifty = getExchangeMarketStatus('nifty50', 'NIFTY 50', 'IN', istMidnightMs);
  assert.equal(nifty.country, 'India');
  assert.equal(nifty.isOpen, false);
  assert.equal(nifty.label, 'Closed');

  const sp500 = getExchangeMarketStatus('sp500', 'S&P 500', 'US', istMidnightMs);
  assert.equal(sp500.country, 'US');
  assert.equal(sp500.isOpen, true);
  assert.equal(sp500.label, 'Open');

  const nasdaq = getExchangeMarketStatus('nasdaq', 'NASDAQ', 'US', istMidnightMs);
  assert.equal(nasdaq.country, 'US');
  assert.equal(nasdaq.isOpen, true);
  assert.equal(nasdaq.label, 'Open');

  const ftse = getExchangeMarketStatus('ftse100', 'FTSE 100', 'UK', istMidnightMs);
  assert.equal(ftse.country, 'UK');
  assert.equal(ftse.isOpen, false);

  const nikkei = getExchangeMarketStatus('nikkei225', 'NIKKEI 225', 'JP', istMidnightMs);
  assert.equal(nikkei.country, 'Japan');
  assert.equal(nikkei.isOpen, false);
});

test('India regular market hours evaluate open, Nikkei lunch break evaluates closed', () => {
  // Tuesday 2026-12-29 05:00 UTC == 10:30 IST (NSE Open), 14:00 JST (TSE Open)
  const indiaOpenMs = Date.parse('2026-12-29T05:00:00.000Z');
  assert.equal(getExchangeMarketStatus('sensex', 'SENSEX', 'IN', indiaOpenMs).isOpen, true);
  assert.equal(getExchangeMarketStatus('nikkei225', 'NIKKEI 225', 'JP', indiaOpenMs).isOpen, true);

  // Tuesday 2026-12-29 03:00 UTC == 12:00 JST (TSE lunch break)
  const tokyoLunchMs = Date.parse('2026-12-29T03:00:00.000Z');
  assert.equal(getExchangeMarketStatus('nikkei225', 'NIKKEI 225', 'JP', tokyoLunchMs).isOpen, false);
});
