import type { FxRateQuote, FxRatesSnapshot, HistoricalFxPoint } from '../../src/types/global.ts';
import { fetchYahooBatchQuotes } from './yahooSession.ts';

const FX_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'HKD', 'SGD', 'KRW', 'CNY'];
const FX_TTL_MS = 2 * 60 * 1000;
const HIST_FX_TTL_MS = 6 * 60 * 60 * 1000;

let cachedSnapshot: { fetchedAt: number; data: FxRatesSnapshot } | null = null;
const histFxCache = new Map<string, { fetchedAt: number; points: HistoricalFxPoint[] }>();

interface FrankfurterLatest {
  amount?: number;
  base?: string;
  date?: string;
  rates?: Record<string, number>;
}

interface FrankfurterTimeseries {
  amount?: number;
  base?: string;
  start_date?: string;
  end_date?: string;
  rates?: Record<string, Record<string, number>>;
}

const YAHOO_FX_PAIR_MAP: Record<string, string> = {
  USD: 'USDINR=X',
  EUR: 'EURINR=X',
  GBP: 'GBPINR=X',
  JPY: 'JPYINR=X',
  CHF: 'CHFINR=X',
  CAD: 'CADINR=X',
  AUD: 'AUDINR=X',
  HKD: 'HKDINR=X',
  SGD: 'SGDINR=X',
};

export async function getFxRatesSnapshot(): Promise<FxRatesSnapshot> {
  if (cachedSnapshot && Date.now() - cachedSnapshot.fetchedAt < FX_TTL_MS) {
    return cachedSnapshot.data;
  }

  const nowIso = new Date().toISOString();
  let frankfurter: FrankfurterLatest | null = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const symbols = ['INR', ...FX_CURRENCIES.filter((c) => c !== 'USD')].join(',');
    const res = await fetch(
      `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${encodeURIComponent(symbols)}`,
      { signal: controller.signal, headers: { 'User-Agent': 'NorthManAnalytics/1.0' } }
    );
    clearTimeout(timer);
    if (res.ok) {
      frankfurter = (await res.json()) as FrankfurterLatest;
    }
  } catch {
    frankfurter = null;
  }

  const yahooMap = await fetchYahooBatchQuotes(Object.values(YAHOO_FX_PAIR_MAP));

  const ratesByCurrency: Record<string, FxRateQuote> = {
    INR: {
      pair: 'INR/INR',
      baseCurrency: 'INR',
      quoteCurrency: 'INR',
      rate: 1,
      previousRate: 1,
      changePercent: 0,
      referenceDate: nowIso.slice(0, 10),
      fetchedAt: nowIso,
      source: 'Domestic Currency',
      status: 'live',
      delayNote: 'Base currency',
    },
  };

  const usdToInrEcb = frankfurter?.rates?.INR;
  const ecbDate = frankfurter?.date ?? nowIso.slice(0, 10);

  for (const cur of FX_CURRENCIES) {
    const ySym = YAHOO_FX_PAIR_MAP[cur];
    const yQuote = ySym ? yahooMap.get(ySym) : undefined;
    const yPrice = typeof yQuote?.regularMarketPrice === 'number' && yQuote.regularMarketPrice > 0
      ? yQuote.regularMarketPrice
      : null;

    if (yPrice !== null) {
      const prev =
        typeof yQuote?.regularMarketPreviousClose === 'number' && yQuote.regularMarketPreviousClose > 0
          ? yQuote.regularMarketPreviousClose
          : null;
      const chgPct =
        typeof yQuote?.regularMarketChangePercent === 'number'
          ? Number(yQuote.regularMarketChangePercent.toFixed(2))
          : prev
            ? Number((((yPrice - prev) / prev) * 100).toFixed(2))
            : null;
      ratesByCurrency[cur] = {
        pair: `${cur}/INR`,
        baseCurrency: cur,
        quoteCurrency: 'INR',
        rate: Number(yPrice.toFixed(4)),
        previousRate: prev ? Number(prev.toFixed(4)) : null,
        changePercent: chgPct,
        referenceDate: nowIso.slice(0, 10),
        fetchedAt: nowIso,
        source: 'Yahoo FX Cross (Delayed Reference)',
        status: 'delayed',
        delayNote: 'Delayed indicative cross rate',
      };
      continue;
    }

    // Derive cross rate from ECB Frankfurter reference
    if (typeof usdToInrEcb === 'number' && usdToInrEcb > 0) {
      let crossRate: number | null = null;
      if (cur === 'USD') {
        crossRate = usdToInrEcb;
      } else {
        const usdPerTarget = frankfurter?.rates?.[cur];
        if (typeof usdPerTarget === 'number' && usdPerTarget > 0) {
          crossRate = usdToInrEcb / usdPerTarget;
        }
      }
      if (crossRate !== null) {
        ratesByCurrency[cur] = {
          pair: `${cur}/INR`,
          baseCurrency: cur,
          quoteCurrency: 'INR',
          rate: Number(crossRate.toFixed(4)),
          previousRate: null,
          changePercent: null,
          referenceDate: ecbDate,
          fetchedAt: nowIso,
          source: 'ECB / Frankfurter Daily Reference',
          status: 'closed',
          delayNote: `ECB fixing (${ecbDate})`,
        };
      }
    }
  }

  const usdInr = ratesByCurrency.USD ?? null;

  // If all feeds failed cleanly return stale cache if present, or honest unavailable envelope
  if (!usdInr && cachedSnapshot) {
    return {
      ...cachedSnapshot.data,
      usdInr: cachedSnapshot.data.usdInr
        ? { ...cachedSnapshot.data.usdInr, status: 'stale', delayNote: 'Cached reference (live FX temporarily unreachable)' }
        : null,
      quality: {
        ...cachedSnapshot.data.quality,
        status: 'Stale data',
        note: 'Using last verified FX snapshot while upstream FX feeds recover.',
      },
    };
  }

  const snapshot: FxRatesSnapshot = {
    baseQuote: 'INR',
    usdInr,
    ratesByCurrency,
    lastUpdated: nowIso,
    quality: {
      source: usdInr?.source ?? 'FX Reference Unavailable',
      reportingPeriod: usdInr?.referenceDate ?? nowIso.slice(0, 10),
      lastUpdated: nowIso,
      frequency: usdInr?.status === 'delayed' ? 'Real-Time / Intraday' : 'Daily',
      unit: 'INR per 1 unit of foreign currency',
      status: usdInr ? 'Available' : 'Insufficient data',
      note: usdInr
        ? `Indicative INR equivalents computed using ${usdInr.pair} = ₹${usdInr.rate.toFixed(2)} (${usdInr.source}).`
        : 'FX conversion feed is currently unreachable; native currencies remain displayed without fabricated INR conversion.',
    },
  };

  if (usdInr) {
    cachedSnapshot = { fetchedAt: Date.now(), data: snapshot };
  }
  return snapshot;
}

export async function getHistoricalFxSeries(
  baseCurrency: string,
  startDate: string,
  endDate: string
): Promise<{ points: HistoricalFxPoint[]; source: string; note: string }> {
  const cur = (baseCurrency || 'USD').toUpperCase();
  if (cur === 'INR') {
    return {
      points: [
        { date: startDate, rate: 1 },
        { date: endDate, rate: 1 },
      ],
      source: 'Domestic Currency',
      note: 'Already denominated in INR.',
    };
  }

  const cacheKey = `${cur}:${startDate}:${endDate}`;
  const hit = histFxCache.get(cacheKey);
  if (hit && Date.now() - hit.fetchedAt < HIST_FX_TTL_MS) {
    return {
      points: hit.points,
      source: 'ECB / Frankfurter Historical FX',
      note: `Daily historical ${cur}/INR fixing rates (${hit.points.length} sessions).`,
    };
  }

  // Frankfurter supports direct base currency for ECB currencies
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const url = `https://api.frankfurter.dev/v1/${encodeURIComponent(startDate)}..${encodeURIComponent(endDate)}?base=${encodeURIComponent(cur)}&symbols=INR`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'NorthManAnalytics/1.0' },
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as FrankfurterTimeseries;
      const pts: HistoricalFxPoint[] = [];
      for (const [date, rates] of Object.entries(json.rates ?? {})) {
        const rate = rates?.INR;
        if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
          pts.push({ date, rate });
        }
      }
      pts.sort((a, b) => a.date.localeCompare(b.date));
      if (pts.length > 0) {
        histFxCache.set(cacheKey, { fetchedAt: Date.now(), points: pts });
        return {
          points: pts,
          source: 'ECB / Frankfurter Historical FX',
          note: `Date-matched historical ${cur}/INR closing fixings (${pts.length} dates).`,
        };
      }
    }
  } catch {
    // Fall through to Yahoo historical FX chart
  }

  // Fallback for non-ECB historical pairs via Yahoo Finance {CUR}INR=X chart
  try {
    const yPair = `${cur}INR=X`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const p1 = Math.floor(Date.parse(startDate) / 1000) || 1262304000;
    const p2 = Math.floor(Date.parse(endDate) / 1000) + 86400;
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yPair)}?period1=${p1}&period2=${p2}&interval=1d`,
      { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: { quote?: Array<{ close?: Array<number | null> }> };
          }>;
        };
      };
      const result = json?.chart?.result?.[0];
      const ts = result?.timestamp ?? [];
      const closes = result?.indicators?.quote?.[0]?.close ?? [];
      const pts: HistoricalFxPoint[] = [];
      for (let i = 0; i < ts.length; i++) {
        const c = closes[i];
        if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
          pts.push({
            date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
            rate: Number(c.toFixed(4)),
          });
        }
      }
      if (pts.length > 0) {
        histFxCache.set(cacheKey, { fetchedAt: Date.now(), points: pts });
        return {
          points: pts,
          source: `Yahoo Historical FX (${yPair})`,
          note: `Date-matched historical ${cur}/INR rates (${pts.length} sessions).`,
        };
      }
    }
  } catch {
    // Unavailable
  }

  return {
    points: [],
    source: 'Historical FX Unavailable',
    note: `Historical ${cur}/INR rates are unavailable for this horizon.`,
  };
}
