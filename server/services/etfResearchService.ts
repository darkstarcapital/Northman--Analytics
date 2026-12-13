import zlib from 'zlib';
import { fetchYahooBatchQuotes, fetchYahooChart } from './yahooSession.ts';
import { multiAssetStore } from './multiAssetStore.ts';
import { mutualFundService } from './mutualFundService.ts';
import type {
  EtfAssetCategory,
  EtfDetailResponse,
  EtfSummary,
  MultiAssetSharkLensItem,
  NavPoint,
} from '../../src/types/multiAsset.ts';
import {
  computeFundRiskMetrics,
  computeHorizonReturnPct,
  computePeriodicReturnsTable,
  computePremiumDiscountPct,
} from '../../src/utils/multiAssetCalculations.ts';
import { evaluateEtfRiskRay } from '../../src/utils/multiAssetRiskRay.ts';

const UPSTOX_NSE_URL = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface RawUpstoxEtf {
  segment?: string;
  name?: string;
  isin?: string;
  instrument_type?: string;
  trading_symbol?: string;
}

const FLAGSHIP_ETF_PRIORITY = [
  'NIFTYBEES',
  'BANKBEES',
  'JUNIORBEES',
  'ITBEES',
  'GOLDBEES',
  'SILVERBEES',
  'LIQUIDBEES',
  'LTGILTBEES',
  'SETFNIF50',
  'MON100',
  'MAFANG',
  'CPSEETF',
  'PSUBNKBEES',
  'PHARMABEES',
  'AUTOBEES',
  'MOM100',
  'MID150BEES',
  'HDFCNIFTY',
  'ICICIB22',
  'SETFNIFBK',
];

function classifyEtfCategory(symbol: string, name: string): {
  category: EtfAssetCategory;
  benchmarkName: string;
  benchmarkYahoo: string;
} {
  const txt = `${symbol} ${name}`.toUpperCase();
  if (txt.includes('GOLD') || txt.includes('SILVER')) {
    return {
      category: 'Commodity (Gold / Silver)',
      benchmarkName: txt.includes('SILVER') ? 'Domestic Physical Silver Spot Proxy' : 'Domestic Physical Gold Spot Proxy',
      benchmarkYahoo: txt.includes('SILVER') ? 'SILVERBEES.NS' : 'GOLDBEES.NS',
    };
  }
  if (txt.includes('LIQUID') || txt.includes('GILT') || /\bSDL\b/.test(txt) || txt.includes('BHARAT BOND') || txt.includes('EBBETF') || /\b1D\b/.test(txt)) {
    return {
      category: 'Debt / Liquid / Gilt',
      benchmarkName: txt.includes('LIQUID') ? 'NIFTY 1D Rate Index Proxy' : 'NIFTY G-Sec / Target Maturity Proxy',
      benchmarkYahoo: txt.includes('LIQUID') ? 'LIQUIDBEES.NS' : 'LTGILTBEES.NS',
    };
  }
  if (txt.includes('MON100') || txt.includes('MAFANG') || txt.includes('HNGSNGBEES') || txt.includes('MASPTOP50') || txt.includes('NASDAQ') || txt.includes('HANGSENG')) {
    return {
      category: 'International',
      benchmarkName: txt.includes('HANG') ? 'Hang Seng Index' : 'NASDAQ-100 / US Tech Index',
      benchmarkYahoo: txt.includes('HANG') ? '^HSI' : '^IXIC',
    };
  }
  const isItSector = /\bIT\b|ITBEES|TECHBEES|NIFTY\s*IT|TECH/.test(txt);
  const isBankSector = /\bBANK\b|BANKBEES|NIFTY\s*BANK|FINANCI/.test(txt);
  if (
    isBankSector ||
    isItSector ||
    txt.includes('PHARMA') ||
    txt.includes('AUTO') ||
    /\bPSU\b|PSUBNK/.test(txt) ||
    txt.includes('INFRA') ||
    txt.includes('CPSE') ||
    txt.includes('HEALTH') ||
    txt.includes('CONSUM') ||
    txt.includes('METAL') ||
    txt.includes('DEFENCE') ||
    /\bEV\b|ELECTRIC\s*VEH/.test(txt) ||
    txt.includes('POWER') ||
    txt.includes('CHEMICAL')
  ) {
    return {
      category: 'Sectoral / Thematic',
      benchmarkName: isBankSector ? 'NIFTY Bank' : isItSector ? 'NIFTY IT' : 'NIFTY 50 Sector Benchmark',
      benchmarkYahoo: isBankSector ? '^NSEBANK' : isItSector ? '^CNXIT' : '^NSEI',
    };
  }
  return {
    category: 'Broad Equity',
    benchmarkName: txt.includes('MID') ? 'NIFTY Midcap 150 Proxy' : txt.includes('JUNIOR') ? 'NIFTY Next 50 Proxy' : 'NIFTY 50',
    benchmarkYahoo: '^NSEI',
  };
}

class EtfResearchService {
  private catalog: EtfSummary[] = [];
  private bySymbol = new Map<string, EtfSummary>();
  private syncedAtMs = 0;
  private initPromise: Promise<void> | null = null;

  async ensureInitialized(): Promise<void> {
    if (this.catalog.length > 0 && Date.now() - this.syncedAtMs < 6 * 60 * 60 * 1000) {
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.loadCatalog().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async loadCatalog(): Promise<void> {
    await mutualFundService.ensureInitialized();

    const cached = multiAssetStore.getCachedSnapshot<EtfSummary[]>('nse_etf_catalog_v2');
    if (cached && cached.length > 0) {
      this.setCatalog(cached);
      return;
    }

    const retrievedAt = new Date().toISOString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      const res = await fetch(UPSTOX_NSE_URL, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const arr = JSON.parse(zlib.gunzipSync(buf).toString('utf8')) as RawUpstoxEtf[];

      const etfs: EtfSummary[] = [];
      const seenIsin = new Set<string>();
      for (const item of arr) {
        if (item.segment !== 'NSE_EQ') continue;
        const isin = item.isin?.trim().toUpperCase();
        const sym = item.trading_symbol?.trim().toUpperCase();
        const name = item.name?.trim();
        if (!isin || !isin.startsWith('INF') || !sym || !name || seenIsin.has(isin)) continue;
        seenIsin.add(isin);

        const amfiMatch = mutualFundService.findByIsinSync(isin);
        const cls = classifyEtfCategory(sym, amfiMatch?.schemeName ?? name);

        etfs.push({
          symbol: sym,
          exchangeSymbol: `${sym}.NS`,
          yahooTicker: `${sym}.NS`,
          isin,
          name: amfiMatch?.schemeName ?? name,
          amcName: amfiMatch?.amcName ?? (name.split('-')[0]?.trim() || 'Indian ETF AMC'),
          category: cls.category,
          underlyingBenchmark: cls.benchmarkName,
          benchmarkYahooTicker: cls.benchmarkYahoo,
          amfiSchemeCode: amfiMatch?.schemeCode ?? null,
          marketPrice: null,
          changeAbs: null,
          changePercent: null,
          previousClose: null,
          dayHigh: null,
          dayLow: null,
          week52High: null,
          week52Low: null,
          volume: null,
          avgVolume3M: null,
          officialNav: amfiMatch?.nav ?? null,
          officialNavDate: amfiMatch?.navDate ?? null,
          iNav: null,
          iNavStatus: 'UNAVAILABLE',
          premiumDiscountPct: null,
          trackingDifference1YPct: null,
          trackingError1YPct: null,
          priceProvenance: {
            sourceName: 'Yahoo Finance / NSE India ETF Exchange Feed',
            observationDate: null,
            retrievedAt,
            frequency: 'Delayed Intraday',
            status: 'UNAVAILABLE',
            unit: 'INR',
          },
          navProvenance: {
            sourceName: amfiMatch ? 'AMFI India Official Daily NAV Registry' : 'AMFI NAV Registry',
            observationDate: amfiMatch?.navDate ?? null,
            retrievedAt,
            frequency: 'Daily',
            status: amfiMatch?.nav ? 'LIVE' : 'UNAVAILABLE',
            unit: 'INR',
          },
        });
      }

      if (etfs.length > 0) {
        // Hydrate flagship ETF exchange quotes immediately in one clean batch
        const priority = etfs.filter((e) => FLAGSHIP_ETF_PRIORITY.includes(e.symbol));
        await this.hydrateQuotes(priority);
        this.setCatalog(etfs);
        multiAssetStore.setCachedSnapshot('nse_etf_catalog_v2', etfs, 2 * 60 * 60 * 1000);
      }
    } catch {
      // Keep clean state
    } finally {
      clearTimeout(timer);
    }
  }

  private setCatalog(list: EtfSummary[]) {
    this.catalog = list;
    this.bySymbol = new Map(list.map((e) => [e.symbol.toUpperCase(), e]));
    this.syncedAtMs = Date.now();
  }

  private async hydrateQuotes(items: EtfSummary[]): Promise<void> {
    const need = items.filter((e) => e.marketPrice === null);
    if (need.length === 0) return;

    const quotes = await fetchYahooBatchQuotes(need.map((e) => e.yahooTicker));
    const retrievedAt = new Date().toISOString();
    const todayIso = retrievedAt.slice(0, 10);

    for (const item of need) {
      const q = quotes.get(item.yahooTicker);
      if (!q || typeof q.regularMarketPrice !== 'number') continue;
      item.marketPrice = Number(q.regularMarketPrice.toFixed(2));
      item.previousClose = typeof q.regularMarketPreviousClose === 'number' ? Number(q.regularMarketPreviousClose.toFixed(2)) : null;
      item.changeAbs = typeof q.regularMarketChange === 'number' ? Number(q.regularMarketChange.toFixed(2)) : null;
      item.changePercent = typeof q.regularMarketChangePercent === 'number' ? Number(q.regularMarketChangePercent.toFixed(2)) : null;
      item.dayHigh = typeof q.regularMarketDayHigh === 'number' ? Number(q.regularMarketDayHigh.toFixed(2)) : null;
      item.dayLow = typeof q.regularMarketDayLow === 'number' ? Number(q.regularMarketDayLow.toFixed(2)) : null;
      item.week52High = typeof q.fiftyTwoWeekHigh === 'number' ? Number(q.fiftyTwoWeekHigh.toFixed(2)) : null;
      item.week52Low = typeof q.fiftyTwoWeekLow === 'number' ? Number(q.fiftyTwoWeekLow.toFixed(2)) : null;
      item.volume = typeof q.regularMarketVolume === 'number' ? q.regularMarketVolume : null;
      item.avgVolume3M = typeof q.averageDailyVolume3Month === 'number' ? q.averageDailyVolume3Month : null;
      item.premiumDiscountPct = computePremiumDiscountPct(item.marketPrice, item.officialNav);
      item.priceProvenance = {
        sourceName: 'Yahoo Finance / NSE India ETF Exchange Feed',
        observationDate: todayIso,
        retrievedAt,
        frequency: 'Delayed Intraday',
        status: q.marketState === 'REGULAR' ? 'DELAYED' : 'LIVE',
        unit: 'INR',
      };
    }
  }

  async queryDirectory(params: { q?: string; category?: string; page?: number; pageSize?: number }) {
    await this.ensureInitialized();
    const q = (params.q ?? '').trim().toLowerCase();
    const category = params.category && params.category !== 'All' ? params.category : null;

    const categorySet = new Set<string>();
    const filtered: EtfSummary[] = [];

    for (const e of this.catalog) {
      categorySet.add(e.category);
      if (category && e.category !== category) continue;
      if (q) {
        const hay = `${e.symbol} ${e.name} ${e.isin} ${e.amcName} ${e.underlyingBenchmark}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filtered.push(e);
    }

    filtered.sort((a, b) => {
      const aFlag = FLAGSHIP_ETF_PRIORITY.indexOf(a.symbol);
      const bFlag = FLAGSHIP_ETF_PRIORITY.indexOf(b.symbol);
      if (aFlag !== -1 || bFlag !== -1) {
        if (aFlag === -1) return 1;
        if (bFlag === -1) return -1;
        return aFlag - bFlag;
      }
      if ((a.volume ?? 0) !== (b.volume ?? 0)) return (b.volume ?? 0) - (a.volume ?? 0);
      return a.symbol.localeCompare(b.symbol);
    });

    const pageSize = Math.min(60, Math.max(10, Number(params.pageSize) || 25));
    const totalMatching = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);

    await this.hydrateQuotes(slice);

    return {
      totalEtfs: this.catalog.length,
      totalMatching,
      page,
      pageSize,
      totalPages,
      items: slice,
      facets: {
        categories: Array.from(categorySet).sort(),
      },
    };
  }

  findBySymbolOrIsinSync(identifier: string): EtfSummary | undefined {
    const clean = identifier.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
    return (
      this.bySymbol.get(clean) ??
      this.catalog.find((e) => e.isin.toUpperCase() === clean)
    );
  }

  async getEtfDetail(identifier: string): Promise<EtfDetailResponse | null> {
    await this.ensureInitialized();
    const etf = this.findBySymbolOrIsinSync(identifier);
    if (!etf) return null;

    await this.hydrateQuotes([etf]);
    const retrievedAt = new Date().toISOString();

    const [priceChart, benchChart, mfHistory] = await Promise.all([
      fetchYahooChart(etf.yahooTicker, '5y', '1d'),
      fetchYahooChart(etf.benchmarkYahooTicker, '5y', '1d'),
      etf.amfiSchemeCode ? mutualFundService.getNavHistory(etf.amfiSchemeCode) : Promise.resolve({ series: [], meta: null }),
    ]);

    const extractPoints = (chart: Awaited<ReturnType<typeof fetchYahooChart>>): NavPoint[] => {
      const ts = chart?.timestamp ?? [];
      const closes = chart?.indicators?.quote?.[0]?.close ?? [];
      const out: NavPoint[] = [];
      for (let i = 0; i < ts.length; i += 1) {
        const c = closes[i];
        if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
          out.push({ date: new Date(ts[i] * 1000).toISOString().slice(0, 10), value: Number(c.toFixed(2)) });
        }
      }
      return out;
    };

    const priceSeries = extractPoints(priceChart);
    const benchmarkSeries = extractPoints(benchChart);
    const navSeries = mfHistory.series;

    const primarySeries = navSeries.length >= 20 ? navSeries : priceSeries;
    const periodicReturns = computePeriodicReturnsTable(primarySeries, benchmarkSeries);
    const riskMetrics = computeFundRiskMetrics(primarySeries, benchmarkSeries, 6.25);

    // Build Price vs Official NAV Premium/Discount history on overlapping dates
    const navMap = new Map(navSeries.map((n) => [n.date, n.value]));
    const premiumDiscountSeries: EtfDetailResponse['premiumDiscountSeries'] = [];
    for (const p of priceSeries.slice(-260)) {
      const navVal = navMap.get(p.date);
      if (navVal && navVal > 0) {
        const pd = computePremiumDiscountPct(p.value, navVal);
        if (pd !== null) {
          premiumDiscountSeries.push({
            date: p.date,
            marketPrice: p.value,
            nav: navVal,
            premiumDiscountPct: pd,
          });
        }
      }
    }

    const r1YFund = computeHorizonReturnPct(primarySeries, 365).value;
    const r1YBench = computeHorizonReturnPct(benchmarkSeries, 365).value;
    const r3YFund = computeHorizonReturnPct(primarySeries, 365 * 3).value;
    const r3YBench = computeHorizonReturnPct(benchmarkSeries, 365 * 3).value;

    const trackingDifference1YPct =
      r1YFund !== null && r1YBench !== null ? Number((r1YFund - r1YBench).toFixed(2)) : null;
    const trackingDifference3YPct =
      r3YFund !== null && r3YBench !== null ? Number((r3YFund - r3YBench).toFixed(2)) : null;

    const avgAbsPremiumDiscountPct =
      premiumDiscountSeries.length > 0
        ? Number(
            (
              premiumDiscountSeries.reduce((s, x) => s + Math.abs(x.premiumDiscountPct), 0) /
              premiumDiscountSeries.length
            ).toFixed(2)
          )
        : null;

    const avgDailyTurnoverInr =
      etf.marketPrice !== null && (etf.avgVolume3M ?? etf.volume) !== null
        ? Math.round(etf.marketPrice * (etf.avgVolume3M ?? etf.volume ?? 0))
        : null;

    etf.trackingDifference1YPct = trackingDifference1YPct;
    etf.trackingError1YPct = riskMetrics.trackingErrorPct;

    const riskRay = evaluateEtfRiskRay({
      symbol: etf.symbol,
      trackingError1YPct: riskMetrics.trackingErrorPct,
      avgAbsPremiumDiscountPct,
      avgDailyTurnoverInr,
      volatilityPct: riskMetrics.volatilityPct,
      maxDrawdownPct: riskMetrics.maxDrawdownPct,
      asOfDate: etf.officialNavDate ?? etf.priceProvenance.observationDate,
    });

    const sharkItems: MultiAssetSharkLensItem[] = [
      {
        id: `etf-liq-${etf.symbol}`,
        title: `Exchange Turnover & Authorized Participant Liquidity (${etf.symbol})`,
        actorOrSource: 'NSE Secondary ETF Order Book',
        evidenceClass: 'AGGREGATE MARKET FLOW',
        direction:
          avgDailyTurnoverInr !== null && avgDailyTurnoverInr > 1_00_00_000
            ? 'INFLOW / ACCUMULATION'
            : 'NEUTRAL',
        metricValue:
          avgDailyTurnoverInr !== null ? `₹${(avgDailyTurnoverInr / 1e7).toFixed(2)} Cr / day` : 'UNAVAILABLE',
        reportDate: etf.priceProvenance.observationDate,
        filingLag: 'Delayed Intraday / EOD Volume',
        sourceName: 'Yahoo Finance / NSE Exchange Data',
        summary:
          'High secondary-market turnover tightens Market Price vs NAV spreads via institutional market-maker arbitrage.',
      },
      {
        id: `etf-prem-${etf.symbol}`,
        title: `Price-to-NAV Arbitrage Spread Signal`,
        actorOrSource: 'NorthMan ETF Execution Monitor',
        evidenceClass: 'DERIVED INSTITUTIONAL SIGNAL',
        direction: 'DISCLOSED POSITION',
        metricValue:
          etf.premiumDiscountPct !== null
            ? `${etf.premiumDiscountPct > 0 ? '+' : ''}${etf.premiumDiscountPct.toFixed(2)}% vs NAV`
            : 'UNAVAILABLE',
        reportDate: etf.officialNavDate,
        filingLag: 'Daily AMFI EOD NAV comparison',
        sourceName: 'AMFI NAV + NSE Exchange Quote',
        summary:
          'Compares last traded exchange price directly against AMFI official daily NAV while explicitly keeping real-time iNAV separate.',
      },
    ];

    return {
      etf,
      priceSeries,
      navSeries,
      benchmarkSeries,
      premiumDiscountSeries,
      periodicReturns,
      riskMetrics,
      trackingMetrics: {
        trackingDifference1YPct,
        trackingDifference3YPct,
        trackingError1YPct: riskMetrics.trackingErrorPct,
        avgAbsPremiumDiscountPct,
        latestPremiumDiscountPct: etf.premiumDiscountPct,
        avgDailyTurnoverInr,
        observations: premiumDiscountSeries.length,
      },
      holdings: {
        status: 'UNAVAILABLE',
        asOfDate: null,
        sourceName: 'AMC Daily Creation Basket / SEBI Monthly ETF Disclosure',
        items: [],
        sectorWeights: [],
        unavailableReason:
          'Indian ETF constituent weights are published as daily AMC creation baskets or SEBI T+10 monthly portfolio spreadsheets and are not fabricated.',
      },
      riskRay,
      sharkLens: {
        assetClass: 'etf',
        instrumentLabel: `${etf.symbol} (${etf.name})`,
        retrievedAt,
        availabilityNote:
          'Tracks secondary-market turnover, exchange price vs official AMFI NAV arbitrage spread, and AMC registry status.',
        items: sharkItems,
      },
    };
  }

  async compareEtfs(symbols: string[]) {
    const clean = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))).slice(0, 5);
    const details = (await Promise.all(clean.map((s) => this.getEtfDetail(s)))).filter(
      (d): d is EtfDetailResponse => d !== null
    );
    const categories = new Set(details.map((d) => d.etf.category));
    return {
      etfs: details,
      categoryMismatchWarning:
        categories.size > 1
          ? `Comparing across ${categories.size} distinct ETF asset categories (${Array.from(categories).join(', ')}).`
          : null,
    };
  }
}

export const etfResearchService = new EtfResearchService();
