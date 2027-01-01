import express, { type Request } from 'express';
import fs from 'fs/promises';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildDynamicSitemapXml,
  buildRobotsTxt,
  renderSsrPageHtml,
  resolvePublicOriginForServer,
} from './server/services/seoSsrService.ts';
import {
  getIndexNowStatus,
  isValidIndexNowKeyFileRequest,
  submitUrlsToIndexNow,
} from './server/services/indexNowService.ts';
import { parseEconomiaAdminEmails } from './server/routes/economiaRoutes.ts';
import privateMarketDataRoutes from './server/routes/privateMarketDataRoutes.ts';
import { upstoxFeedEngine } from './server/services/marketData/upstoxFeedEngine.ts';
import {
  NORTHMAN_INDICES_SEED,
  REFERENCE_MARKET_TICKERS,
} from './src/data/indicesData.ts';
import type { StockChartPeriod, StockSortField, StockUniverseQuery } from './src/types/equity.ts';
import type {
  DataFeedStatus,
  IndexId,
  MarketTickerItem,
  NewsArticle,
  NewsCategory,
  NorthManIndexData,
} from './src/types/terminal.ts';
import type {
  GlobalRegionId,
  GlobalSortField,
  GlobalUniverseQuery,
} from './src/types/global.ts';
import { equityResearchService } from './server/services/equityResearchService.ts';
import { securityMaster } from './server/services/securityMaster.ts';
import { getFxRatesSnapshot, getHistoricalFxSeries } from './server/services/fxService.ts';
import { getIndianIndexDetail, getIndianIndexDirectory } from './server/services/indianIndexService.ts';
import { globalEquityService } from './server/services/globalEquityService.ts';
import { getHeatmapPayload } from './server/services/heatmapService.ts';
import { searchUnifiedResearchEquities, type ResearchMarketScope } from './server/services/unifiedSearchService.ts';
import { usSecurityMaster } from './server/services/usSecurityMaster.ts';
import { paperMarketDataEngine } from './server/services/paperMarketDataEngine.ts';
import { paperTradingStore } from './server/services/paperTradingStore.ts';
import { paperTradingService } from './server/services/paperTradingService.ts';
import { extractBearerToken, requireFirebaseAuth, verifyFirebaseIdToken } from './server/middleware/firebaseAuth.ts';
import { sharkLensService } from './server/services/sharkLensService.ts';
import { indiaInstitutionalService } from './server/services/indiaInstitutionalService.ts';
import { mutualFundService } from './server/services/mutualFundService.ts';
import { etfResearchService } from './server/services/etfResearchService.ts';
import { debtSecuritiesService } from './server/services/debtSecuritiesService.ts';
import { fixedIncomeService } from './server/services/fixedIncomeService.ts';
import { searchAllAssetClasses } from './server/services/multiAssetSearchService.ts';
import { fetchLiveRssNews } from './server/services/newsService.ts';
import { isValidGuestSessionId, northmanAiStore, type CallerIdentity } from './server/services/northmanAiStore.ts';
import { getNorthManAiDiagnostics, getNorthManAiPublicStatus, runNorthManAiTurn } from './server/services/northmanAiOrchestrator.ts';
import { getAiLimitsConfig } from './server/services/aiProviders/types.ts';
import { resolvePortfolioViaService } from './server/services/northmanAiTools.ts';
import type { AiDepthMode, AiPageContext, ResearchPortfolioHoldingInput } from './src/types/northmanAi.ts';
import type { DayCountConvention } from './src/types/multiAsset.ts';
import type { ChartTimeframe, ChartPreferences, OhlcvBar, PaperOrderRequest, USSecurityType } from './src/types/paper.ts';
import type { HeatmapMarket, HeatmapPeriod } from './src/types/heatmap.ts';
import type { IpoMarketSegment, IpoResearchCompleteness, IpoStatus } from './src/types/ipo.ts';
import {
  getIpoDetailBySlug,
  getIpoOverview,
  getIpoProgressPayload,
  getIpoSourceRegistryPayload,
  queryIpoIssues,
  refreshIpoPublicFeeds,
} from './server/services/ipoService.ts';
import { ipoStore } from './server/services/ipoStore.ts';
import { isAllowedOrigin } from './server/utils/originPolicy.ts';
import economiaRoutes from './server/routes/economiaRoutes.ts';
import { closeEconomiaDb } from './server/services/economia/economiaStore.ts';
import { recoverUnfinishedCampaignOnStartup } from './server/services/economia/economiaCampaign.ts';
import { ensureServerDataInitialized } from './server/services/serverDataInit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
function parseCliArg(names: string[]): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    for (const name of names) {
      if (arg === name && i + 1 < args.length) return args[i + 1];
      if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
    }
  }
  return undefined;
}

const cliPort = Number(parseCliArg(['--port', '-p']));
const PORT =
  Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : Number(process.env.PORT) || 3000;
const HOST = parseCliArg(['--host']) || process.env.HOST || '0.0.0.0';

app.use('/api', (req, res, next) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const hostHeader =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : undefined) || req.headers.host;

  if (origin) {
    if (isAllowedOrigin(origin, hostHeader)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Northman-Guest-Id'
      );
      res.setHeader('Access-Control-Max-Age', '86400');
    } else if (req.method === 'OPTIONS') {
      res.status(403).json({ error: 'Origin not allowed' });
      return;
    }
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '128kb' }));

// ---- Market Status Helpers ----
function isIndianMarketOpenIST(now = new Date()): boolean {
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);
  const day = istDate.getDay(); // 0 Sun, 6 Sat
  if (day === 0 || day === 6) return false;
  const minutes = istDate.getHours() * 60 + istDate.getMinutes();
  return minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30;
}

// Live financial RSS news aggregation is shared cleanly via server/services/newsService.ts

// ---- Optional Live Quote Refresh via Yahoo Finance Public Chart Endpoint ----
interface MarketOverviewCache {
  fetchedAt: number;
  tickers: MarketTickerItem[];
  feedStatus: DataFeedStatus;
  lastUpdated: string;
}

let marketCache: MarketOverviewCache | null = null;
const MARKET_TTL_MS = 60 * 1000;

const YAHOO_SYMBOL_MAP: Record<string, string> = {
  nifty50: '^NSEI',
  sensex: '^BSESN',
  banknifty: '^NSEBANK',
  niftyit: '^CNXIT',
  sp500: '^GSPC',
  nasdaq: '^IXIC',
  ftse100: '^FTSE',
  nikkei225: '^N225',
};

async function fetchYahooQuote(yahooSymbol: string): Promise<{ price: number; prevClose: number } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=2d&interval=1d`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number };
        }>;
      };
    };
    const meta = json?.chart?.result?.[0]?.meta;
    const price = meta?.regularMarketPrice;
    const prevClose = meta?.previousClose ?? meta?.chartPreviousClose;
    if (typeof price === 'number' && typeof prevClose === 'number' && prevClose > 0) {
      return { price, prevClose };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getMarketOverview(): Promise<MarketOverviewCache> {
  if (marketCache && Date.now() - marketCache.fetchedAt < MARKET_TTL_MS) {
    return marketCache;
  }

  const indiaOpen = isIndianMarketOpenIST();
  let liveHits = 0;

  const updatedTickers = await Promise.all(
    REFERENCE_MARKET_TICKERS.map(async (item) => {
      const ySym = YAHOO_SYMBOL_MAP[item.id];
      const live = ySym ? await fetchYahooQuote(ySym) : null;
      if (!live) {
        return { ...item, status: (indiaOpen ? 'snapshot' : 'closed') as DataFeedStatus };
      }
      liveHits += 1;
      const changeAbs = Number((live.price - live.prevClose).toFixed(2));
      const changePercent = Number(((changeAbs / live.prevClose) * 100).toFixed(2));
      return {
        ...item,
        value: Number(live.price.toFixed(2)),
        changeAbs,
        changePercent,
        status: (indiaOpen || item.region === 'Global' ? 'delayed' : 'closed') as DataFeedStatus,
      };
    })
  );

  const feedStatus: DataFeedStatus =
    liveHits > 0 ? (indiaOpen ? 'delayed' : 'closed') : 'snapshot';

  marketCache = {
    fetchedAt: Date.now(),
    tickers: updatedTickers,
    feedStatus,
    lastUpdated: new Date().toISOString(),
  };

  return marketCache;
}

// ---- Optional Constituent Quote Refresh via Yahoo Finance (.NS) ----
interface IndicesCache {
  fetchedAt: number;
  indices: Record<IndexId, NorthManIndexData>;
}

let indicesCache: IndicesCache | null = null;
const TICKER_EQUITY_YAHOO_MAP: Record<string, string> = {
  HAL: 'HAL.NS',
  BEL: 'BEL.NS',
  BDL: 'BDL.NS',
  MAZDOCK: 'MAZDOCK.NS',
  SOLARINDS: 'SOLARINDS.NS',
  HDFCBANK: 'HDFCBANK.NS',
  ICICIBANK: 'ICICIBANK.NS',
  SBIN: 'SBIN.NS',
  KOTAKBANK: 'KOTAKBANK.NS',
  AXISBANK: 'AXISBANK.NS',
  INFY: 'INFY.NS',
  TCS: 'TCS.NS',
  HCLTECH: 'HCLTECH.NS',
  TECHM: 'TECHM.NS',
  COFORGE: 'COFORGE.NS',
};

async function getLiveIndicesData(): Promise<Record<IndexId, NorthManIndexData>> {
  const upstoxSummary = upstoxFeedEngine.getFeedSummary();
  const effectiveTtl = upstoxSummary.hasFreshLiveTicks ? 5_000 : MARKET_TTL_MS;
  if (indicesCache && Date.now() - indicesCache.fetchedAt < effectiveTtl) {
    return indicesCache.indices;
  }

  const indiaOpen = isIndianMarketOpenIST();
  const liveMap = new Map<string, { price: number; prevClose: number }>();
  const missingYahooEntries: Array<[string, string]> = [];
  let upstoxHits = 0;

  // Prefer Upstox V3 LTPC for every constituent first
  for (const [symbol, ySym] of Object.entries(TICKER_EQUITY_YAHOO_MAP)) {
    const uq = upstoxFeedEngine.getQuoteBySymbol(symbol);
    if (uq && uq.ltp !== null && uq.previousClose !== null && uq.previousClose > 0) {
      liveMap.set(symbol, { price: uq.ltp, prevClose: uq.previousClose });
      upstoxHits += 1;
    } else {
      missingYahooEntries.push([symbol, ySym]);
    }
  }

  // Fallback to Yahoo only for constituents without an Upstox quote
  if (missingYahooEntries.length > 0) {
    const entries = await Promise.all(
      missingYahooEntries.map(async ([symbol, ySym]) => {
        const live = await fetchYahooQuote(ySym);
        return [symbol, live] as const;
      })
    );
    for (const [symbol, live] of entries) {
      if (live) liveMap.set(symbol, live);
    }
  }

  const hasLive = liveMap.size > 0;
  const status: DataFeedStatus =
    upstoxHits > 0 && upstoxSummary.hasFreshLiveTicks
      ? 'live'
      : hasLive
        ? indiaOpen
          ? 'delayed'
          : 'closed'
        : indiaOpen
          ? 'snapshot'
          : 'closed';
  const nowIso = upstoxSummary.latestTimestamp ?? (hasLive ? new Date().toISOString() : undefined);

  const updateIndex = (seed: NorthManIndexData): NorthManIndexData => {
    let liveWeightSum = 0;
    let liveWeightedChangeSum = 0;
    let liveCount = 0;

    const updatedConstituents = seed.constituents.map((c) => {
      const live = liveMap.get(c.symbol);
      if (!live) return c;
      const changeAbs = Number((live.price - live.prevClose).toFixed(2));
      const changePercent = Number(((changeAbs / live.prevClose) * 100).toFixed(2));
      if (Number.isFinite(changePercent) && c.weight > 0) {
        liveWeightSum += c.weight;
        liveWeightedChangeSum += c.weight * changePercent;
        liveCount += 1;
      }
      return {
        ...c,
        price: Number(live.price.toFixed(2)),
        changeAbs,
        changePercent,
      };
    });

    if (liveCount > 0 && liveWeightSum > 0) {
      const weightedChangePct = Number((liveWeightedChangeSum / liveWeightSum).toFixed(2));
      const recomputedValue = Number((seed.prevClose * (1 + weightedChangePct / 100)).toFixed(2));
      const recomputedAbs = Number((recomputedValue - seed.prevClose).toFixed(2));

      return {
        ...seed,
        value: recomputedValue,
        changeAbs: recomputedAbs,
        changePercent: weightedChangePct,
        marketStatus: status,
        lastUpdated: nowIso ?? seed.lastUpdated,
        loadedConstituentCount: updatedConstituents.length,
        constituents: updatedConstituents,
      };
    }

    return {
      ...seed,
      marketStatus: status,
      lastUpdated: nowIso ?? seed.lastUpdated,
      loadedConstituentCount: updatedConstituents.length,
      constituents: updatedConstituents,
    };
  };

  const payload: Record<IndexId, NorthManIndexData> = {
    defense: updateIndex(NORTHMAN_INDICES_SEED.defense),
    bank: updateIndex(NORTHMAN_INDICES_SEED.bank),
    it: updateIndex(NORTHMAN_INDICES_SEED.it),
  };

  indicesCache = {
    fetchedAt: Date.now(),
    indices: payload,
  };

  return payload;
}

// ---- API Routes ----
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'NorthMan Analytics Terminal API',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/market-overview', async (_req, res) => {
  try {
    const overview = await getMarketOverview();
    res.json({
      marketOpenIndia: isIndianMarketOpenIST(),
      feedStatus: overview.feedStatus,
      lastUpdated: overview.lastUpdated,
      tickers: overview.tickers,
    });
  } catch {
    res.json({
      marketOpenIndia: isIndianMarketOpenIST(),
      feedStatus: 'snapshot',
      lastUpdated: new Date().toISOString(),
      tickers: REFERENCE_MARKET_TICKERS,
    });
  }
});

app.get('/api/index-data', async (_req, res) => {
  try {
    const payload = await getLiveIndicesData();
    res.json(payload);
  } catch {
    const indiaOpen = isIndianMarketOpenIST();
    res.json({
      defense: { ...NORTHMAN_INDICES_SEED.defense, marketStatus: indiaOpen ? 'snapshot' : 'closed' },
      bank: { ...NORTHMAN_INDICES_SEED.bank, marketStatus: indiaOpen ? 'snapshot' : 'closed' },
      it: { ...NORTHMAN_INDICES_SEED.it, marketStatus: indiaOpen ? 'snapshot' : 'closed' },
    });
  }
});

app.get('/api/index-data/:id', async (req, res) => {
  const id = req.params.id as IndexId;
  if (!NORTHMAN_INDICES_SEED[id]) {
    res.status(404).json({ error: `Unknown NorthMan index '${req.params.id}'` });
    return;
  }
  try {
    const payload = await getLiveIndicesData();
    res.json(payload[id]);
  } catch {
    const indiaOpen = isIndianMarketOpenIST();
    res.json({
      ...NORTHMAN_INDICES_SEED[id],
      marketStatus: indiaOpen ? 'snapshot' : 'closed',
    });
  }
});

app.get('/api/news', async (_req, res) => {
  const data = await fetchLiveRssNews();
  res.json({
    status: data.status,
    fetchedAt: new Date(data.fetchedAt).toISOString(),
    count: data.articles.length,
    articles: data.articles,
    error: data.error,
  });
});

// ---- Expanded Indian Equity Research & Universe Endpoints ----
app.get('/api/indian-market-overview', async (_req, res) => {
  try {
    const overview = await equityResearchService.getIndianMarketOverview();
    res.json(overview);
  } catch (err) {
    console.error('Failed to build Indian market overview:', err);
    res.status(500).json({ error: 'Unable to load Indian market overview' });
  }
});

app.get('/api/stocks', async (req, res) => {
  try {
    const q = req.query;
    const parseNum = (v: unknown): number | undefined => {
      if (typeof v !== 'string' || v.trim() === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const query: StockUniverseQuery = {
      q: typeof q.q === 'string' ? q.q : undefined,
      exchange:
        q.exchange === 'NSE' || q.exchange === 'BSE' || q.exchange === 'Both'
          ? q.exchange
          : 'All',
      segment: q.segment === 'Mainboard' || q.segment === 'SME' ? q.segment : 'All',
      macroSector: typeof q.macroSector === 'string' ? q.macroSector : undefined,
      sector: typeof q.sector === 'string' ? q.sector : undefined,
      industry: typeof q.industry === 'string' ? q.industry : undefined,
      mcapCategory:
        q.mcapCategory === 'Large Cap' ||
        q.mcapCategory === 'Mid Cap' ||
        q.mcapCategory === 'Small Cap' ||
        q.mcapCategory === 'Micro Cap'
          ? q.mcapCategory
          : 'All',
      movement: q.movement === 'Gainers' || q.movement === 'Losers' ? q.movement : 'All',
      minPrice: parseNum(q.minPrice),
      maxPrice: parseNum(q.maxPrice),
      maxPe: parseNum(q.maxPe),
      maxPb: parseNum(q.maxPb),
      minRoe: parseNum(q.minRoe),
      maxDebtToEquity: parseNum(q.maxDebtToEquity),
      minDivYield: parseNum(q.minDivYield),
      minRevGrowth: parseNum(q.minRevGrowth),
      status: q.status === 'All' ? 'All' : 'ActiveOnly',
      sortBy: (typeof q.sortBy === 'string' ? q.sortBy : 'marketCapCr') as StockSortField,
      sortDir: q.sortDir === 'asc' ? 'asc' : 'desc',
      page: parseNum(q.page) ?? 1,
      pageSize: parseNum(q.pageSize) ?? 50,
    };

    const result = await securityMaster.queryUniverse(query);
    res.json(result);
  } catch (err) {
    console.error('Failed to query stock universe:', err);
    res.status(500).json({ error: 'Unable to query stock universe' });
  }
});

app.get('/api/industries', async (_req, res) => {
  try {
    const payload = await equityResearchService.getIndustryExplorer();
    res.json(payload);
  } catch (err) {
    console.error('Failed to load industry explorer:', err);
    res.status(500).json({ error: 'Unable to load industries' });
  }
});

app.get('/api/industries/:slug', async (req, res) => {
  try {
    const detail = await equityResearchService.getIndustryDetail(req.params.slug);
    if (!detail) {
      res.status(404).json({ error: `Industry '${req.params.slug}' not found` });
      return;
    }
    res.json(detail);
  } catch (err) {
    console.error('Failed to load industry detail:', err);
    res.status(500).json({ error: 'Unable to load industry detail' });
  }
});

app.get('/api/stocks/:id/chart', async (req, res) => {
  try {
    const period = (typeof req.query.period === 'string' ? req.query.period : '1Y') as StockChartPeriod;
    const chart = await equityResearchService.getStockChart(req.params.id, period);
    if (!chart) {
      res.status(404).json({ error: `Security '${req.params.id}' not found in Indian equity universe` });
      return;
    }
    res.json(chart);
  } catch (err) {
    console.error('Failed to load stock chart:', err);
    res.status(500).json({ error: 'Unable to load stock price chart' });
  }
});

app.get('/api/stocks/:id', async (req, res) => {
  try {
    const profile = await equityResearchService.getStockResearchProfile(req.params.id);
    if (!profile) {
      res.status(404).json({ error: `Security '${req.params.id}' not found in Indian equity universe` });
      return;
    }
    res.json(profile);
  } catch (err) {
    console.error('Failed to load stock research profile:', err);
    res.status(500).json({ error: 'Unable to load company fundamental profile' });
  }
});

// ---- FX & Dual-Currency Engine Endpoints ----
app.get('/api/fx/rates', async (_req, res) => {
  try {
    const snapshot = await getFxRatesSnapshot();
    res.json(snapshot);
  } catch (err) {
    console.error('Failed to load FX snapshot:', err);
    res.status(500).json({ error: 'Unable to load FX rates snapshot' });
  }
});

app.get('/api/fx/history', async (req, res) => {
  try {
    const base = typeof req.query.base === 'string' ? req.query.base : 'USD';
    const start = typeof req.query.start === 'string' ? req.query.start : new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
    const end = typeof req.query.end === 'string' ? req.query.end : new Date().toISOString().slice(0, 10);
    const data = await getHistoricalFxSeries(base, start, end);
    res.json({ base: base.toUpperCase(), quote: 'INR', ...data });
  } catch (err) {
    console.error('Failed to load historical FX series:', err);
    res.status(500).json({ error: 'Unable to load historical FX series' });
  }
});

// ---- Indian Index Explorer Endpoints ----
app.get('/api/india/indices', async (_req, res) => {
  try {
    const directory = await getIndianIndexDirectory();
    res.json(directory);
  } catch (err) {
    console.error('Failed to load Indian index directory:', err);
    res.status(500).json({ error: 'Unable to load Indian index explorer' });
  }
});

app.get('/api/india/indices/:slug', async (req, res) => {
  try {
    const period = (typeof req.query.period === 'string' ? req.query.period : '1Y') as StockChartPeriod | '10Y';
    const detail = await getIndianIndexDetail(req.params.slug, period);
    if (!detail) {
      res.status(404).json({ error: `Indian index '${req.params.slug}' not found` });
      return;
    }
    res.json(detail);
  } catch (err) {
    console.error('Failed to load Indian index detail:', err);
    res.status(500).json({ error: 'Unable to load Indian index detail' });
  }
});

// ---- Global Markets & Company Research Endpoints ----
app.get('/api/global/overview', async (req, res) => {
  try {
    const rawRegion = req.query.region;
    const region: GlobalRegionId | 'all' =
      rawRegion === 'us' || rawRegion === 'europe' || rawRegion === 'asia' || rawRegion === 'other'
        ? rawRegion
        : 'all';
    const overview = await globalEquityService.getGlobalOverview(region);
    res.json(overview);
  } catch (err) {
    console.error('Failed to load global overview:', err);
    res.status(500).json({ error: 'Unable to load global market overview' });
  }
});

app.get('/api/global/stocks', async (req, res) => {
  try {
    const q = req.query;
    const parseNum = (v: unknown): number | undefined => {
      if (typeof v !== 'string' || v.trim() === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const query: GlobalUniverseQuery = {
      q: typeof q.q === 'string' ? q.q : undefined,
      region:
        q.region === 'us' || q.region === 'europe' || q.region === 'asia' || q.region === 'other'
          ? q.region
          : 'all',
      country: typeof q.country === 'string' ? q.country : undefined,
      exchange: typeof q.exchange === 'string' ? q.exchange : undefined,
      sector: typeof q.sector === 'string' ? q.sector : undefined,
      securityType:
        q.securityType === 'Ordinary Equity' || q.securityType === 'ADR'
          ? q.securityType
          : 'All',
      minMarketCapB: parseNum(q.minMarketCapB),
      maxPe: parseNum(q.maxPe),
      minDivYield: parseNum(q.minDivYield),
      minRoe: parseNum(q.minRoe),
      sortBy: (typeof q.sortBy === 'string' ? q.sortBy : 'marketCap') as GlobalSortField,
      sortDir: q.sortDir === 'asc' ? 'asc' : 'desc',
      page: parseNum(q.page) ?? 1,
      pageSize: parseNum(q.pageSize) ?? 25,
    };
    const result = await globalEquityService.queryGlobalUniverse(query);
    res.json(result);
  } catch (err) {
    console.error('Failed to query global equity universe:', err);
    res.status(500).json({ error: 'Unable to query global equity universe' });
  }
});

app.get('/api/global/stocks/:symbol/chart', async (req, res) => {
  try {
    const period = (typeof req.query.period === 'string' ? req.query.period : '1Y') as StockChartPeriod | '10Y';
    const chart = await globalEquityService.getGlobalStockChart(req.params.symbol, period);
    if (!chart) {
      res.status(404).json({ error: `Price history unavailable for global security '${req.params.symbol}'` });
      return;
    }
    res.json(chart);
  } catch (err) {
    console.error('Failed to load global stock chart:', err);
    res.status(500).json({ error: 'Unable to load global stock price chart' });
  }
});

app.get('/api/global/stocks/:symbol', async (req, res) => {
  try {
    const profile = await globalEquityService.getGlobalStockProfile(req.params.symbol);
    if (!profile) {
      res.status(404).json({ error: `Global equity '${req.params.symbol}' not found` });
      return;
    }
    res.json(profile);
  } catch (err) {
    console.error('Failed to load global stock profile:', err);
    res.status(500).json({ error: 'Unable to load global company research profile' });
  }
});

// ---- Global Benchmark Indices Endpoints ----
app.get('/api/global/indices', async (_req, res) => {
  try {
    const payload = await globalEquityService.getGlobalIndexDirectory();
    res.json(payload);
  } catch (err) {
    console.error('Failed to load global index directory:', err);
    res.status(500).json({ error: 'Unable to load global benchmark indices' });
  }
});

app.get('/api/global/indices/:slug', async (req, res) => {
  try {
    const period = (typeof req.query.period === 'string' ? req.query.period : '1Y') as StockChartPeriod | '10Y';
    const detail = await globalEquityService.getGlobalIndexDetail(req.params.slug, period);
    if (!detail) {
      res.status(404).json({ error: `Global benchmark '${req.params.slug}' not found` });
      return;
    }
    res.json(detail);
  } catch (err) {
    console.error('Failed to load global index detail:', err);
    res.status(500).json({ error: 'Unable to load global benchmark detail' });
  }
});

// ---- Unified Research Search Endpoint ----
app.get('/api/research/search', async (req, res) => {
  try {
    const rawMarket = req.query.market;
    const market: ResearchMarketScope =
      rawMarket === 'india' || rawMarket === 'us' || rawMarket === 'other-intl'
        ? rawMarket
        : 'all';
    const payload = await searchUnifiedResearchEquities({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      market,
      exchange: typeof req.query.exchange === 'string' ? req.query.exchange : undefined,
      industry: typeof req.query.industry === 'string' ? req.query.industry : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    res.json(payload);
  } catch (err) {
    console.error('Failed unified research search:', err);
    res.status(500).json({ error: 'Unable to search unified company universe' });
  }
});

// ---- Market-Cap Weighted Stock & Sector Heatmap Endpoint ----
app.get('/api/heatmap', async (req, res) => {
  try {
    const rawMarket = req.query.market;
    const market: HeatmapMarket =
      rawMarket === 'us' || rawMarket === 'global' ? rawMarket : 'india';
    const rawPeriod = req.query.period;
    const period: HeatmapPeriod =
      rawPeriod === '1W' ||
      rawPeriod === '1M' ||
      rawPeriod === '3M' ||
      rawPeriod === '6M' ||
      rawPeriod === '1Y'
        ? rawPeriod
        : '1D';
    const payload = await getHeatmapPayload(market, period);
    res.json(payload);
  } catch (err) {
    console.error('Failed to build heatmap payload:', err);
    res.status(500).json({ error: 'Unable to load market heatmap data' });
  }
});

// ---- SHARK LENS Institutional Investment Intelligence (100% Public / Guest Accessible) ----
app.get('/api/shark-lens/overview', async (_req, res) => {
  try {
    const overview = await sharkLensService.getOverview();
    res.json(overview);
  } catch (err) {
    console.error('Shark Lens overview error:', err);
    res.status(500).json({ error: 'Unable to load Shark Lens overview data' });
  }
});

app.get('/api/shark-lens/india', async (_req, res) => {
  try {
    const india = await indiaInstitutionalService.getIndiaSnapshot();
    res.json(india);
  } catch (err) {
    console.error('Shark Lens India error:', err);
    res.status(500).json({ error: 'Unable to load Indian institutional disclosures' });
  }
});

app.get('/api/shark-lens/global-sources', (_req, res) => {
  res.json({ sources: sharkLensService.getGlobalSources() });
});

app.get('/api/shark-lens/institutions/:id', async (req, res) => {
  try {
    const profile = await sharkLensService.getInstitutionProfile(req.params.id);
    if (!profile) {
      return res.status(404).json({ error: `Institution '${req.params.id}' not found` });
    }
    res.json(profile);
  } catch (err) {
    console.error('Shark Lens institution profile error:', err);
    res.status(500).json({ error: 'Unable to load institution profile' });
  }
});

app.get('/api/shark-lens/stock/:market/:symbol', async (req, res) => {
  try {
    const market = req.params.market === 'india' ? 'india' : 'global';
    const data = await sharkLensService.getStockInstitutionalActivity(market, req.params.symbol);
    res.json(data);
  } catch (err) {
    console.error('Shark Lens stock activity error:', err);
    res.status(500).json({ error: 'Unable to load stock institutional activity' });
  }
});

// ---- Multi-Asset Intelligence Endpoints (100% Public / Guest Accessible) ----
app.get('/api/multi-asset/overview', async (_req, res) => {
  try {
    await Promise.all([
      mutualFundService.ensureInitialized(),
      etfResearchService.ensureInitialized(),
      debtSecuritiesService.ensureInitialized(),
    ]);
    const [mfDir, etfDir, debtDir] = await Promise.all([
      mutualFundService.queryDirectory({ page: 1, pageSize: 10 }),
      etfResearchService.queryDirectory({ page: 1, pageSize: 10 }),
      debtSecuritiesService.queryDirectory({ page: 1, pageSize: 10 }),
    ]);
    res.json({
      mutualFundsTotal: mfDir.totalSchemes,
      mutualFundsAmcs: mfDir.totalAmcs,
      latestNavDate: mfDir.latestNavDate,
      etfsTotal: etfDir.totalEtfs,
      debtTotal: debtDir.counts.totalIsinsIndexed,
      gsecCount: debtDir.counts.gsecCount,
      corporateBondCount: debtDir.counts.corporateBondCount,
    });
  } catch (err) {
    console.error('Multi-asset overview error:', err);
    res.status(500).json({ error: 'Unable to load multi-asset overview' });
  }
});

app.get('/api/multi-asset/search', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 16;
    const items = await searchAllAssetClasses(q, Number.isFinite(limit) ? limit : 16);
    res.json({ items });
  } catch (err) {
    console.error('Multi-asset search error:', err);
    res.status(500).json({ error: 'Unable to execute multi-asset search' });
  }
});

app.get('/api/multi-asset/mutual-funds', async (req, res) => {
  try {
    const rawCodes = typeof req.query.codes === 'string' ? req.query.codes : '';
    const codes = rawCodes
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s));
    const payload = await mutualFundService.queryDirectory({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      broadCategory: typeof req.query.broadCategory === 'string' ? req.query.broadCategory : undefined,
      sebiCategory: typeof req.query.sebiCategory === 'string' ? req.query.sebiCategory : undefined,
      amc: typeof req.query.amc === 'string' ? req.query.amc : undefined,
      plan: typeof req.query.plan === 'string' ? req.query.plan : undefined,
      option: typeof req.query.option === 'string' ? req.query.option : undefined,
      etfFilter: typeof req.query.etfFilter === 'string' ? req.query.etfFilter : undefined,
      quickFilter: typeof req.query.quickFilter === 'string' ? req.query.quickFilter : undefined,
      codes: rawCodes ? codes : undefined,
      sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined,
      page: typeof req.query.page === 'string' ? Number(req.query.page) : 1,
      pageSize: typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 25,
    });
    res.json(payload);
  } catch (err) {
    console.error('Mutual funds directory error:', err);
    res.status(500).json({ error: 'Unable to load mutual fund directory' });
  }
});

app.get('/api/multi-asset/mutual-funds/top-performers', async (_req, res) => {
  try {
    const items = await mutualFundService.getTopPerformersShelf();
    res.json({ items });
  } catch (err) {
    console.error('Mutual fund top performers error:', err);
    res.status(500).json({ error: 'Unable to load top performing mutual funds' });
  }
});

app.get('/api/multi-asset/mutual-funds/returns', async (req, res) => {
  try {
    const raw = typeof req.query.codes === 'string' ? req.query.codes : '';
    const codes = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const returns = await mutualFundService.getBatchReturns(codes);
    res.json({ returns });
  } catch (err) {
    console.error('Mutual fund batch returns error:', err);
    res.status(500).json({ error: 'Unable to compute mutual fund returns' });
  }
});

app.get('/api/multi-asset/mutual-funds/compare', async (req, res) => {
  try {
    const raw = typeof req.query.codes === 'string' ? req.query.codes : '';
    const codes = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const comparison = await mutualFundService.compareSchemes(codes);
    res.json(comparison);
  } catch (err) {
    console.error('Mutual fund compare error:', err);
    res.status(500).json({ error: 'Unable to compare mutual funds' });
  }
});

app.get('/api/multi-asset/mutual-funds/:schemeCode', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const detail = await mutualFundService.getSchemeDetail(req.params.schemeCode, forceRefresh);
    if (!detail) {
      return res.status(404).json({ error: `Mutual fund scheme '${req.params.schemeCode}' not found` });
    }
    res.json(detail);
  } catch (err) {
    console.error('Mutual fund detail error:', err);
    res.status(500).json({ error: 'Unable to load mutual fund research dossier' });
  }
});

app.get('/api/multi-asset/etfs', async (req, res) => {
  try {
    const payload = await etfResearchService.queryDirectory({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      page: typeof req.query.page === 'string' ? Number(req.query.page) : 1,
      pageSize: typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 25,
    });
    res.json(payload);
  } catch (err) {
    console.error('ETFs directory error:', err);
    res.status(500).json({ error: 'Unable to load ETF directory' });
  }
});

app.get('/api/multi-asset/etfs/compare', async (req, res) => {
  try {
    const raw = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const symbols = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const comparison = await etfResearchService.compareEtfs(symbols);
    res.json(comparison);
  } catch (err) {
    console.error('ETF compare error:', err);
    res.status(500).json({ error: 'Unable to compare ETFs' });
  }
});

app.get('/api/multi-asset/etfs/:symbol', async (req, res) => {
  try {
    const detail = await etfResearchService.getEtfDetail(req.params.symbol);
    if (!detail) {
      return res.status(404).json({ error: `ETF '${req.params.symbol}' not found` });
    }
    res.json(detail);
  } catch (err) {
    console.error('ETF detail error:', err);
    res.status(500).json({ error: 'Unable to load ETF research dossier' });
  }
});

app.get('/api/multi-asset/debt', async (req, res) => {
  try {
    const payload = await debtSecuritiesService.queryDirectory({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      page: typeof req.query.page === 'string' ? Number(req.query.page) : 1,
      pageSize: typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 25,
    });
    res.json(payload);
  } catch (err) {
    console.error('Debt directory error:', err);
    res.status(500).json({ error: 'Unable to load debt securities directory' });
  }
});

app.post('/api/multi-asset/debt/calculate', async (req, res) => {
  try {
    const isin = typeof req.body?.isin === 'string' ? req.body.isin : '';
    const settlementDate = typeof req.body?.settlementDate === 'string' ? req.body.settlementDate : undefined;
    const cleanPrice =
      typeof req.body?.cleanPrice === 'number' && Number.isFinite(req.body.cleanPrice)
        ? req.body.cleanPrice
        : null;
    const targetYtmPct =
      typeof req.body?.targetYtmPct === 'number' && Number.isFinite(req.body.targetYtmPct)
        ? req.body.targetYtmPct
        : null;
    const rawDc = req.body?.dayCount;
    const dayCount: DayCountConvention =
      rawDc === 'ACT/ACT' || rawDc === '30/360' ? rawDc : 'ACT/365';

    const detail = await debtSecuritiesService.getDetailByIsinOrSymbol(isin, {
      settlementDate,
      cleanPrice,
      targetYtmPct,
      dayCount,
    });
    if (!detail) {
      return res.status(404).json({ error: `Debt ISIN '${isin}' not found` });
    }
    res.json(detail);
  } catch (err) {
    console.error('Debt calculate error:', err);
    res.status(500).json({ error: 'Unable to recalculate bond valuation' });
  }
});

app.get('/api/multi-asset/debt/:isin', async (req, res) => {
  try {
    const detail = await debtSecuritiesService.getDetailByIsinOrSymbol(req.params.isin);
    if (!detail) {
      return res.status(404).json({ error: `Debt security '${req.params.isin}' not found` });
    }
    res.json(detail);
  } catch (err) {
    console.error('Debt detail error:', err);
    res.status(500).json({ error: 'Unable to load debt security dossier' });
  }
});

app.get('/api/multi-asset/fixed-income', async (_req, res) => {
  try {
    await debtSecuritiesService.ensureInitialized();
    const payload = await fixedIncomeService.getFixedIncomeAnalytics();
    res.json(payload);
  } catch (err) {
    console.error('Fixed income analytics error:', err);
    res.status(500).json({ error: 'Unable to load fixed income analytics' });
  }
});

// ---- IPO INTELLIGENCE CENTRE (100% Guest Accessible, Zero GMP, Zero Scraping) ----
const IPO_VALID_SEGMENTS = new Set(['all', 'mainboard', 'sme']);
const IPO_VALID_STATUSES = new Set([
  'all',
  'draft_filed',
  'announced',
  'dates_awaited',
  'upcoming',
  'open',
  'closed',
  'allotment_pending',
  'allotted',
  'listed',
  'withdrawn',
  'deferred',
  'rhp_filed',
  'sebi_observations_received',
]);
const IPO_VALID_COMPLETENESS = new Set([
  'metadata_only',
  'documents_available',
  'partially_enriched',
  'financials_verified',
  'research_complete',
  'manual_review_required',
  'source_unavailable',
]);
let lastIpoManualRefreshMs = 0;

app.get('/api/ipo/overview', async (_req, res) => {
  try {
    const payload = await getIpoOverview();
    res.json(payload);
  } catch (err) {
    console.error('IPO overview error:', err);
    res.status(500).json({ error: 'Unable to load IPO overview' });
  }
});

app.get('/api/ipo/progress', (_req, res) => {
  try {
    res.json(getIpoProgressPayload());
  } catch (err) {
    console.error('IPO progress error:', err);
    res.status(500).json({ error: 'Unable to load IPO enrichment progress' });
  }
});

app.get('/api/ipo/issues', (req, res) => {
  try {
    const rawSeg = typeof req.query.segment === 'string' ? req.query.segment.toLowerCase() : 'all';
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : 'all';
    const rawCategory = typeof req.query.category === 'string' ? req.query.category.toLowerCase() : 'all';
    const rawStage = typeof req.query.stage === 'string' ? req.query.stage.toLowerCase() : 'all';
    const rawCompleteness = typeof req.query.completeness === 'string' ? req.query.completeness.toLowerCase() : 'all';
    const rawOutcome = typeof req.query.outcome === 'string' ? req.query.outcome.toLowerCase() : 'all';
    const rawSort = typeof req.query.sort === 'string' ? req.query.sort.toLowerCase() : 'date';
    const rawDir = typeof req.query.dir === 'string' ? req.query.dir.toLowerCase() : 'desc';

    const segment = (IPO_VALID_SEGMENTS.has(rawSeg) ? rawSeg : 'all') as IpoMarketSegment | 'all';
    const status = (IPO_VALID_STATUSES.has(rawStatus) ? rawStatus : 'all') as IpoStatus | 'all';
    const category =
      rawCategory === 'open' ||
      rawCategory === 'upcoming' ||
      rawCategory === 'rhp_filed' ||
      rawCategory === 'pipeline' ||
      rawCategory === 'enriched' ||
      rawCategory === 'past'
        ? rawCategory
        : 'all';
    const stage =
      rawStage === 'drhp' || rawStage === 'rhp' || rawStage === 'prospectus'
        ? rawStage
        : 'all';
    const completeness = (IPO_VALID_COMPLETENESS.has(rawCompleteness) ? rawCompleteness : 'all') as
      | IpoResearchCompleteness
      | 'all';
    const outcome = rawOutcome === 'positive' || rawOutcome === 'negative' ? rawOutcome : 'all';
    const sort =
      rawSort === 'issue_size' || rawSort === 'name' || rawSort === 'completeness' ? rawSort : 'date';
    const dir = rawDir === 'asc' ? 'asc' : 'desc';

    const payload = queryIpoIssues({
      q: typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : undefined,
      segment,
      status,
      category,
      stage,
      completeness,
      year: typeof req.query.year === 'string' ? req.query.year.slice(0, 10) : undefined,
      industry: typeof req.query.industry === 'string' ? req.query.industry.slice(0, 80) : undefined,
      outcome,
      sort,
      dir,
      page: Number(req.query.page) || 1,
      pageSize: Number(req.query.pageSize) || 25,
    });
    res.json(payload);
  } catch (err) {
    console.error('IPO list error:', err);
    res.status(500).json({ error: 'Unable to query IPO issues' });
  }
});

app.get('/api/ipo/issues/:slug', (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().slice(0, 120);
    if (!slug || !/^[a-z0-9-]+$/i.test(slug)) {
      res.status(400).json({ error: 'Invalid IPO identifier' });
      return;
    }
    const detail = getIpoDetailBySlug(slug);
    if (!detail) {
      res.status(404).json({ error: 'IPO record not found' });
      return;
    }
    res.json(detail);
  } catch (err) {
    console.error('IPO detail error:', err);
    res.status(500).json({ error: 'Unable to load IPO research profile' });
  }
});

app.get('/api/ipo/sources', (_req, res) => {
  try {
    res.json(getIpoSourceRegistryPayload());
  } catch (err) {
    console.error('IPO sources error:', err);
    res.status(500).json({ error: 'Unable to load IPO source registry' });
  }
});

app.post('/api/ipo/sources/refresh', async (_req, res) => {
  try {
    if (Date.now() - lastIpoManualRefreshMs < 60 * 1000) {
      res.status(429).json({ error: 'Please wait a minute before refreshing public RSS feeds again.' });
      return;
    }
    lastIpoManualRefreshMs = Date.now();
    const result = await refreshIpoPublicFeeds();
    res.json(result);
  } catch (err) {
    console.error('IPO RSS refresh error:', err);
    res.status(500).json({ error: 'Unable to refresh public IPO feeds' });
  }
});

// ---- NORTHMAN ECONOMIA (Global Economic Observatory — Public Reads + Admin Ops) ----
app.use('/api/economia', economiaRoutes);

// ---- MARKET DATA FEED ENGINE (Upstox V3 LTPC — Public Read-Only + Admin-Only Controls) ----
app.use('/api/market-data', privateMarketDataRoutes);
app.use('/api/private/market-data', privateMarketDataRoutes);

// ---- NORTHMAN AI (Guest Accessible + Optional Google Auth Per-User Persistence) ----
async function resolveAiCallerIdentity(req: Request): Promise<{
  ok: boolean;
  status?: number;
  error?: string;
  caller?: CallerIdentity;
}> {
  const token = extractBearerToken(req);
  if (token) {
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
    }
    return { ok: true, caller: { ownerUid: verified.uid, guestSessionId: null } };
  }

  const rawGuest =
    (typeof req.headers['x-northman-guest-id'] === 'string' ? req.headers['x-northman-guest-id'] : null) ??
    (typeof req.query.guestSessionId === 'string' ? req.query.guestSessionId : null) ??
    (typeof req.body?.guestSessionId === 'string' ? req.body.guestSessionId : null);

  if (isValidGuestSessionId(rawGuest)) {
    return { ok: true, caller: { ownerUid: null, guestSessionId: rawGuest.trim() } };
  }

  return {
    ok: false,
    status: 400,
    error: 'Missing valid x-northman-guest-id header or authenticated session.',
  };
}

app.get('/api/ai/conversations', async (req, res) => {
  const resolved = await resolveAiCallerIdentity(req);
  if (!resolved.ok || !resolved.caller) {
    return res.status(resolved.status ?? 400).json({ error: resolved.error });
  }
  const conversations = northmanAiStore.listConversations(resolved.caller);
  res.json({ conversations, authenticated: Boolean(resolved.caller.ownerUid) });
});

app.get('/api/ai/conversations/:id', async (req, res) => {
  const resolved = await resolveAiCallerIdentity(req);
  if (!resolved.ok || !resolved.caller) {
    return res.status(resolved.status ?? 400).json({ error: resolved.error });
  }
  const conv = northmanAiStore.getConversation(resolved.caller, req.params.id);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found or access denied' });
  }
  res.json({ conversation: conv });
});

app.delete('/api/ai/conversations/:id', async (req, res) => {
  const resolved = await resolveAiCallerIdentity(req);
  if (!resolved.ok || !resolved.caller) {
    return res.status(resolved.status ?? 400).json({ error: resolved.error });
  }
  const deleted = northmanAiStore.deleteConversation(resolved.caller, req.params.id);
  res.status(deleted ? 200 : 404).json({ ok: deleted });
});

app.delete('/api/ai/conversations', async (req, res) => {
  try {
    const resolved = await resolveAiCallerIdentity(req);
    if (!resolved.ok || !resolved.caller) {
      return res.status(resolved.status ?? 400).json({ error: resolved.error });
    }
    const count = northmanAiStore.clearAllConversations(resolved.caller);
    res.json({ ok: true, cleared: count });
  } catch (err) {
    res.status(500).json({ error: (err as Error)?.message ?? 'Unable to clear conversations' });
  }
});

app.get('/api/ai/portfolio', async (req, res) => {
  try {
    const resolved = await resolveAiCallerIdentity(req);
    if (!resolved.ok || !resolved.caller) {
      return res.status(resolved.status ?? 400).json({ error: resolved.error });
    }
    const saved = northmanAiStore.getResearchPortfolio(resolved.caller);
    res.json({ portfolio: saved });
  } catch (err) {
    res.status(500).json({ error: (err as Error)?.message ?? 'Unable to load saved portfolio' });
  }
});

app.post('/api/ai/portfolio', async (req, res) => {
  const resolved = await resolveAiCallerIdentity(req);
  if (!resolved.ok || !resolved.caller) {
    return res.status(resolved.status ?? 400).json({ error: resolved.error });
  }
  const holdings = Array.isArray(req.body?.holdings)
    ? (req.body.holdings as ResearchPortfolioHoldingInput[]).slice(0, 20)
    : [];
  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 80) : 'Research Portfolio';
  const saved = northmanAiStore.saveResearchPortfolio(resolved.caller, name, holdings);
  res.json({ portfolio: saved });
});

app.post('/api/ai/portfolio/analyze', async (req, res) => {
  const resolved = await resolveAiCallerIdentity(req);
  if (!resolved.ok || !resolved.caller) {
    return res.status(resolved.status ?? 400).json({ error: resolved.error });
  }
  const rateKey = resolved.caller.ownerUid ?? resolved.caller.guestSessionId ?? req.ip ?? 'anon';
  const rl = northmanAiStore.checkRateLimit(`portfolio:${rateKey}`, 25, 5 * 60 * 1000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({ error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` });
  }
  const holdings = Array.isArray(req.body?.holdings)
    ? (req.body.holdings as ResearchPortfolioHoldingInput[]).slice(0, 20)
    : [];
  if (holdings.length === 0) {
    return res.status(400).json({ error: 'Provide at least 1 holding to analyze.' });
  }
  try {
    const analysis = await resolvePortfolioViaService(holdings);
    res.json({ analysis });
  } catch (err) {
    res.status(500).json({ error: (err as Error)?.message ?? 'Portfolio analysis failed' });
  }
});

app.get('/api/ai/status', async (req, res) => {
  try {
    const resolved = await resolveAiCallerIdentity(req);
    const callerKey =
      resolved.ok && resolved.caller
        ? resolved.caller.ownerUid
          ? `u:${resolved.caller.ownerUid}`
          : `g:${resolved.caller.guestSessionId}`
        : `ip:${req.ip ?? 'anon'}`;
    const status = getNorthManAiPublicStatus(callerKey);
    res.setHeader('Cache-Control', 'no-store');
    res.json(status);
  } catch {
    res.status(500).json({ error: 'Unable to check AI service status' });
  }
});

app.get('/api/ai/diagnostics', (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getNorthManAiDiagnostics());
  } catch {
    res.status(500).json({ error: 'Unable to read AI diagnostics' });
  }
});

app.post('/api/ai/chat', async (req, res) => {
  const resolved = await resolveAiCallerIdentity(req);
  if (!resolved.ok || !resolved.caller) {
    return res.status(resolved.status ?? 400).json({ error: resolved.error });
  }

  const limits = getAiLimitsConfig();
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  if (!query || query.length > limits.maxPromptChars) {
    return res.status(400).json({
      error: `Query must be between 1 and ${limits.maxPromptChars.toLocaleString('en-IN')} characters.`,
    });
  }

  const callerKey = resolved.caller.ownerUid
    ? `u:${resolved.caller.ownerUid}`
    : `g:${resolved.caller.guestSessionId}`;

  // Check quota without consuming yet so failed calls or unconfigured Data Assist fallbacks never waste visitor quota
  const quota = northmanAiStore.checkAndConsumePersistentQuota({
    callerKey,
    ipAddress: req.ip ?? null,
    dailyLimit: limits.dailyLimit,
    minuteLimit: limits.minuteLimit,
    ipDailyLimit: limits.ipDailyLimit,
    ipMinuteLimit: limits.ipMinuteLimit,
    consume: false,
  });

  if (!quota.allowed) {
    res.setHeader('Retry-After', String(quota.retryAfterSec));
    const msg =
      quota.reason === 'daily_limit'
        ? `You have reached today's free NorthMan AI limit (${limits.dailyLimit} queries per day). Your terminal workspaces and RiskRay tools remain fully open.`
        : quota.reason === 'minute_limit'
          ? `Please wait ${quota.retryAfterSec}s before sending another question (limit: ${limits.minuteLimit} per minute).`
          : `NorthMan AI is experiencing heavy traffic from your network. Please wait ${quota.retryAfterSec}s and try again.`;
    return res.status(429).json({
      error: msg,
      code: quota.reason,
      retryAfterSec: quota.retryAfterSec,
      remainingToday: quota.remainingToday,
      dailyLimit: quota.dailyLimit,
      minuteLimit: limits.minuteLimit,
    });
  }

  const rawDepth = req.body?.depthMode;
  const depthMode: AiDepthMode =
    rawDepth === 'quick' || rawDepth === 'standard' || rawDepth === 'deep' ? rawDepth : 'auto';
  const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId : null;
  const context =
    req.body?.context && typeof req.body.context === 'object'
      ? (req.body.context as AiPageContext)
      : null;
  const portfolioHoldings = Array.isArray(req.body?.portfolioHoldings)
    ? (req.body.portfolioHoldings as ResearchPortfolioHoldingInput[]).slice(0, 20)
    : undefined;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  const sendSse = (event: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    const turnResult = await runNorthManAiTurn({
      caller: resolved.caller,
      conversationId,
      query,
      depthMode,
      context,
      portfolioHoldings,
      onEvent: sendSse,
    });
    if (turnResult.liveProviderSucceeded) {
      northmanAiStore.checkAndConsumePersistentQuota({
        callerKey,
        ipAddress: req.ip ?? null,
        dailyLimit: limits.dailyLimit,
        minuteLimit: limits.minuteLimit,
        ipDailyLimit: limits.ipDailyLimit,
        ipMinuteLimit: limits.ipMinuteLimit,
        consume: true,
      });
    }
    sendSse({ type: 'done' });
  } catch (err) {
    sendSse({ type: 'error', error: (err as Error)?.message ?? 'NorthMan AI stream failure' });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// ---- NorthMan Paper Trading (Protected by Google / Firebase Authentication & Per-User Isolation) ----
app.use('/api/paper', requireFirebaseAuth);

app.post('/api/paper/auth/sync', async (req, res) => {
  try {
    const authUser = req.auth!;
    const profile = paperTradingStore.upsertUserProfile({
      uid: authUser.uid,
      email: authUser.email,
      displayName: authUser.displayName,
      photoURL: authUser.photoURL,
    });
    const defaultAccount = paperTradingStore.ensureUserWorkspace(authUser.uid);
    res.json({ profile, defaultAccount });
  } catch (err) {
    console.error('Auth profile sync error:', err);
    res.status(500).json({ error: 'Unable to sync Paper Trading profile' });
  }
});

app.get('/api/paper/profile/export', (req, res) => {
  try {
    const bundle = paperTradingStore.exportUserData(req.auth!.uid);
    res.json(bundle);
  } catch (err) {
    console.error('Export user paper data error:', err);
    res.status(500).json({ error: 'Unable to export Paper Trading data' });
  }
});

app.delete('/api/paper/profile', (req, res) => {
  try {
    const outcome = paperTradingStore.deleteUserWorkspace(req.auth!.uid);
    res.json({ ok: true, ...outcome });
  } catch (err) {
    console.error('Delete user paper workspace error:', err);
    res.status(500).json({ error: 'Unable to delete Paper Trading data' });
  }
});

app.get('/api/paper/securities', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const exchange = typeof req.query.exchange === 'string' ? req.query.exchange : undefined;
    const rawType = typeof req.query.securityType === 'string' ? req.query.securityType : 'EQUITIES_ONLY';
    const securityType = (
      ['All', 'EQUITIES_ONLY', 'Common Stock', 'Share Class', 'ADR', 'ETF'].includes(rawType)
        ? rawType
        : 'EQUITIES_ONLY'
    ) as 'All' | 'EQUITIES_ONLY' | USSecurityType;
    const sector = typeof req.query.sector === 'string' ? req.query.sector : undefined;
    const includeDelisted = req.query.includeDelisted === 'true';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 40;
    const result = await usSecurityMaster.searchSecurities({
      q,
      exchange,
      securityType,
      sector,
      includeDelisted,
      limit,
    });
    res.json(result);
  } catch (err) {
    console.error('Paper securities search error:', err);
    res.status(500).json({ error: 'Unable to search US Security Master' });
  }
});

app.get('/api/paper/markets/overview', async (_req, res) => {
  try {
    const overview = await usSecurityMaster.getMarketOverview();
    res.json(overview);
  } catch (err) {
    console.error('Paper market overview error:', err);
    res.status(500).json({ error: 'Unable to load US market overview' });
  }
});

app.get('/api/paper/quotes', async (req, res) => {
  try {
    const raw = typeof req.query.symbols === 'string' ? req.query.symbols : 'AAPL,MSFT,NVDA,SPY,QQQ';
    const symbols = raw.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 40);
    const quotes = await paperMarketDataEngine.getQuotes(symbols, req.query.refresh === 'true');
    res.json({ quotes });
  } catch (err) {
    console.error('Paper quotes error:', err);
    res.status(500).json({ error: 'Unable to fetch US quotes' });
  }
});

app.get('/api/paper/chart/:ticker', async (req, res) => {
  try {
    const tfRaw = typeof req.query.timeframe === 'string' ? req.query.timeframe : '1D';
    const validTfs: ChartTimeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W', '1M'];
    const timeframe = validTfs.includes(tfRaw as ChartTimeframe) ? (tfRaw as ChartTimeframe) : '1D';
    const security = await usSecurityMaster.getSecurity(req.params.ticker);
    const data = await paperMarketDataEngine.getHistoricalBars(req.params.ticker, timeframe);
    res.json({ security, ...data });
  } catch (err) {
    console.error('Paper chart error:', err);
    res.status(500).json({ error: 'Unable to fetch US chart data' });
  }
});

app.get('/api/paper/workspace', async (req, res) => {
  try {
    const ownerUid = req.auth!.uid;
    paperTradingStore.upsertUserProfile({
      uid: ownerUid,
      email: req.auth!.email,
      displayName: req.auth!.displayName,
      photoURL: req.auth!.photoURL,
    });
    const requestedAcct = typeof req.query.accountId === 'string' ? req.query.accountId : null;
    // If requestedAcct does not belong to user, fall back safely to user's own primary account (never another user's)
    const ownedAccount = requestedAcct
      ? paperTradingStore.getAccountForOwner(ownerUid, requestedAcct)
      : null;
    const effectiveAccountId = ownedAccount?.id ?? null;
    const snapshot = await paperTradingService.getWorkspaceSnapshot(ownerUid, effectiveAccountId);
    res.json(snapshot);
  } catch (err) {
    console.error('Paper workspace snapshot error:', err);
    res.status(500).json({ error: 'Unable to load Paper Trading workspace' });
  }
});

app.post('/api/paper/accounts', async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : 'US Trading Account';
    const accountType = req.body?.accountType === 'CASH' ? 'CASH' : 'MARGIN';
    const capNum = Number(req.body?.initialCapital);
    const allowed = [10_000, 25_000, 50_000, 100_000, 250_000];
    const initialCapital = allowed.includes(capNum) ? capNum : 100_000;
    const account = paperTradingStore.createAccount(req.auth!.uid, { name, accountType, initialCapital });
    res.status(201).json({ account });
  } catch (err) {
    console.error('Create paper account error:', err);
    res.status(500).json({ error: 'Unable to create virtual account' });
  }
});

app.patch('/api/paper/accounts/:id', async (req, res) => {
  try {
    const account = paperTradingStore.updateAccountSettings(req.auth!.uid, req.params.id, req.body ?? {});
    if (!account) {
      res.status(403).json({ error: 'Account not found or access denied' });
      return;
    }
    res.json({ account });
  } catch (err) {
    console.error('Update paper account error:', err);
    res.status(500).json({ error: 'Unable to update virtual account settings' });
  }
});

app.post('/api/paper/accounts/:id/reset', async (req, res) => {
  try {
    const cap = req.body?.initialCapital !== undefined ? Number(req.body.initialCapital) : undefined;
    const account = paperTradingService.resetAccount({
      ownerUid: req.auth!.uid,
      accountId: req.params.id,
      initialCapital: cap,
    });
    if (!account) {
      res.status(403).json({ error: 'Account not found or access denied' });
      return;
    }
    res.json({ account });
  } catch (err) {
    console.error('Reset paper account error:', err);
    res.status(500).json({ error: 'Unable to reset virtual account' });
  }
});

app.post('/api/paper/orders', async (req, res) => {
  try {
    const result = await paperTradingService.submitOrder(req.auth!.uid, req.body as PaperOrderRequest);
    res.status(result.accepted ? 201 : 400).json(result);
  } catch (err) {
    console.error('Paper order submission error:', err);
    res.status(500).json({ accepted: false, error: 'Order routing failure on server' });
  }
});

app.post('/api/paper/orders/:id/cancel', async (req, res) => {
  try {
    const primary = paperTradingStore.getAccountForOwner(req.auth!.uid);
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : primary?.id ?? '';
    const result = await paperTradingService.cancelOrder(req.auth!.uid, accountId, req.params.id);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    console.error('Paper order cancel error:', err);
    res.status(500).json({ ok: false, error: 'Unable to cancel order' });
  }
});

app.post('/api/paper/positions/close', async (req, res) => {
  try {
    const result = await paperTradingService.closePosition(req.auth!.uid, req.body);
    res.status(result.accepted ? 200 : 400).json(result);
  } catch (err) {
    console.error('Paper close position error:', err);
    res.status(500).json({ accepted: false, error: 'Unable to close position' });
  }
});

app.post('/api/paper/replay/step', async (req, res) => {
  try {
    const { accountId, ticker, bar } = req.body as { accountId: string; ticker: string; bar: OhlcvBar };
    const result = await paperTradingService.stepReplayBar(req.auth!.uid, accountId, ticker, bar);
    res.json(result);
  } catch (err) {
    console.error('Replay step error:', err);
    res.status(500).json({ executedFills: [], error: 'Replay step failed' });
  }
});

app.post('/api/paper/corporate-actions/sync', async (req, res) => {
  try {
    const primary = paperTradingStore.getAccountForOwner(req.auth!.uid);
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : primary?.id ?? '';
    const result = await paperTradingService.syncCorporateActionsForAccount(req.auth!.uid, accountId);
    res.json(result);
  } catch (err) {
    console.error('Corporate actions sync error:', err);
    res.status(500).json({ applied: [], error: 'Unable to sync corporate actions' });
  }
});

app.post('/api/paper/watchlists', (req, res) => {
  try {
    const ownerUid = req.auth!.uid;
    const requestedAcct = typeof req.body?.accountId === 'string' ? req.body.accountId : null;
    const account = paperTradingStore.getAccountForOwner(ownerUid, requestedAcct);
    if (!account) {
      res.status(403).json({ error: 'Account not found or access denied' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Custom Watchlist';
    const tickers = Array.isArray(req.body?.tickers) ? req.body.tickers.map((t: unknown) => String(t).toUpperCase()) : [];
    const wl = {
      id: `wl-${crypto.randomUUID().slice(0, 8)}`,
      accountId: account.id,
      name: name || 'Custom Watchlist',
      isDefault: false,
      tickers,
      favorites: [],
    };
    paperTradingStore.upsertWatchlist(wl);
    res.status(201).json({ watchlist: wl });
  } catch (err) {
    res.status(500).json({ error: 'Unable to create watchlist' });
  }
});

app.patch('/api/paper/watchlists/:id', (req, res) => {
  try {
    const ownerUid = req.auth!.uid;
    const requestedAcct = typeof req.body?.accountId === 'string' ? req.body.accountId : null;
    const account = paperTradingStore.getAccountForOwner(ownerUid, requestedAcct);
    if (!account) {
      res.status(403).json({ error: 'Account not found or access denied' });
      return;
    }
    const existing = paperTradingStore.listWatchlists(account.id).find((w) => w.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Watchlist not found' });
      return;
    }
    const next = {
      ...existing,
      name: typeof req.body?.name === 'string' ? req.body.name.trim() || existing.name : existing.name,
      tickers: Array.isArray(req.body?.tickers)
        ? Array.from(new Set<string>(req.body.tickers.map((t: unknown) => String(t).toUpperCase())))
        : existing.tickers,
      favorites: Array.isArray(req.body?.favorites)
        ? Array.from(new Set<string>(req.body.favorites.map((t: unknown) => String(t).toUpperCase())))
        : existing.favorites,
    };
    paperTradingStore.upsertWatchlist(next);
    res.json({ watchlist: next });
  } catch (err) {
    res.status(500).json({ error: 'Unable to update watchlist' });
  }
});

app.delete('/api/paper/watchlists/:id', (req, res) => {
  try {
    const deleted = paperTradingStore.deleteWatchlistForOwner(req.auth!.uid, req.params.id);
    res.status(deleted ? 200 : 404).json({ ok: deleted });
  } catch {
    res.status(500).json({ error: 'Unable to delete watchlist' });
  }
});

app.post('/api/paper/alerts', (req, res) => {
  try {
    const ownerUid = req.auth!.uid;
    const requestedAcct = typeof req.body?.accountId === 'string' ? req.body.accountId : null;
    const account = paperTradingStore.getAccountForOwner(ownerUid, requestedAcct);
    if (!account) {
      res.status(403).json({ error: 'Account not found or access denied' });
      return;
    }
    const alert = paperTradingService.createAlert({
      ownerUid,
      accountId: account.id,
      ticker: String(req.body?.ticker ?? 'AAPL'),
      condition: req.body?.condition ?? 'ABOVE',
      threshold: Number(req.body?.threshold ?? 0),
    });
    res.status(201).json({ alert });
  } catch {
    res.status(500).json({ error: 'Unable to create alert' });
  }
});

app.delete('/api/paper/alerts/:id', (req, res) => {
  try {
    const deleted = paperTradingStore.deleteAlertForOwner(req.auth!.uid, req.params.id);
    res.status(deleted ? 200 : 404).json({ ok: deleted });
  } catch {
    res.status(500).json({ error: 'Unable to delete alert' });
  }
});

app.post('/api/paper/journal', (req, res) => {
  try {
    const ownerUid = req.auth!.uid;
    const requestedAcct = typeof req.body?.accountId === 'string' ? req.body.accountId : null;
    const account = paperTradingStore.getAccountForOwner(ownerUid, requestedAcct);
    if (!account) {
      res.status(403).json({ error: 'Account not found or access denied' });
      return;
    }
    const entry = paperTradingService.upsertJournal(ownerUid, account.id, req.body ?? {});
    res.status(201).json({ entry });
  } catch {
    res.status(500).json({ error: 'Unable to save journal entry' });
  }
});

app.delete('/api/paper/journal/:id', (req, res) => {
  try {
    const deleted = paperTradingStore.deleteJournalEntryForOwner(req.auth!.uid, req.params.id);
    res.status(deleted ? 200 : 404).json({ ok: deleted });
  } catch {
    res.status(500).json({ error: 'Unable to delete journal entry' });
  }
});

app.get('/api/paper/chart-prefs', (req, res) => {
  res.json(paperTradingStore.getChartPrefs(req.auth!.uid));
});

app.put('/api/paper/chart-prefs', (req, res) => {
  const saved = paperTradingStore.saveChartPrefs(req.auth!.uid, req.body as ChartPreferences);
  res.json(saved);
});

// ---- Technical SEO & AI Crawler Endpoints (/robots.txt, /llms.txt, /llms-full.txt & Dynamic /sitemap.xml) ----
app.get('/robots.txt', (req, res) => {
  const origin = resolvePublicOriginForServer(req);
  res.type('text/plain; charset=utf-8').send(buildRobotsTxt(origin));
});

for (const llmFile of ['llms.txt', 'llms-full.txt'] as const) {
  app.get(`/${llmFile}`, async (_req, res) => {
    try {
      const filePath = path.resolve(__dirname, 'public', llmFile);
      const content = await fs.readFile(filePath, 'utf8');
      res
        .type('text/plain; charset=utf-8')
        .set('Cache-Control', 'public, max-age=3600')
        .send(content);
    } catch {
      res.status(404).type('text/plain; charset=utf-8').send(`${llmFile} not found`);
    }
  });
}

app.get('/sitemap.xml', async (req, res) => {
  try {
    const origin = resolvePublicOriginForServer(req);
    const xml = await buildDynamicSitemapXml(origin);
    res
      .type('application/xml; charset=utf-8')
      .set('Cache-Control', 'public, max-age=3600')
      .send(xml);
  } catch (err) {
    console.error('Failed to generate sitemap.xml:', err);
    res.status(500).type('text/plain').send('Unable to generate sitemap');
  }
});

// ---- IndexNow Key Verification & Admin-Only Submission Endpoints ----
app.get(/^\/([a-fA-F0-9]{32,64}\.txt)$/, (req, res, next) => {
  const matchedKey = isValidIndexNowKeyFileRequest(req.path);
  if (!matchedKey) return next();
  res
    .type('text/plain; charset=utf-8')
    .set('Cache-Control', 'public, max-age=3600')
    .send(matchedKey);
});

const requireSeoAdmin: express.RequestHandler = (req, res, next) => {
  requireFirebaseAuth(req, res, () => {
    const email = req.auth?.email?.trim().toLowerCase() ?? '';
    const allowed = parseEconomiaAdminEmails(process.env.ECONOMIA_ADMIN_EMAILS);
    if (!email || !req.auth?.emailVerified || !allowed.has(email)) {
      res.status(403).json({ error: 'Administrator privileges required for SEO operations.' });
      return;
    }
    next();
  });
};

app.get('/api/seo/indexnow/status', requireSeoAdmin, (_req, res) => {
  res.json(getIndexNowStatus());
});

app.post('/api/seo/indexnow/submit', requireSeoAdmin, async (req, res) => {
  const rawUrls = Array.isArray(req.body?.urls) ? req.body.urls.slice(0, 500) : [];
  if (rawUrls.length === 0) {
    res.status(400).json({ error: 'Provide a non-empty urls array of canonical public URLs.' });
    return;
  }
  const dryRun = req.body?.dryRun === true;
  const origin = resolvePublicOriginForServer(req);
  const result = await submitUrlsToIndexNow(
    rawUrls.filter((u: unknown): u is string => typeof u === 'string'),
    origin,
    { dryRun }
  );
  res.json(result);
});

// ---- Vite Middleware / Production Static Serving ----
function isHtmlDocumentRequest(req: Request): boolean {
  const p = req.path;
  if (
    p.startsWith('/api/') ||
    p.startsWith('/ws') ||
    p.startsWith('/@') ||
    p.startsWith('/src/') ||
    p.startsWith('/node_modules/') ||
    p.startsWith('/assets/')
  ) {
    return false;
  }
  if (
    !p.startsWith('/economia/indicators/') &&
    !p.startsWith('/economia/countries/') &&
    path.extname(p)
  ) {
    return false;
  }
  const accept = req.headers.accept ?? '';
  return accept.includes('text/html') || accept === '' || accept.includes('*/*');
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  let viteServer: { close: () => Promise<void> } | null = null;

  if (!isProd) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : {}),
      },
      appType: 'spa',
    });
    viteServer = vite;

    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed) return next();
          const code = transformed.code.replace(
            /const createWebSocketModuleRunnerTransport = \(options\) => \{[\s\S]*?ws\.send\(JSON\.stringify\(data\)\);\s*\}\s*\};(?:\s*\};)?/,
            'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, disconnect() {}, send() {} });'
          );
          res
            .status(200)
            .set({
              'Content-Type': 'application/javascript; charset=utf-8',
              'Cache-Control': 'no-cache',
            })
            .end(code);
        } catch (err) {
          next(err);
        }
      });
    }

    app.get('*', async (req, res, next) => {
      if (!isHtmlDocumentRequest(req)) return next();
      try {
        const templatePath = path.resolve(__dirname, 'index.html');
        const rawHtml = await fs.readFile(templatePath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const origin = resolvePublicOriginForServer(req);
        const ssr = await renderSsrPageHtml(transformed, req.path, origin);
        res
          .status(ssr.httpStatus)
          .set({
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=0, must-revalidate',
            ...(ssr.httpStatus === 404 ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
          })
          .end(ssr.html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const distIndexHtml = await fs.readFile(path.join(distDir, 'index.html'), 'utf-8').catch(() => '');

    app.get('/', async (req, res, next) => {
      if (!distIndexHtml) return next();
      const origin = resolvePublicOriginForServer(req);
      const ssr = await renderSsrPageHtml(distIndexHtml, '/', origin);
      res
        .status(ssr.httpStatus)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=0, must-revalidate',
        })
        .end(ssr.html);
    });

    app.use(express.static(distDir));
    app.get('*', async (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found' });
        return;
      }
      if (!isHtmlDocumentRequest(req)) {
        res.status(404).type('text/plain').send('Not Found');
        return;
      }
      if (!distIndexHtml) {
        res.status(503).type('text/plain').send('Frontend bundle not built');
        return;
      }
      const origin = resolvePublicOriginForServer(req);
      const ssr = await renderSsrPageHtml(distIndexHtml, req.path, origin);
      res
        .status(ssr.httpStatus)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=0, must-revalidate',
          ...(ssr.httpStatus === 404 ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
        })
        .end(ssr.html);
    });
  }

  const httpServer = http.createServer(app);
  paperMarketDataEngine.attachWebSocketServer(httpServer);
  upstoxFeedEngine.attachPrivateWebSocketServer(httpServer);

  httpServer.listen(PORT, HOST, () => {
    console.log(`NorthMan Analytics terminal server listening on http://${HOST}:${PORT}`);
    // Safe idempotent first-start initialization after Railway volume mount (/app/server/data)
    void ensureServerDataInitialized()
      .then((report) => {
        for (const item of report.items) {
          if (item.status === 'seeded' || item.status === 'seed_missing' || item.status === 'insufficient_space' || item.status === 'failed') {
            console.log(`[ServerDataInit] ${item.file} status=${item.status}: ${item.message}`);
          }
        }
        if (process.env.ECONOMIA_DISABLE_AUTO_RESUME !== 'true') {
          try {
            const recovery = recoverUnfinishedCampaignOnStartup();
            if (recovery.recovered) {
              console.log(`[Economia] Startup recovery: ${recovery.reason}`);
            }
          } catch (recErr) {
            console.error('[Economia] Startup recovery failed:', (recErr as Error).message);
          }
        }
      })
      .catch((err) => {
        console.error('[ServerDataInit] Unexpected error:', (err as Error).message);
      });
    // Non-blocking initialization of Indian, Global & US Paper Trading security masters
    void securityMaster.ensureInitialized();
    void globalEquityService.ensureInitialized();
    void usSecurityMaster.ensureInitialized();
    void mutualFundService.ensureInitialized();
    void etfResearchService.ensureInitialized();
    void debtSecuritiesService.ensureInitialized();
    paperTradingService.initListeners();
    // Strictly opt-in: never starts Upstox feed during deployment unless UPSTOX_AUTO_CONNECT=true
    upstoxFeedEngine.maybeAutoConnectOnStartup();
  });

  const handleShutdown = () => {
    const failsafe = setTimeout(() => process.exit(0), 1500);
    failsafe.unref();
    try {
      httpServer.closeAllConnections?.();
    } catch {
      // Non-fatal
    }
    void Promise.allSettled([
      upstoxFeedEngine.shutdown(),
      viteServer ? viteServer.close() : Promise.resolve(),
    ]).finally(() => {
      try {
        ipoStore.close();
      } catch {
        // Non-fatal
      }
      try {
        closeEconomiaDb();
      } catch {
        // Non-fatal
      }
      httpServer.close(() => {
        clearTimeout(failsafe);
        process.exit(0);
      });
    });
  };
  httpServer.on('error', (err) => {
    console.error(`[Server] HTTP server error on ${HOST}:${PORT}:`, err);
    process.exit(1);
  });

  process.once('SIGTERM', handleShutdown);
  process.once('SIGINT', handleShutdown);
}

startServer().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
