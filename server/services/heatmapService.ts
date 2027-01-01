import type { IndianEquitySummary } from '../../src/types/equity.ts';
import type { GlobalSecuritySummary } from '../../src/types/global.ts';
import type {
  HeatmapApiResponse,
  HeatmapMarket,
  HeatmapPeriod,
  HeatmapSectorNode,
  HeatmapStockNode,
} from '../../src/types/heatmap.ts';
import { getFxRatesSnapshot } from './fxService.ts';
import { globalEquityService } from './globalEquityService.ts';
import { securityMaster } from './securityMaster.ts';
import { getLiveFeedSummary } from './marketData/liveQuoteOverlay.ts';
import { fetchYahooChart } from './yahooSession.ts';

interface HistoricalReturnCacheEntry {
  fetchedAt: number;
  returns: Partial<Record<Exclude<HeatmapPeriod, '1D'>, number>>;
}

const HISTORY_CACHE_TTL_MS = 15 * 60 * 1000;
const PAYLOAD_CACHE_TTL_MS = 90 * 1000;

const historyReturnsCache = new Map<string, HistoricalReturnCacheEntry>();
const payloadCache = new Map<string, { fetchedAt: number; data: HeatmapApiResponse }>();

const PRIORITY_INDIA_HEATMAP_SYMBOLS = [
  'RELIANCE', 'TCS', 'HDFCBANK', 'BHARTIARTL', 'ICICIBANK', 'INFY', 'SBIN', 'HINDUNILVR',
  'ITC', 'LT', 'BAJFINANCE', 'KOTAKBANK', 'HCLTECH', 'SUNPHARMA', 'MARUTI', 'AXISBANK',
  'NTPC', 'ULTRACEMCO', 'TITAN', 'ONGC', 'TATAMOTORS', 'ADANIENT', 'POWERGRID', 'HAL',
  'M&M', 'WIPRO', 'COALINDIA', 'JSWSTEEL', 'BAJAJFINSV', 'ADANIPORTS', 'ASIANPAINT', 'BEL',
  'TATASTEEL', 'TRENT', 'ZOMATO', 'ETERNAL', 'DMART', 'NESTLEIND', 'SIEMENS', 'DLF',
  'VBL', 'IRFC', 'IOC', 'BPCL', 'HINDALCO', 'GRASIM', 'DIVISLAB', 'CIPLA', 'DRREDDY',
  'TECHM', 'BRITANNIA', 'INDIGO', 'PIDILITIND', 'APOLLOHOSP', 'EICHERMOT', 'TVSMOTOR',
  'BAJAJ-AUTO', 'HEROMOTOCO', 'ABB', 'CGPOWER', 'MAZDOCK', 'BDL', 'SOLARINDS',
  'COCHINSHIP', 'COFORGE', 'BSE', 'MCX', 'CDSL', 'BHARATFORG', 'TATAPOWER', 'GAIL',
];

function computePeriodReturnsFromDailyCloses(
  timestamps: number[],
  closes: Array<number | null>
): Partial<Record<Exclude<HeatmapPeriod, '1D'>, number>> {
  const valid: Array<{ ts: number; close: number }> = [];
  for (let i = 0; i < timestamps.length; i += 1) {
    const c = closes[i];
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
      valid.push({ ts: timestamps[i], close: c });
    }
  }
  if (valid.length < 2) return {};

  const latest = valid[valid.length - 1];
  const latestSec = latest.ts;
  const pickReturnForDays = (days: number): number | undefined => {
    const targetSec = latestSec - days * 86400;
    // Pick closest trading bar at or before targetSec; if series starts slightly after, fall back only within 20% window
    let candidate: { ts: number; close: number } | null = null;
    for (let i = valid.length - 2; i >= 0; i -= 1) {
      if (valid[i].ts <= targetSec) {
        candidate = valid[i];
        break;
      }
    }
    if (!candidate) {
      const oldest = valid[0];
      const actualSpanDays = (latestSec - oldest.ts) / 86400;
      if (actualSpanDays >= days * 0.72) {
        candidate = oldest;
      }
    }
    if (!candidate || candidate.close <= 0) return undefined;
    return Number((((latest.close - candidate.close) / candidate.close) * 100).toFixed(2));
  };

  const out: Partial<Record<Exclude<HeatmapPeriod, '1D'>, number>> = {};
  const r1W = pickReturnForDays(7);
  const r1M = pickReturnForDays(30);
  const r3M = pickReturnForDays(90);
  const r6M = pickReturnForDays(180);
  const r1Y = pickReturnForDays(360);
  if (r1W !== undefined) out['1W'] = r1W;
  if (r1M !== undefined) out['1M'] = r1M;
  if (r3M !== undefined) out['3M'] = r3M;
  if (r6M !== undefined) out['6M'] = r6M;
  if (r1Y !== undefined) out['1Y'] = r1Y;
  return out;
}

async function getHistoricalReturnForTicker(
  yahooTicker: string,
  period: Exclude<HeatmapPeriod, '1D'>
): Promise<number | null> {
  const cached = historyReturnsCache.get(yahooTicker);
  if (cached && Date.now() - cached.fetchedAt < HISTORY_CACHE_TTL_MS) {
    const v = cached.returns[period];
    return typeof v === 'number' ? v : null;
  }

  const chart = await fetchYahooChart(yahooTicker, '1y', '1d');
  const ts = chart?.timestamp ?? [];
  const closes = chart?.indicators?.quote?.[0]?.close ?? [];
  const returns = computePeriodReturnsFromDailyCloses(ts, closes);
  historyReturnsCache.set(yahooTicker, {
    fetchedAt: Date.now(),
    returns,
  });
  const v = returns[period];
  return typeof v === 'number' ? v : null;
}

async function resolveHistoricalReturnsBatch(
  tickers: string[],
  period: Exclude<HeatmapPeriod, '1D'>
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const CONCURRENCY = 8;
  for (let i = 0; i < tickers.length; i += CONCURRENCY) {
    const chunk = tickers.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      chunk.map(async (ticker) => ({
        ticker,
        ret: await getHistoricalReturnForTicker(ticker, period),
      }))
    );
    for (const item of settled) {
      if (item.ret !== null && Number.isFinite(item.ret)) {
        result.set(item.ticker, item.ret);
      }
    }
  }
  return result;
}

function classifyIndiaCapBucket(marketCapCr: number): 'Large Cap' | 'Mid Cap' | 'Small Cap' {
  if (marketCapCr >= 20000) return 'Large Cap';
  if (marketCapCr >= 5000) return 'Mid Cap';
  return 'Small Cap';
}

function classifyGlobalCapBucket(marketCapUsd: number): 'Large Cap' | 'Mid Cap' | 'Small Cap' {
  if (marketCapUsd >= 50_000_000_000) return 'Large Cap';
  if (marketCapUsd >= 10_000_000_000) return 'Mid Cap';
  return 'Small Cap';
}

function buildSectorNodes(stocks: HeatmapStockNode[]): HeatmapSectorNode[] {
  const bySector = new Map<string, HeatmapStockNode[]>();
  for (const s of stocks) {
    const arr = bySector.get(s.sector) ?? [];
    arr.push(s);
    bySector.set(s.sector, arr);
  }

  const nodes: HeatmapSectorNode[] = [];
  for (const [sectorName, list] of bySector.entries()) {
    const totalWeight = list.reduce((sum, s) => sum + s.marketCapWeight, 0);
    if (totalWeight <= 0) continue;
    const weightedRet =
      list.reduce((sum, s) => sum + s.changePercent * s.marketCapWeight, 0) / totalWeight;
    const totalInrCr = list.reduce((sum, s) => sum + (s.marketCapInrCr ?? 0), 0);
    const sorted = [...list].sort((a, b) => b.changePercent - a.changePercent);
    const advances = list.filter((s) => s.changePercent > 0).length;
    const declines = list.filter((s) => s.changePercent < 0).length;
    const slug = sectorName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    nodes.push({
      id: `sec-${slug}`,
      name: sectorName,
      slug,
      stockCount: list.length,
      advances,
      declines,
      totalMarketCapWeight: Number(totalWeight.toFixed(2)),
      totalMarketCapInrCr: totalInrCr > 0 ? Number(totalInrCr.toFixed(2)) : null,
      changePercent: Number(weightedRet.toFixed(2)),
      topStock: sorted[0]
        ? { symbol: sorted[0].symbol, changePercent: sorted[0].changePercent }
        : null,
      worstStock: sorted[sorted.length - 1]
        ? {
            symbol: sorted[sorted.length - 1].symbol,
            changePercent: sorted[sorted.length - 1].changePercent,
          }
        : null,
      route:
        list[0]?.market === 'india'
          ? `/markets/industries/${encodeURIComponent(slug)}`
          : `/research?market=global&symbol=${encodeURIComponent(sorted[0]?.routeSymbol ?? 'AAPL')}`,
    });
  }

  return nodes.sort((a, b) => b.totalMarketCapWeight - a.totalMarketCapWeight);
}

export async function getHeatmapPayload(
  market: HeatmapMarket = 'india',
  period: HeatmapPeriod = '1D'
): Promise<HeatmapApiResponse> {
  const cacheKey = `${market}:${period}`;
  const liveSummary = market === 'india' && period === '1D' ? getLiveFeedSummary() : null;
  const effectiveTtlMs = liveSummary?.hasFreshLiveTicks ? 5_000 : PAYLOAD_CACHE_TTL_MS;
  const cached = payloadCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < effectiveTtlMs) {
    return cached.data;
  }

  const nowIso = new Date().toISOString();
  const fxSnapshot = await getFxRatesSnapshot();
  const usdInr = fxSnapshot.usdInr?.rate ?? null;

  const mapIndiaCandidate = (
    rec: IndianEquitySummary,
    pct: number,
    weightOverrideUsd?: number
  ): HeatmapStockNode | null => {
    if (
      rec.price === null ||
      rec.marketCapCr === null ||
      rec.marketCapCr <= 0 ||
      !Number.isFinite(pct)
    ) {
      return null;
    }
    const weight = weightOverrideUsd ?? rec.marketCapCr;
    return {
      id: `IN:${rec.isin}`,
      market: 'india',
      symbol: rec.primarySymbol,
      routeSymbol: rec.primarySymbol,
      name: rec.name,
      exchange: rec.exchanges === 'Both' ? 'NSE·BSE' : rec.exchanges,
      country: 'India',
      sector: rec.sector,
      industry: rec.industry,
      currency: 'INR',
      price: rec.price,
      priceInr: rec.price,
      changePercent: Number(pct.toFixed(2)),
      changeAbs: period === '1D' ? rec.changeAbs : null,
      marketCapWeight: weight,
      marketCapNative: rec.marketCapCr * 1e7,
      marketCapInrCr: rec.marketCapCr,
      capBucket: classifyIndiaCapBucket(rec.marketCapCr),
      volume: rec.volume,
      lastUpdated: rec.quoteUpdatedAt ?? nowIso,
      route: `/research?market=india&symbol=${encodeURIComponent(rec.primarySymbol)}`,
    };
  };

  const mapGlobalCandidate = (
    rec: GlobalSecuritySummary,
    pct: number
  ): HeatmapStockNode | null => {
    if (
      rec.price === null ||
      rec.marketCap === null ||
      rec.marketCap <= 0 ||
      !Number.isFinite(pct)
    ) {
      return null;
    }
    // Convert native market cap to USD so cross-currency Global treemap areas share 1 uniform unit
    let mcapUsd = rec.marketCap;
    if (rec.currency.toUpperCase() !== 'USD') {
      const fxNativeToInr = rec.fxRateToInr;
      if (!fxNativeToInr || !usdInr || usdInr <= 0) {
        return null;
      }
      mcapUsd = (rec.marketCap * fxNativeToInr) / usdInr;
    }
    return {
      id: `GL:${rec.symbol}`,
      market: 'global',
      symbol: rec.displayTicker,
      routeSymbol: rec.symbol,
      name: rec.name,
      exchange: rec.exchange,
      country: rec.country,
      sector: rec.sector,
      industry: rec.industry,
      currency: rec.currency,
      price: rec.price,
      priceInr: rec.priceInr,
      changePercent: Number(pct.toFixed(2)),
      changeAbs: period === '1D' ? rec.changeAbs : null,
      marketCapWeight: Number(mcapUsd.toFixed(0)),
      marketCapNative: rec.marketCap,
      marketCapInrCr: rec.marketCapInrCr,
      capBucket: classifyGlobalCapBucket(mcapUsd),
      volume: rec.volume,
      lastUpdated: rec.quoteUpdatedAt ?? nowIso,
      route: `/research?market=global&symbol=${encodeURIComponent(rec.symbol)}`,
    };
  };

  let stocks: HeatmapStockNode[] = [];
  let evaluatedUniverseCount = 0;

  if (market === 'india') {
    await securityMaster.ensureInitialized();
    const priorityRecs: IndianEquitySummary[] = [];
    const seen = new Set<string>();
    for (const sym of PRIORITY_INDIA_HEATMAP_SYMBOLS) {
      const rec = securityMaster.findByIdentifierSync(sym);
      if (rec && !seen.has(rec.isin)) {
        seen.add(rec.isin);
        priorityRecs.push(rec);
      }
    }
    await securityMaster.enrichRecordsWithQuotes(priorityRecs, true);

    const allIndia = securityMaster.getAllRecordsWithLiveQuotes();
    const quotedPool = allIndia
      .filter(
        (r) =>
          r.listingStatus === 'Active' &&
          r.price !== null &&
          r.marketCapCr !== null &&
          r.marketCapCr > 0 &&
          r.changePercent !== null
      )
      .sort((a, b) => (b.marketCapCr ?? 0) - (a.marketCapCr ?? 0))
      .slice(0, 68);

    evaluatedUniverseCount = allIndia.length;

    if (period === '1D') {
      stocks = quotedPool
        .map((r) => mapIndiaCandidate(r, r.changePercent!))
        .filter((x): x is HeatmapStockNode => x !== null);
    } else {
      const retMap = await resolveHistoricalReturnsBatch(
        quotedPool.map((r) => r.yahooTicker),
        period
      );
      stocks = quotedPool
        .map((r) => {
          const pct = retMap.get(r.yahooTicker);
          return pct !== undefined ? mapIndiaCandidate(r, pct) : null;
        })
        .filter((x): x is HeatmapStockNode => x !== null);
    }
  } else if (market === 'us') {
    const globalData = await globalEquityService.getFlagshipStocksWithQuotes();
    const usPool = globalData.stocks
      .filter(
        (s) =>
          s.region === 'us' &&
          s.price !== null &&
          s.marketCap !== null &&
          s.marketCap > 0 &&
          s.changePercent !== null
      )
      .sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0))
      .slice(0, 60);

    evaluatedUniverseCount = globalData.stocks.filter((s) => s.region === 'us').length;

    if (period === '1D') {
      stocks = usPool
        .map((s) => mapGlobalCandidate(s, s.changePercent!))
        .filter((x): x is HeatmapStockNode => x !== null);
    } else {
      const retMap = await resolveHistoricalReturnsBatch(
        usPool.map((s) => s.symbol),
        period
      );
      stocks = usPool
        .map((s) => {
          const pct = retMap.get(s.symbol);
          return pct !== undefined ? mapGlobalCandidate(s, pct) : null;
        })
        .filter((x): x is HeatmapStockNode => x !== null);
    }
  } else {
    // Global combined universe (US, Europe, Asia, LatAm/Canada + top quoted Indian leaders converted to USD)
    const [globalData] = await Promise.all([
      globalEquityService.getFlagshipStocksWithQuotes(),
      securityMaster.ensureInitialized(),
    ]);

    const intlPool = globalData.stocks.filter(
      (s) =>
        s.price !== null &&
        s.marketCap !== null &&
        s.marketCap > 0 &&
        s.changePercent !== null
    );

    const indiaLeaders =
      usdInr && usdInr > 0
        ? securityMaster
            .getAllRecords()
            .filter(
              (r) =>
                r.listingStatus === 'Active' &&
                r.price !== null &&
                r.marketCapCr !== null &&
                r.marketCapCr > 0 &&
                r.changePercent !== null
            )
            .sort((a, b) => (b.marketCapCr ?? 0) - (a.marketCapCr ?? 0))
            .slice(0, 18)
        : [];

    evaluatedUniverseCount = intlPool.length + indiaLeaders.length;

    if (period === '1D') {
      const glNodes = intlPool
        .map((s) => mapGlobalCandidate(s, s.changePercent!))
        .filter((x): x is HeatmapStockNode => x !== null);
      const inNodes =
        usdInr && usdInr > 0
          ? indiaLeaders
              .map((r) => mapIndiaCandidate(r, r.changePercent!, (r.marketCapCr! * 1e7) / usdInr))
              .filter((x): x is HeatmapStockNode => x !== null)
          : [];
      stocks = [...glNodes, ...inNodes].sort((a, b) => b.marketCapWeight - a.marketCapWeight);
    } else {
      const [glRet, inRet] = await Promise.all([
        resolveHistoricalReturnsBatch(
          intlPool.map((s) => s.symbol),
          period
        ),
        resolveHistoricalReturnsBatch(
          indiaLeaders.map((r) => r.yahooTicker),
          period
        ),
      ]);
      const glNodes = intlPool
        .map((s) => {
          const pct = glRet.get(s.symbol);
          return pct !== undefined ? mapGlobalCandidate(s, pct) : null;
        })
        .filter((x): x is HeatmapStockNode => x !== null);
      const inNodes =
        usdInr && usdInr > 0
          ? indiaLeaders
              .map((r) => {
                const pct = inRet.get(r.yahooTicker);
                return pct !== undefined
                  ? mapIndiaCandidate(r, pct, (r.marketCapCr! * 1e7) / usdInr)
                  : null;
              })
              .filter((x): x is HeatmapStockNode => x !== null)
          : [];
      stocks = [...glNodes, ...inNodes].sort((a, b) => b.marketCapWeight - a.marketCapWeight);
    }
  }

  const sectorNodes = buildSectorNodes(stocks);
  const sectors = sectorNodes.map((s) => s.name);

  const response: HeatmapApiResponse = {
    market,
    period,
    mcapBasisLabel: 'Total Market Cap',
    mcapUnit: market === 'india' ? 'INR Cr' : 'USD',
    coverageNote:
      market === 'india'
        ? `Displaying ${stocks.length} quoted NSE/BSE large & mid-cap leaders with verified Total Market Cap and ${period} return (out of ${evaluatedUniverseCount.toLocaleString()} listed equities).`
        : `Displaying ${stocks.length} quoted international equities with verified Total Market Cap (USD-normalized) and ${period} return.`,
    evaluatedUniverseCount,
    includedCount: stocks.length,
    feedStatus:
      stocks.length === 0
        ? 'unavailable'
        : market === 'india' && liveSummary && liveSummary.cacheSize > 0
          ? liveSummary.hasFreshLiveTicks
            ? 'live'
            : !liveSummary.marketOpenIST
              ? 'closed'
              : 'delayed'
          : 'delayed',
    lastUpdated: nowIso,
    fxUsdInr: usdInr,
    sectors,
    stocks,
    sectorNodes,
  };

  payloadCache.set(cacheKey, { fetchedAt: Date.now(), data: response });
  return response;
}
