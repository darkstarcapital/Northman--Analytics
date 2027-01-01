interface YahooSession {
  cookie: string;
  crumb: string;
  fetchedAt: number;
}

const SESSION_TTL_MS = 20 * 60 * 1000;
let cachedSession: YahooSession | null = null;
let sessionPromise: Promise<YahooSession | null> | null = null;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export async function getYahooSession(forceRefresh = false): Promise<YahooSession | null> {
  if (!forceRefresh && cachedSession && Date.now() - cachedSession.fetchedAt < SESSION_TTL_MS) {
    return cachedSession;
  }
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const cRes = await fetch('https://fc.yahoo.com', {
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'manual',
        signal: controller.signal,
      });
      const rawCookies =
        typeof (cRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
          ? (cRes.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
          : [cRes.headers.get('set-cookie')].filter((v): v is string => Boolean(v));
      const cookie = rawCookies.map((c) => c.split(';')[0]).join('; ');
      if (!cookie) return null;

      const crumbRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
        headers: { 'User-Agent': USER_AGENT, Cookie: cookie },
        signal: controller.signal,
      });
      if (!crumbRes.ok) return null;
      const crumb = (await crumbRes.text()).trim();
      if (!crumb) return null;

      cachedSession = { cookie, crumb, fetchedAt: Date.now() };
      return cachedSession;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      sessionPromise = null;
    }
  })();

  return sessionPromise;
}

export interface YahooQuoteRaw {
  symbol: string;
  shortName?: string;
  longName?: string;
  regularMarketPrice?: number;
  regularMarketChange?: number;
  regularMarketChangePercent?: number;
  regularMarketPreviousClose?: number;
  regularMarketOpen?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  regularMarketVolume?: number;
  regularMarketTime?: number;
  averageDailyVolume3Month?: number;
  marketCap?: number;
  trailingPE?: number;
  priceToBook?: number;
  dividendYield?: number;
  trailingAnnualDividendYield?: number;
  epsTrailingTwelveMonths?: number;
  bookValue?: number;
  marketState?: string;
}

export async function fetchYahooBatchQuotes(symbols: string[]): Promise<Map<string, YahooQuoteRaw>> {
  const out = new Map<string, YahooQuoteRaw>();
  const unique = Array.from(new Set(symbols.filter(Boolean)));
  if (unique.length === 0) return out;

  const session = await getYahooSession();
  if (!session) return out;

  const CHUNK = 55;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(slice.join(','))}&crumb=${encodeURIComponent(session.crumb)}`;
      let res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Cookie: session.cookie },
        signal: controller.signal,
      });
      if (res.status === 401) {
        const refreshed = await getYahooSession(true);
        if (refreshed) {
          res = await fetch(
            `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(slice.join(','))}&crumb=${encodeURIComponent(refreshed.crumb)}`,
            {
              headers: { 'User-Agent': USER_AGENT, Cookie: refreshed.cookie },
              signal: controller.signal,
            }
          );
        }
      }
      if (!res.ok) continue;
      const json = (await res.json()) as {
        quoteResponse?: { result?: YahooQuoteRaw[] };
      };
      for (const item of json?.quoteResponse?.result ?? []) {
        if (item?.symbol) {
          out.set(item.symbol, item);
        }
      }
    } catch {
      // Non-fatal per batch
    } finally {
      clearTimeout(timer);
    }
  }

  return out;
}

export async function fetchYahooQuoteSummary(
  yahooTicker: string,
  modules: string[]
): Promise<Record<string, unknown> | null> {
  const session = await getYahooSession();
  if (!session) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(yahooTicker)}?modules=${encodeURIComponent(modules.join(','))}&crumb=${encodeURIComponent(session.crumb)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Cookie: session.cookie },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      quoteSummary?: { result?: Record<string, unknown>[] };
    };
    return json?.quoteSummary?.result?.[0] ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchYahooFundamentalsTimeseries(
  yahooTicker: string,
  types: string[]
): Promise<Map<string, { asOfDate: string; value: number }[]>> {
  const map = new Map<string, { asOfDate: string; value: number }[]>();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const period1 = 1420070400; // 2015-01-01
    const period2 = Math.floor(Date.now() / 1000) + 86400 * 365;
    const url = `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(yahooTicker)}?type=${encodeURIComponent(types.join(','))}&period1=${period1}&period2=${period2}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return map;
    const json = (await res.json()) as {
      timeseries?: {
        result?: Array<Record<string, unknown> & { meta?: { type?: string[] } }>;
      };
    };
    for (const entry of json?.timeseries?.result ?? []) {
      const key = entry?.meta?.type?.[0];
      if (!key) continue;
      const arr = entry[key];
      if (!Array.isArray(arr)) continue;
      const cleaned: { asOfDate: string; value: number }[] = [];
      for (const pt of arr) {
        if (!pt || typeof pt !== 'object') continue;
        const pRec = pt as { asOfDate?: unknown; reportedValue?: { raw?: unknown } };
        if (typeof pRec.asOfDate === 'string' && typeof pRec.reportedValue?.raw === 'number' && Number.isFinite(pRec.reportedValue.raw)) {
          cleaned.push({ asOfDate: pRec.asOfDate, value: pRec.reportedValue.raw });
        }
      }
      if (cleaned.length > 0) {
        cleaned.sort((a, b) => b.asOfDate.localeCompare(a.asOfDate));
        map.set(key, cleaned);
      }
    }
    return map;
  } catch {
    return map;
  } finally {
    clearTimeout(timer);
  }
}

export interface YahooChartResult {
  meta?: {
    regularMarketPrice?: number;
    previousClose?: number;
    chartPreviousClose?: number;
    symbol?: string;
  };
  timestamp?: number[];
  indicators?: {
    quote?: Array<{
      open?: Array<number | null>;
      high?: Array<number | null>;
      low?: Array<number | null>;
      close?: Array<number | null>;
      volume?: Array<number | null>;
    }>;
    adjclose?: Array<{
      adjclose?: Array<number | null>;
    }>;
  };
  events?: {
    dividends?: Record<string, { amount?: number; date?: number }>;
    splits?: Record<string, { numerator?: number; denominator?: number; splitRatio?: string; date?: number }>;
  };
}

export async function fetchYahooChart(
  yahooTicker: string,
  range: string,
  interval: string,
  includeEvents = false
): Promise<YahooChartResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const eventsParam = includeEvents ? '&events=div,splits' : '';
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooTicker)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}${eventsParam}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { chart?: { result?: YahooChartResult[] } };
    return json?.chart?.result?.[0] ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
