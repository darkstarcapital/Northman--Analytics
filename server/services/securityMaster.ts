import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { ALL_CONSTITUENTS } from '../../src/data/indicesData.ts';
import type {
  DataQualityEnvelope,
  IndianEquitySummary,
  ListingStatus,
  MarketSegment,
  StockUniverseQuery,
  StockUniverseResponse,
} from '../../src/types/equity.ts';
import type { DataFeedStatus, IndexId } from '../../src/types/terminal.ts';
import { filterAndSortUniverseStocks } from '../../src/utils/financialCalculations.ts';
import { classifyMarketCap, mapToNorthManIndustryHierarchy } from '../../src/utils/industryTaxonomy.ts';
import { fetchYahooBatchQuotes, type YahooQuoteRaw } from './yahooSession.ts';
import {
  getLiveFeedSummary,
  getLiveQuoteForStock,
  overlayLiveQuoteOnEquity,
  overlayLiveQuotesOnList,
} from './marketData/liveQuoteOverlay.ts';

interface UpstoxInstrument {
  segment?: string;
  name?: string;
  exchange?: string;
  isin?: string;
  instrument_type?: string;
  exchange_token?: string;
  trading_symbol?: string;
  lot_size?: number;
}

const NSE_EQ_CSV_URL = 'https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv';
const NSE_SME_CSV_URL = 'https://nsearchives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv';
const UPSTOX_NSE_URL = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
const UPSTOX_BSE_URL = 'https://assets.upstox.com/market-quote/instruments/exchange/BSE.json.gz';

const BSE_MAINBOARD_GROUPS = new Set(['A', 'B', 'X', 'XT', 'T', 'TS', 'Z', 'ZP']);
const BSE_SME_GROUPS = new Set(['M', 'MT', 'MS']);
const BSE_SURVEILLANCE_GROUPS = new Set(['Z', 'ZP', 'TS', 'XT']);

const MASTER_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const QUOTE_FRESH_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DISK_CACHE_PATH = path.resolve('/tmp', 'northman-equity-enrichment-v1.json');

/**
 * Pure classification tags ONLY (never prices or financial values) for leading
 * NIFTY 100 / Midcap equities outside NorthMan indices so initial Market Overview
 * & Industry Explorer classify major leaders immediately alongside dynamic Yahoo sync.
 */
const SECTOR_HINT_BY_NSE_SYMBOL: Record<string, { yahooSector: string; yahooIndustry: string }> = {
  RELIANCE: { yahooSector: 'Energy', yahooIndustry: 'Oil & Gas Refining & Marketing' },
  ONGC: { yahooSector: 'Energy', yahooIndustry: 'Oil & Gas E&P' },
  IOC: { yahooSector: 'Energy', yahooIndustry: 'Oil & Gas Refining & Marketing' },
  BPCL: { yahooSector: 'Energy', yahooIndustry: 'Oil & Gas Refining & Marketing' },
  GAIL: { yahooSector: 'Utilities', yahooIndustry: 'Utilities - Regulated Gas' },
  NTPC: { yahooSector: 'Utilities', yahooIndustry: 'Utilities - Regulated Electric' },
  POWERGRID: { yahooSector: 'Utilities', yahooIndustry: 'Utilities - Regulated Electric' },
  TATAPOWER: { yahooSector: 'Utilities', yahooIndustry: 'Utilities - Renewable' },
  ADANIGREEN: { yahooSector: 'Utilities', yahooIndustry: 'Utilities - Renewable' },
  ADANIPOWER: { yahooSector: 'Utilities', yahooIndustry: 'Utilities - Independent Power Producers' },
  COALINDIA: { yahooSector: 'Energy', yahooIndustry: 'Thermal Coal' },
  BHARTIARTL: { yahooSector: 'Communication Services', yahooIndustry: 'Telecom Services' },
  INDUSTOWER: { yahooSector: 'Communication Services', yahooIndustry: 'Telecom Services' },
  IDEA: { yahooSector: 'Communication Services', yahooIndustry: 'Telecom Services' },
  ITC: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Tobacco' },
  HINDUNILVR: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Household & Personal Products' },
  NESTLEIND: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Packaged Foods' },
  BRITANNIA: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Packaged Foods' },
  TATACONSUM: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Packaged Foods' },
  VBL: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Beverages - Non-Alcoholic' },
  GODREJCP: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Household & Personal Products' },
  DABUR: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Household & Personal Products' },
  MARICO: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Packaged Foods' },
  COLPAL: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Household & Personal Products' },
  TRENT: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Apparel Retail' },
  DMART: { yahooSector: 'Consumer Defensive', yahooIndustry: 'Discount Stores' },
  TITAN: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Luxury Goods' },
  ASIANPAINT: { yahooSector: 'Basic Materials', yahooIndustry: 'Specialty Chemicals' },
  PIDILITIND: { yahooSector: 'Basic Materials', yahooIndustry: 'Specialty Chemicals' },
  SRF: { yahooSector: 'Basic Materials', yahooIndustry: 'Specialty Chemicals' },
  UPL: { yahooSector: 'Basic Materials', yahooIndustry: 'Agricultural Inputs' },
  MARUTI: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  MOTHERSON: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Parts' },
  BAJAJ_AUTO: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  EICHERMOT: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  HEROMOTOCO: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  TVSMOTOR: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  TMPV: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  TATAMOTORS: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  'M&M': { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  'BAJAJ-AUTO': { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Manufacturers' },
  BOSCHLTD: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Parts' },
  MRF: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Auto Parts' },
  SUNPHARMA: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  CIPLA: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  DRREDDY: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  DIVISLAB: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  LUPIN: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  AUROPHARMA: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  TORNTPHARM: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  APOLLOHOSP: { yahooSector: 'Healthcare', yahooIndustry: 'Medical Care Facilities' },
  MAXHEALTH: { yahooSector: 'Healthcare', yahooIndustry: 'Medical Care Facilities' },
  MEDANTA: { yahooSector: 'Healthcare', yahooIndustry: 'Medical Care Facilities' },
  ZYDUSLIFE: { yahooSector: 'Healthcare', yahooIndustry: 'Drug Manufacturers - Specialty & Generic' },
  TATASTEEL: { yahooSector: 'Basic Materials', yahooIndustry: 'Steel' },
  JSWSTEEL: { yahooSector: 'Basic Materials', yahooIndustry: 'Steel' },
  HINDALCO: { yahooSector: 'Basic Materials', yahooIndustry: 'Aluminum' },
  VEDL: { yahooSector: 'Basic Materials', yahooIndustry: 'Other Industrial Metals & Mining' },
  JINDALSTEL: { yahooSector: 'Basic Materials', yahooIndustry: 'Steel' },
  SAIL: { yahooSector: 'Basic Materials', yahooIndustry: 'Steel' },
  ULTRACEMCO: { yahooSector: 'Basic Materials', yahooIndustry: 'Building Materials' },
  GRASIM: { yahooSector: 'Basic Materials', yahooIndustry: 'Building Materials' },
  AMBUJACEM: { yahooSector: 'Basic Materials', yahooIndustry: 'Building Materials' },
  SHREECEM: { yahooSector: 'Basic Materials', yahooIndustry: 'Building Materials' },
  ADANIENT: { yahooSector: 'Industrials', yahooIndustry: 'Conglomerates' },
  ADANIPORTS: { yahooSector: 'Industrials', yahooIndustry: 'Marine Shipping' },
  INDIGO: { yahooSector: 'Industrials', yahooIndustry: 'Airlines' },
  SIEMENS: { yahooSector: 'Industrials', yahooIndustry: 'Specialty Industrial Machinery' },
  ABB: { yahooSector: 'Industrials', yahooIndustry: 'Specialty Industrial Machinery' },
  CGPOWER: { yahooSector: 'Industrials', yahooIndustry: 'Specialty Industrial Machinery' },
  BHEL: { yahooSector: 'Industrials', yahooIndustry: 'Specialty Industrial Machinery' },
  CUMMINSIND: { yahooSector: 'Industrials', yahooIndustry: 'Specialty Industrial Machinery' },
  HAVELLS: { yahooSector: 'Industrials', yahooIndustry: 'Electrical Equipment & Parts' },
  POLYCAB: { yahooSector: 'Industrials', yahooIndustry: 'Electrical Equipment & Parts' },
  DIXON: { yahooSector: 'Technology', yahooIndustry: 'Consumer Electronics' },
  DLF: { yahooSector: 'Real Estate', yahooIndustry: 'Real Estate - Development' },
  LODHA: { yahooSector: 'Real Estate', yahooIndustry: 'Real Estate - Development' },
  GODREJPROP: { yahooSector: 'Real Estate', yahooIndustry: 'Real Estate - Development' },
  OBEROIRLTY: { yahooSector: 'Real Estate', yahooIndustry: 'Real Estate - Development' },
  PHOENIXLTD: { yahooSector: 'Real Estate', yahooIndustry: 'Real Estate - Development' },
  INDHOTEL: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Resorts & Casinos' },
  LICI: { yahooSector: 'Financial Services', yahooIndustry: 'Insurance - Life' },
  SBILIFE: { yahooSector: 'Financial Services', yahooIndustry: 'Insurance - Life' },
  HDFCLIFE: { yahooSector: 'Financial Services', yahooIndustry: 'Insurance - Life' },
  ICICIGI: { yahooSector: 'Financial Services', yahooIndustry: 'Insurance - Property & Casualty' },
  BAJAJFINSV: { yahooSector: 'Financial Services', yahooIndustry: 'Financial Conglomerates' },
  PFC: { yahooSector: 'Financial Services', yahooIndustry: 'Credit Services' },
  RECLTD: { yahooSector: 'Financial Services', yahooIndustry: 'Credit Services' },
  IRFC: { yahooSector: 'Financial Services', yahooIndustry: 'Credit Services' },
  ETERNAL: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Internet Retail' },
  ZOMATO: { yahooSector: 'Consumer Cyclical', yahooIndustry: 'Internet Retail' },
  NAUKRI: { yahooSector: 'Communication Services', yahooIndustry: 'Internet Content & Information' },
  BSE: { yahooSector: 'Financial Services', yahooIndustry: 'Financial Data & Stock Exchanges' },
  MCX: { yahooSector: 'Financial Services', yahooIndustry: 'Financial Data & Stock Exchanges' },
  CDSL: { yahooSector: 'Financial Services', yahooIndustry: 'Financial Data & Stock Exchanges' },
};

const WARMUP_PRIORITY_SYMBOLS = [
  ...ALL_CONSTITUENTS.map((c) => c.symbol),
  ...Object.keys(SECTOR_HINT_BY_NSE_SYMBOL),
  'BAJAJHLDNG', 'SBICARD', 'HDFCAMC', 'PNBHOUSING', 'MUTHOOTFIN', 'MANAPPURAM', 'LTF',
  'YESBANK', 'RBLBANK', 'BANDHANBNK', 'KARURVYSYA', 'CUB', 'CSBBANK', 'UJJIVANSFB',
  'SUZLON', 'INOXWIND', 'NHPC', 'SJVN', 'JSWENERGY', 'TORNTPOWER', 'CESC', 'PETRONET',
  'IGL', 'MGL', 'GUJGASLTD', 'MRPL', 'CHENNPETRO', 'OIL',
  'BIOCON', 'ALKEM', 'GLAND', 'LAURUSLABS', 'IPCALAB', 'MANKIND', 'FORTIS', 'LALPATHLAB',
  'NH', 'KIMS', 'GLENMARK', 'AJANTPHARM',
  'TIINDIA', 'BHARATFORG', 'EXIDEIND', 'AMARAJABAT', 'APOLLOTYRE', 'CEATLTD', 'BALKRISIND',
  'SONACOMS', 'UNOMINDA', 'ASHOKLEY', 'ESCORTS', 'FORCEMOT',
  'JSWINFRA', 'GMRINFRA', 'RVNL', 'IRCON', 'NBCC', 'KEC', 'KALPATPOWER', 'NCC', 'IRCTC',
  'CONCOR', 'DELHIVERY', 'BLUEDART', 'GPPL', 'THERMAX', 'TRITURBINE', 'KIRLOSENG',
  'DABUR', 'EMAMILTD', 'GODREJIND', 'UBL', 'RADICO', 'JUBLFOOD', 'DEVYANI', 'PAGEIND',
  'RAYMOND', 'ABFRL', 'MANYAVAR', 'KALYANKJIL', 'VOLTAS', 'BLUESTARCO', 'CROMPTON',
  'TATACOMM', 'TEJASNET', 'HFCL', 'STLTECH', 'SUNTV', 'ZEEL', 'PVRINOX',
  'PRESTIGE', 'SOBHA', 'BRIGADE', 'SUNTECK',
  'TATACHEM', 'DEEPAKNTR', 'NAVINFLUOR', 'FLUOROCHEM', 'ATUL', 'AARTIIND', 'PIIND', 'COROMANDEL',
  'NATIONALUM', 'HINDZINC', 'NMDC', 'MOIL', 'APLAPOLLO', 'RATNAMANI', 'DALBHARAT', 'JKCEMENT',
  'TATAELXSI', 'TATATECH', 'CYIENT', 'ZENSARTECH', 'SONATSOFTW', 'BSOFT', 'INTELLECT', 'NEWGEN',
  'PAYTM', 'POLICYBZR', 'NYKAA', 'SWIGGY', 'HYUNDAI', 'BAJAJHFL', 'OLAELEC', 'WAAREEENER',
];

interface CachedEnrichment {
  yahooSector?: string;
  yahooIndustry?: string;
  price: number | null;
  changeAbs: number | null;
  changePercent: number | null;
  previousClose: number | null;
  marketCapCr: number | null;
  pe: number | null;
  pb: number | null;
  roe?: number | null;
  roce?: number | null;
  debtToEquity?: number | null;
  dividendYield: number | null;
  revenueGrowth?: number | null;
  profitGrowth?: number | null;
  week52High: number | null;
  week52Low: number | null;
  volume: number | null;
  quoteStatus: DataFeedStatus | 'unquoted';
  updatedAt: number;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function mapYahooMarketState(state?: string): DataFeedStatus {
  if (!state) return 'snapshot';
  if (state === 'REGULAR') return 'delayed';
  if (state === 'CLOSED' || state === 'POST' || state === 'PRE' || state === 'POSTPOST' || state === 'PREPRE') {
    return 'closed';
  }
  return 'snapshot';
}

function isOrdinaryEquityIsin(isin: string | undefined): boolean {
  if (!isin) return false;
  const clean = isin.trim().toUpperCase();
  // Indian corporate equities strictly begin with INE; mutual funds/ETFs use INF, sovereign G-Secs use IN00/IN29
  if (!clean.startsWith('INE') || clean.length !== 12) return false;
  // Security type indicator digits 9-10: '01' ordinary equity shares (allow '01' / '02' special equity share classes; exclude '07'/'08' bonds/NCDs, '13' warrants, '25' REITs/InvITs)
  const kind = clean.slice(8, 10);
  if (kind === '07' || kind === '08' || kind === '13' || kind === '25' || kind === '26' || kind === '14') {
    return false;
  }
  return true;
}

class SecurityMasterStore {
  private recordsByIsin = new Map<string, IndianEquitySummary>();
  private allRecords: IndianEquitySummary[] = [];
  private isinBySymbolOrCode = new Map<string, string>();
  private enrichmentByIsin = new Map<string, CachedEnrichment>();

  private masterSyncedAt: string | null = null;
  private masterFetchedAtMs = 0;
  private quotesSyncedAt: string | null = null;
  private initPromise: Promise<void> | null = null;
  private warmupStarted = false;
  private diskWriteTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.loadDiskCache();
  }

  private loadDiskCache() {
    try {
      if (!fs.existsSync(DISK_CACHE_PATH)) return;
      const raw = fs.readFileSync(DISK_CACHE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, CachedEnrichment>;
      for (const [isin, val] of Object.entries(parsed)) {
        if (val && typeof val === 'object') {
          this.enrichmentByIsin.set(isin, val);
        }
      }
    } catch {
      // Ignore corrupt cache file cleanly
    }
  }

  private scheduleDiskWrite() {
    if (this.diskWriteTimer) return;
    this.diskWriteTimer = setTimeout(() => {
      this.diskWriteTimer = null;
      try {
        const obj: Record<string, CachedEnrichment> = {};
        for (const [k, v] of this.enrichmentByIsin.entries()) {
          obj[k] = v;
        }
        fs.writeFileSync(DISK_CACHE_PATH, JSON.stringify(obj), 'utf8');
      } catch {
        // Ignore non-fatal tmp disk error
      }
    }, 3000);
  }

  private buildIndexMap() {
    this.isinBySymbolOrCode.clear();
    for (const rec of this.allRecords) {
      this.isinBySymbolOrCode.set(rec.isin.toUpperCase(), rec.isin);
      if (rec.nseSymbol) {
        this.isinBySymbolOrCode.set(rec.nseSymbol.toUpperCase(), rec.isin);
      }
      if (rec.bseCode) {
        this.isinBySymbolOrCode.set(rec.bseCode.toUpperCase(), rec.isin);
      }
      if (rec.bseSymbol && !this.isinBySymbolOrCode.has(rec.bseSymbol.toUpperCase())) {
        this.isinBySymbolOrCode.set(rec.bseSymbol.toUpperCase(), rec.isin);
      }
    }
  }

  private applyEnrichmentToRecord(rec: IndianEquitySummary, e: CachedEnrichment): void {
    rec.price = e.price;
    rec.changeAbs = e.changeAbs;
    rec.changePercent = e.changePercent;
    rec.previousClose = e.previousClose;
    rec.marketCapCr = e.marketCapCr;
    rec.marketCapCategory = classifyMarketCap(e.marketCapCr);
    rec.pe = e.pe;
    rec.pb = e.pb;
    if (e.roe !== undefined) rec.roe = e.roe;
    if (e.roce !== undefined) rec.roce = e.roce;
    if (e.debtToEquity !== undefined) rec.debtToEquity = e.debtToEquity;
    rec.dividendYield = e.dividendYield;
    if (e.revenueGrowth !== undefined) rec.revenueGrowth = e.revenueGrowth;
    if (e.profitGrowth !== undefined) rec.profitGrowth = e.profitGrowth;
    rec.week52High = e.week52High;
    rec.week52Low = e.week52Low;
    rec.volume = e.volume;
    rec.quoteStatus = e.quoteStatus;
    rec.quoteUpdatedAt = new Date(e.updatedAt).toISOString();

    if (e.yahooSector || e.yahooIndustry) {
      const northmanConstituent = ALL_CONSTITUENTS.find((c) => c.symbol === rec.nseSymbol);
      const cls = mapToNorthManIndustryHierarchy({
        companyName: rec.name,
        yahooSector: e.yahooSector,
        yahooIndustry: e.yahooIndustry,
        northmanSector: northmanConstituent?.sector,
        northmanIndexId: rec.northmanIndexId,
      });
      rec.macroSector = cls.macroSector;
      rec.sector = cls.sector;
      rec.industry = cls.industry;
      rec.basicIndustry = cls.basicIndustry;
      rec.industrySlug = cls.slug;
    }
  }

  public async ensureInitialized(): Promise<void> {
    if (this.allRecords.length > 0 && Date.now() - this.masterFetchedAtMs < MASTER_TTL_MS) {
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.syncMasterFromExchanges().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async syncMasterFromExchanges(): Promise<void> {
    const northmanBySymbol = new Map<string, { indexId: IndexId; sector: string; isin?: string }>();
    for (const c of ALL_CONSTITUENTS) {
      northmanBySymbol.set(c.symbol.toUpperCase(), {
        indexId: c.indexId,
        sector: c.sector,
        isin: c.isin,
      });
    }

    const fetchText = async (url: string): Promise<string | null> => {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 9000);
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: c.signal });
        return r.ok ? await r.text() : null;
      } catch {
        return null;
      } finally {
        clearTimeout(t);
      }
    };

    const fetchGzipJson = async (url: string): Promise<UpstoxInstrument[]> => {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 12000);
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: c.signal });
        if (!r.ok) return [];
        const buf = Buffer.from(await r.arrayBuffer());
        const jsonStr = zlib.gunzipSync(buf).toString('utf8');
        const arr = JSON.parse(jsonStr);
        return Array.isArray(arr) ? arr : [];
      } catch {
        return [];
      } finally {
        clearTimeout(t);
      }
    };

    const [eqCsv, smeCsv, nseGz, bseGz] = await Promise.all([
      fetchText(NSE_EQ_CSV_URL),
      fetchText(NSE_SME_CSV_URL),
      fetchGzipJson(UPSTOX_NSE_URL),
      fetchGzipJson(UPSTOX_BSE_URL),
    ]);

    const merged = new Map<
      string,
      {
        isin: string;
        name: string;
        nseSymbol?: string;
        nseSeries?: string;
        nseListingDate?: string;
        faceValue?: number | null;
        bseCode?: string;
        bseSymbol?: string;
        bseGroup?: string;
        bseName?: string;
        segment: MarketSegment;
        status: ListingStatus;
      }
    >();

    // 1. Official NSE Mainboard Equity Master (EQUITY_L.csv)
    if (eqCsv) {
      const lines = eqCsv.trim().split(/\r?\n/).slice(1);
      for (const line of lines) {
        const cols = parseCsvLine(line);
        const sym = cols[0]?.trim();
        const name = cols[1]?.trim();
        const series = cols[2]?.trim() || 'EQ';
        const listingDate = cols[3]?.trim();
        const isin = cols[6]?.trim().toUpperCase();
        const fvRaw = Number(cols[7]);
        if (!sym || !name || !isOrdinaryEquityIsin(isin)) continue;
        if (series !== 'EQ' && series !== 'BE' && series !== 'BZ') continue;
        merged.set(isin, {
          isin,
          name,
          nseSymbol: sym,
          nseSeries: series,
          nseListingDate: listingDate,
          faceValue: Number.isFinite(fvRaw) && fvRaw > 0 ? fvRaw : null,
          segment: 'Mainboard',
          status: series === 'BZ' ? 'Surveillance' : 'Active',
        });
      }
    }

    // 2. Official NSE SME Emerge Master (SME_EQUITY_L.csv)
    if (smeCsv) {
      const lines = smeCsv.trim().split(/\r?\n/).slice(1);
      for (const line of lines) {
        const cols = parseCsvLine(line);
        const sym = cols[0]?.trim();
        const name = cols[1]?.trim();
        const series = cols[2]?.trim() || 'SM';
        const listingDate = cols[3]?.trim();
        const isin = cols[5]?.trim().toUpperCase();
        const fvRaw = Number(cols[6]);
        if (!sym || !name || !isOrdinaryEquityIsin(isin)) continue;
        merged.set(isin, {
          isin,
          name,
          nseSymbol: sym,
          nseSeries: series,
          nseListingDate: listingDate,
          faceValue: Number.isFinite(fvRaw) && fvRaw > 0 ? fvRaw : null,
          segment: 'SME',
          status: series === 'ST' ? 'Surveillance' : 'Active',
        });
      }
    }

    // 3. Cross-check Upstox NSE Instrument Master for any missing ordinary equities (excluding ETFs/bonds/REITs)
    const nseUpstoxTypes = new Set(['EQ', 'BE', 'BZ', 'SM', 'ST']);
    for (const item of nseGz) {
      if (item.segment !== 'NSE_EQ' || !item.instrument_type || !nseUpstoxTypes.has(item.instrument_type)) {
        continue;
      }
      const isin = item.isin?.trim().toUpperCase();
      const sym = item.trading_symbol?.trim();
      const name = item.name?.trim();
      if (!isin || !sym || !name || !isOrdinaryEquityIsin(isin)) continue;
      // Exclude ETFs/funds that occasionally slip under EQ series via name signature
      if (/\b(etf|nifty bees|gold bees|liquid bees|mutual fund|index fund)\b/i.test(name)) continue;

      if (!merged.has(isin)) {
        const isSme = item.instrument_type === 'SM' || item.instrument_type === 'ST';
        merged.set(isin, {
          isin,
          name,
          nseSymbol: sym,
          nseSeries: item.instrument_type,
          segment: isSme ? 'SME' : 'Mainboard',
          status: item.instrument_type === 'BZ' || item.instrument_type === 'ST' ? 'Surveillance' : 'Active',
        });
      }
    }

    // 4. Official Upstox BSE Equity Master — deduplicates dual-listed companies by ISIN and adds BSE-only listings!
    for (const item of bseGz) {
      if (item.segment !== 'BSE_EQ' || !item.instrument_type) continue;
      const grp = item.instrument_type;
      const isMain = BSE_MAINBOARD_GROUPS.has(grp);
      const isSme = BSE_SME_GROUPS.has(grp);
      if (!isMain && !isSme) continue;

      const isin = item.isin?.trim().toUpperCase();
      const bseCode = item.exchange_token?.trim();
      const bseSym = item.trading_symbol?.trim();
      const name = item.name?.trim();
      if (!isin || !bseCode || !bseSym || !name || !isOrdinaryEquityIsin(isin)) continue;
      if (/\b(etf|mutual fund|index fund)\b/i.test(name)) continue;

      const existing = merged.get(isin);
      if (existing) {
        existing.bseCode = bseCode;
        existing.bseSymbol = bseSym;
        existing.bseGroup = grp;
        existing.bseName = name;
        if (existing.segment !== 'SME' && isSme) existing.segment = 'SME';
      } else {
        merged.set(isin, {
          isin,
          name,
          bseCode,
          bseSymbol: bseSym,
          bseGroup: grp,
          segment: isSme ? 'SME' : 'Mainboard',
          status: BSE_SURVEILLANCE_GROUPS.has(grp) ? 'Surveillance' : 'Active',
        });
      }
    }

    // Fallback safety if network was unavailable: ensure NorthMan constituents are always present
    if (merged.size === 0) {
      for (const c of ALL_CONSTITUENTS) {
        const isin = c.isin ?? `INE000NM${c.symbol.slice(0, 4).padEnd(4, '0')}`;
        merged.set(isin, {
          isin,
          name: c.name,
          nseSymbol: c.symbol,
          nseSeries: 'EQ',
          segment: 'Mainboard',
          status: 'Active',
        });
      }
    }

    const built: IndianEquitySummary[] = [];
    for (const item of merged.values()) {
      const exchanges =
        item.nseSymbol && item.bseCode
          ? 'Both'
          : item.nseSymbol
            ? 'NSE'
            : 'BSE';
      const primarySymbol = item.nseSymbol ?? item.bseSymbol ?? item.bseCode ?? item.isin;
      const yahooTicker = item.nseSymbol
        ? `${item.nseSymbol}.NS`
        : `${item.bseSymbol ?? item.bseCode}.BO`;

      const nm = item.nseSymbol ? northmanBySymbol.get(item.nseSymbol.toUpperCase()) : undefined;
      const hint = item.nseSymbol ? SECTOR_HINT_BY_NSE_SYMBOL[item.nseSymbol.toUpperCase()] : undefined;

      const cls = mapToNorthManIndustryHierarchy({
        companyName: item.name,
        yahooSector: hint?.yahooSector,
        yahooIndustry: hint?.yahooIndustry,
        northmanSector: nm?.sector,
        northmanIndexId: nm?.indexId,
      });

      const rec: IndianEquitySummary = {
        isin: item.isin,
        name: item.name,
        primarySymbol,
        nseSymbol: item.nseSymbol,
        nseSeries: item.nseSeries,
        bseCode: item.bseCode,
        bseSymbol: item.bseSymbol,
        bseGroup: item.bseGroup,
        exchanges,
        marketSegment: item.segment,
        securityType: 'Ordinary Equity',
        listingStatus: item.status,
        listingDate: item.nseListingDate,
        faceValue: item.faceValue ?? null,
        yahooTicker,
        northmanIndexId: nm?.indexId,
        macroSector: cls.macroSector,
        sector: cls.sector,
        industry: cls.industry,
        basicIndustry: cls.basicIndustry,
        industrySlug: cls.slug,
        marketCapCategory: 'Unclassified',
        price: null,
        changeAbs: null,
        changePercent: null,
        previousClose: null,
        marketCapCr: null,
        pe: null,
        pb: null,
        roe: null,
        roce: null,
        debtToEquity: null,
        dividendYield: null,
        revenueGrowth: null,
        profitGrowth: null,
        week52High: null,
        week52Low: null,
        volume: null,
        quoteStatus: 'unquoted',
        quoteUpdatedAt: null,
      };

      const cached = this.enrichmentByIsin.get(rec.isin);
      if (cached) {
        this.applyEnrichmentToRecord(rec, cached);
      }

      built.push(rec);
    }

    this.recordsByIsin = new Map(built.map((r) => [r.isin, r]));
    this.allRecords = built;
    this.buildIndexMap();
    this.masterSyncedAt = new Date().toISOString();
    this.masterFetchedAtMs = Date.now();

    if (!this.warmupStarted) {
      this.warmupStarted = true;
      void this.warmUpPriorityUniverse();
    }
  }

  private async warmUpPriorityUniverse(): Promise<void> {
    const targetRecords: IndianEquitySummary[] = [];
    const seenIsin = new Set<string>();

    for (const sym of WARMUP_PRIORITY_SYMBOLS) {
      const rec = this.findByIdentifierSync(sym);
      if (rec && !seenIsin.has(rec.isin)) {
        seenIsin.add(rec.isin);
        targetRecords.push(rec);
      }
    }

    // Also include first 60 SME / BSE-only records so SME/BSE discovery has initial live quotes
    let bseSmeCount = 0;
    for (const rec of this.allRecords) {
      if (bseSmeCount >= 60) break;
      if ((rec.marketSegment === 'SME' || rec.exchanges === 'BSE') && !seenIsin.has(rec.isin)) {
        seenIsin.add(rec.isin);
        targetRecords.push(rec);
        bseSmeCount += 1;
      }
    }

    // Enrich in clean 50-ticker batches
    await this.enrichRecordsWithQuotes(targetRecords, false);
  }

  public async enrichRecordsWithQuotes(
    records: IndianEquitySummary[],
    onlyStale = true
  ): Promise<void> {
    const now = Date.now();
    const toFetch = records.filter((r) => {
      // Skip Yahoo quote requests when Upstox V3 already supplies live price AND fundamental market cap is known
      const upstoxQuote = getLiveQuoteForStock({
        isin: r.isin,
        symbol: r.nseSymbol ?? r.primarySymbol,
      });
      if (upstoxQuote && upstoxQuote.ltp !== null && r.marketCapCr !== null) {
        return false;
      }
      if (!onlyStale) return true;
      const existing = this.enrichmentByIsin.get(r.isin);
      return !existing || now - existing.updatedAt > QUOTE_FRESH_TTL_MS || existing.price === null;
    });

    if (toFetch.length === 0) return;

    const quotesMap = await fetchYahooBatchQuotes(toFetch.map((r) => r.yahooTicker));
    if (quotesMap.size === 0) return;

    const syncIso = new Date().toISOString();
    for (const rec of toFetch) {
      const q = quotesMap.get(rec.yahooTicker);
      if (!q) continue;
      this.mergeYahooQuoteIntoRecord(rec, q);
    }
    this.quotesSyncedAt = syncIso;
    this.scheduleDiskWrite();
  }

  public mergeYahooQuoteIntoRecord(
    rec: IndianEquitySummary,
    q: YahooQuoteRaw,
    extra?: {
      yahooSector?: string;
      yahooIndustry?: string;
      roe?: number | null;
      roce?: number | null;
      debtToEquity?: number | null;
      revenueGrowth?: number | null;
      profitGrowth?: number | null;
    }
  ): void {
    const price =
      typeof q.regularMarketPrice === 'number' && Number.isFinite(q.regularMarketPrice)
        ? Number(q.regularMarketPrice.toFixed(2))
        : rec.price;
    const prevClose =
      typeof q.regularMarketPreviousClose === 'number' && Number.isFinite(q.regularMarketPreviousClose)
        ? Number(q.regularMarketPreviousClose.toFixed(2))
        : rec.previousClose;
    const changeAbs =
      typeof q.regularMarketChange === 'number' && Number.isFinite(q.regularMarketChange)
        ? Number(q.regularMarketChange.toFixed(2))
        : price !== null && prevClose !== null
          ? Number((price - prevClose).toFixed(2))
          : rec.changeAbs;
    const changePercent =
      typeof q.regularMarketChangePercent === 'number' && Number.isFinite(q.regularMarketChangePercent)
        ? Number(q.regularMarketChangePercent.toFixed(2))
        : changeAbs !== null && prevClose !== null && prevClose > 0
          ? Number(((changeAbs / prevClose) * 100).toFixed(2))
          : rec.changePercent;
    const marketCapCr =
      typeof q.marketCap === 'number' && Number.isFinite(q.marketCap) && q.marketCap > 0
        ? Number((q.marketCap / 1e7).toFixed(2))
        : rec.marketCapCr;
    const pe =
      typeof q.trailingPE === 'number' && Number.isFinite(q.trailingPE) && q.trailingPE > 0
        ? Number(q.trailingPE.toFixed(2))
        : rec.pe;
    const pb =
      typeof q.priceToBook === 'number' && Number.isFinite(q.priceToBook) && q.priceToBook > 0
        ? Number(q.priceToBook.toFixed(2))
        : rec.pb;
    const divRaw = q.trailingAnnualDividendYield ?? q.dividendYield;
    const dividendYield =
      typeof divRaw === 'number' && Number.isFinite(divRaw) && divRaw >= 0
        ? Number((divRaw > 1 ? divRaw : divRaw * 100).toFixed(2))
        : rec.dividendYield;

    const prevCached = this.enrichmentByIsin.get(rec.isin);
    const enrichment: CachedEnrichment = {
      yahooSector: extra?.yahooSector ?? prevCached?.yahooSector,
      yahooIndustry: extra?.yahooIndustry ?? prevCached?.yahooIndustry,
      price,
      changeAbs,
      changePercent,
      previousClose: prevClose,
      marketCapCr,
      pe,
      pb,
      roe: extra?.roe !== undefined ? extra.roe : prevCached?.roe,
      roce: extra?.roce !== undefined ? extra.roce : prevCached?.roce,
      debtToEquity: extra?.debtToEquity !== undefined ? extra.debtToEquity : prevCached?.debtToEquity,
      dividendYield,
      revenueGrowth: extra?.revenueGrowth !== undefined ? extra.revenueGrowth : prevCached?.revenueGrowth,
      profitGrowth: extra?.profitGrowth !== undefined ? extra.profitGrowth : prevCached?.profitGrowth,
      week52High:
        typeof q.fiftyTwoWeekHigh === 'number' && Number.isFinite(q.fiftyTwoWeekHigh)
          ? Number(q.fiftyTwoWeekHigh.toFixed(2))
          : rec.week52High,
      week52Low:
        typeof q.fiftyTwoWeekLow === 'number' && Number.isFinite(q.fiftyTwoWeekLow)
          ? Number(q.fiftyTwoWeekLow.toFixed(2))
          : rec.week52Low,
      volume:
        typeof q.regularMarketVolume === 'number' && Number.isFinite(q.regularMarketVolume)
          ? q.regularMarketVolume
          : rec.volume,
      quoteStatus: mapYahooMarketState(q.marketState),
      updatedAt:
        typeof q.regularMarketTime === 'number' &&
        Number.isFinite(q.regularMarketTime) &&
        q.regularMarketTime > 1_000_000_000
          ? q.regularMarketTime * 1000
          : Date.now(),
    };

    this.enrichmentByIsin.set(rec.isin, enrichment);
    this.applyEnrichmentToRecord(rec, enrichment);
    this.scheduleDiskWrite();
  }

  public updateClassificationAndFundamentals(
    rec: IndianEquitySummary,
    extra: {
      yahooSector?: string;
      yahooIndustry?: string;
      roe?: number | null;
      roce?: number | null;
      debtToEquity?: number | null;
      revenueGrowth?: number | null;
      profitGrowth?: number | null;
    }
  ): void {
    const existing = this.enrichmentByIsin.get(rec.isin) ?? {
      price: rec.price,
      changeAbs: rec.changeAbs,
      changePercent: rec.changePercent,
      previousClose: rec.previousClose,
      marketCapCr: rec.marketCapCr,
      pe: rec.pe,
      pb: rec.pb,
      dividendYield: rec.dividendYield,
      week52High: rec.week52High,
      week52Low: rec.week52Low,
      volume: rec.volume,
      quoteStatus: rec.quoteStatus,
      updatedAt: rec.quoteUpdatedAt ? Date.parse(rec.quoteUpdatedAt) || 0 : 0,
    };
    const merged: CachedEnrichment = {
      ...existing,
      yahooSector: extra.yahooSector ?? existing.yahooSector,
      yahooIndustry: extra.yahooIndustry ?? existing.yahooIndustry,
      roe: extra.roe !== undefined ? extra.roe : existing.roe,
      roce: extra.roce !== undefined ? extra.roce : existing.roce,
      debtToEquity: extra.debtToEquity !== undefined ? extra.debtToEquity : existing.debtToEquity,
      revenueGrowth: extra.revenueGrowth !== undefined ? extra.revenueGrowth : existing.revenueGrowth,
      profitGrowth: extra.profitGrowth !== undefined ? extra.profitGrowth : existing.profitGrowth,
    };
    this.enrichmentByIsin.set(rec.isin, merged);
    this.applyEnrichmentToRecord(rec, merged);
    this.scheduleDiskWrite();
  }

  public getAllRecords(): IndianEquitySummary[] {
    return this.allRecords;
  }

  /** Returns all Indian equity records overlaid with live Upstox V3 LTPC quotes (non-mutating). */
  public getAllRecordsWithLiveQuotes(): IndianEquitySummary[] {
    return overlayLiveQuotesOnList(this.allRecords);
  }

  public getTimestamps() {
    const liveSummary = getLiveFeedSummary();
    return {
      masterSyncedAt: this.masterSyncedAt ?? null,
      quotesSyncedAt: liveSummary.latestTimestamp ?? this.quotesSyncedAt,
      yahooQuotesSyncedAt: this.quotesSyncedAt,
      upstoxQuotesSyncedAt: liveSummary.latestTimestamp,
    };
  }

  public findByIdentifierSync(identifier: string): IndianEquitySummary | undefined {
    const clean = decodeURIComponent(identifier).trim().toUpperCase();
    const isin = this.isinBySymbolOrCode.get(clean);
    if (isin) {
      const found = this.recordsByIsin.get(isin);
      return found ? overlayLiveQuoteOnEquity(found) : undefined;
    }
    // Fallback strip .NS / .BO suffix
    const stripped = clean.replace(/\.(NS|BO)$/i, '');
    const isin2 = this.isinBySymbolOrCode.get(stripped);
    if (isin2) {
      const found = this.recordsByIsin.get(isin2);
      return found ? overlayLiveQuoteOnEquity(found) : undefined;
    }
    return undefined;
  }

  public async findByIdentifier(identifier: string): Promise<IndianEquitySummary | undefined> {
    await this.ensureInitialized();
    return this.findByIdentifierSync(identifier);
  }

  public async queryUniverse(query: StockUniverseQuery): Promise<StockUniverseResponse> {
    await this.ensureInitialized();

    const pageSize = Math.min(100, Math.max(10, Number(query.pageSize) || 50));
    const liveRecords = overlayLiveQuotesOnList(this.allRecords);
    const filtered = filterAndSortUniverseStocks(liveRecords, query);
    const totalMatching = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(query.page) || 1));
    const start = (page - 1) * pageSize;
    const rawSlice = filtered.slice(start, start + pageSize);

    // Hydrate current visible slice via Yahoo only for stocks lacking Upstox V3 price or market cap
    const baseSlice = rawSlice
      .map((item) => this.recordsByIsin.get(item.isin))
      .filter((item): item is IndianEquitySummary => Boolean(item));
    await this.enrichRecordsWithQuotes(baseSlice, true);
    const slice = baseSlice.map(overlayLiveQuoteOnEquity);

    const macroSectorSet = new Set<string>();
    const sectorSet = new Set<string>();
    const industrySet = new Set<string>();
    let nseCount = 0;
    let bseCount = 0;
    let bothCount = 0;
    let smeCount = 0;
    let enrichedCount = 0;

    for (const rec of liveRecords) {
      if (rec.exchanges === 'NSE' || rec.exchanges === 'Both') nseCount += 1;
      if (rec.exchanges === 'BSE' || rec.exchanges === 'Both') bseCount += 1;
      if (rec.exchanges === 'Both') bothCount += 1;
      if (rec.marketSegment === 'SME') smeCount += 1;
      if (rec.price !== null) enrichedCount += 1;
      macroSectorSet.add(rec.macroSector);
      if (!query.macroSector || query.macroSector === 'All' || rec.macroSector === query.macroSector) {
        sectorSet.add(rec.sector);
      }
      if (
        (!query.macroSector || query.macroSector === 'All' || rec.macroSector === query.macroSector) &&
        (!query.sector || query.sector === 'All' || rec.sector === query.sector)
      ) {
        industrySet.add(rec.industry);
      }
    }

    const { masterSyncedAt, quotesSyncedAt } = this.getTimestamps();
    const liveSummary = getLiveFeedSummary();
    const quality: DataQualityEnvelope = {
      source:
        liveSummary.cacheSize > 0
          ? 'Upstox Market Data Feed V3 (LTPC, NSE & BSE) + Official Masters (Yahoo fallback for uncovered stocks & fundamentals)'
          : 'NSE EQUITY_L & SME Masters + BSE Equity Master + Yahoo Finance Exchange Quotes (Upstox V3 standby)',
      reportingPeriod: liveSummary.hasFreshLiveTicks ? 'Live Market Feed' : 'Current Listed Directory',
      lastUpdated: quotesSyncedAt ?? masterSyncedAt ?? '',
      frequency: liveSummary.hasFreshLiveTicks ? 'Real-Time / Intraday' : 'Daily',
      unit: 'INR / INR Crores',
      status: enrichedCount > 0 ? 'Available' : 'Stale data',
      note:
        liveSummary.cacheSize > 0
          ? `${liveSummary.cacheSize.toLocaleString('en-IN')} Indian stocks powered by Upstox Market Data Feed V3 (LTPC). Uncovered symbols & fundamental ratios fall back to Yahoo Finance.`
          : 'All ordinary equity listings are indexed via official NSE/BSE masters and deduplicated by ISIN. Market quotes & valuation multiples load on demand per page or search query.',
    };

    return {
      totalInUniverse: this.allRecords.length,
      totalMatching,
      nseCount,
      bseCount,
      bothCount,
      smeCount,
      enrichedCount,
      page,
      pageSize,
      totalPages,
      items: slice,
      facets: {
        macroSectors: Array.from(macroSectorSet).sort(),
        sectors: Array.from(sectorSet).sort(),
        industries: Array.from(industrySet).sort(),
      },
      masterSyncedAt: masterSyncedAt ?? '',
      quotesSyncedAt,
      quality,
    };
  }
}

export const securityMaster = new SecurityMasterStore();
