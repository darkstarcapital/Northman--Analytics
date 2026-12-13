import fs from 'fs/promises';
import type {
  USExchangeCode,
  USListingStatus,
  USSecurityRecord,
  USSecurityType,
} from '../../src/types/paper.ts';
import { fetchYahooBatchQuotes, type YahooQuoteRaw } from './yahooSession.ts';

interface SeedUSInstrument {
  ticker: string;
  displayTicker: string;
  companyName: string;
  exchange: USExchangeCode;
  securityType: USSecurityType;
  sector: string;
  industry: string;
  country?: string;
  isAdr?: boolean;
  shareClassLabel?: string | null;
  fractionalEligible?: boolean;
  shortEligible?: boolean;
  listingStatus?: USListingStatus;
  cik?: string | null;
}

const US_FLAGSHIP_SEEDS: SeedUSInstrument[] = [
  // ---- Common Stocks & Separate Share Classes ----
  { ticker: 'AAPL', displayTicker: 'AAPL', companyName: 'Apple Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Consumer Electronics', cik: '0000320193' },
  { ticker: 'MSFT', displayTicker: 'MSFT', companyName: 'Microsoft Corporation', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Infrastructure Software', cik: '0000789019' },
  { ticker: 'NVDA', displayTicker: 'NVDA', companyName: 'NVIDIA Corporation', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Semiconductors', cik: '0001045810' },
  { ticker: 'GOOGL', displayTicker: 'GOOGL', companyName: 'Alphabet Inc. (Class A)', exchange: 'NASDAQ', securityType: 'Share Class', shareClassLabel: 'Class A Voting', sector: 'Communication Services', industry: 'Interactive Media & Services', cik: '0001652044' },
  { ticker: 'GOOG', displayTicker: 'GOOG', companyName: 'Alphabet Inc. (Class C)', exchange: 'NASDAQ', securityType: 'Share Class', shareClassLabel: 'Class C Capital', sector: 'Communication Services', industry: 'Interactive Media & Services', cik: '0001652044' },
  { ticker: 'AMZN', displayTicker: 'AMZN', companyName: 'Amazon.com, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Consumer Discretionary', industry: 'Broadline Retail & Cloud', cik: '0001018724' },
  { ticker: 'META', displayTicker: 'META', companyName: 'Meta Platforms, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Communication Services', industry: 'Interactive Media & Services', cik: '0001326801' },
  { ticker: 'BRK-B', displayTicker: 'BRK.B', companyName: 'Berkshire Hathaway Inc. (Class B)', exchange: 'NYSE', securityType: 'Share Class', shareClassLabel: 'Class B', sector: 'Financials', industry: 'Multi-Sector Holdings', cik: '0001067983' },
  { ticker: 'BRK-A', displayTicker: 'BRK.A', companyName: 'Berkshire Hathaway Inc. (Class A)', exchange: 'NYSE', securityType: 'Share Class', shareClassLabel: 'Class A', sector: 'Financials', industry: 'Multi-Sector Holdings', cik: '0001067983', fractionalEligible: true },
  { ticker: 'AVGO', displayTicker: 'AVGO', companyName: 'Broadcom Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Semiconductors', cik: '0001730168' },
  { ticker: 'TSLA', displayTicker: 'TSLA', companyName: 'Tesla, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Consumer Discretionary', industry: 'Automobiles & Energy', cik: '0001318605' },
  { ticker: 'LLY', displayTicker: 'LLY', companyName: 'Eli Lilly and Company', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Healthcare', industry: 'Pharmaceuticals', cik: '0000059478' },
  { ticker: 'JPM', displayTicker: 'JPM', companyName: 'JPMorgan Chase & Co.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Financials', industry: 'Diversified Banks', cik: '0000019617' },
  { ticker: 'V', displayTicker: 'V', companyName: 'Visa Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Financials', industry: 'Payment Networks', cik: '0001403161' },
  { ticker: 'MA', displayTicker: 'MA', companyName: 'Mastercard Incorporated', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Financials', industry: 'Payment Networks', cik: '0001141391' },
  { ticker: 'WMT', displayTicker: 'WMT', companyName: 'Walmart Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Consumer Staples', industry: 'Hypermarkets & Super Centers', cik: '0000104169' },
  { ticker: 'UNH', displayTicker: 'UNH', companyName: 'UnitedHealth Group Incorporated', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Healthcare', industry: 'Managed Health Care', cik: '0000731766' },
  { ticker: 'XOM', displayTicker: 'XOM', companyName: 'Exxon Mobil Corporation', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Energy', industry: 'Integrated Oil & Gas', cik: '0000034088' },
  { ticker: 'ORCL', displayTicker: 'ORCL', companyName: 'Oracle Corporation', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Technology', industry: 'Enterprise Software & Cloud', cik: '0001341439' },
  { ticker: 'COST', displayTicker: 'COST', companyName: 'Costco Wholesale Corporation', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Consumer Staples', industry: 'Warehouse Clubs', cik: '0000909832' },
  { ticker: 'PG', displayTicker: 'PG', companyName: 'The Procter & Gamble Company', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Consumer Staples', industry: 'Household Products', cik: '0000080424' },
  { ticker: 'HD', displayTicker: 'HD', companyName: 'The Home Depot, Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Consumer Discretionary', industry: 'Home Improvement Retail', cik: '0000354950' },
  { ticker: 'JNJ', displayTicker: 'JNJ', companyName: 'Johnson & Johnson', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Healthcare', industry: 'Pharmaceuticals', cik: '0000200406' },
  { ticker: 'NFLX', displayTicker: 'NFLX', companyName: 'Netflix, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Communication Services', industry: 'Streaming Entertainment', cik: '0001065280' },
  { ticker: 'CRM', displayTicker: 'CRM', companyName: 'Salesforce, Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Technology', industry: 'Application Software', cik: '0001108524' },
  { ticker: 'AMD', displayTicker: 'AMD', companyName: 'Advanced Micro Devices, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Semiconductors', cik: '0000002488' },
  { ticker: 'BAC', displayTicker: 'BAC', companyName: 'Bank of America Corporation', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Financials', industry: 'Diversified Banks', cik: '0000070858' },
  { ticker: 'ABBV', displayTicker: 'ABBV', companyName: 'AbbVie Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Healthcare', industry: 'Biotechnology', cik: '0001551152' },
  { ticker: 'CVX', displayTicker: 'CVX', companyName: 'Chevron Corporation', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Energy', industry: 'Integrated Oil & Gas', cik: '0000093410' },
  { ticker: 'KO', displayTicker: 'KO', companyName: 'The Coca-Cola Company', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Consumer Staples', industry: 'Beverages', cik: '0000021344' },
  { ticker: 'PEP', displayTicker: 'PEP', companyName: 'PepsiCo, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Consumer Staples', industry: 'Beverages & Snacks', cik: '0000077476' },
  { ticker: 'MRK', displayTicker: 'MRK', companyName: 'Merck & Co., Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Healthcare', industry: 'Pharmaceuticals', cik: '0000310158' },
  { ticker: 'ADBE', displayTicker: 'ADBE', companyName: 'Adobe Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Application Software', cik: '0000796343' },
  { ticker: 'CSCO', displayTicker: 'CSCO', companyName: 'Cisco Systems, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Communications Equipment', cik: '0000858877' },
  { ticker: 'QCOM', displayTicker: 'QCOM', companyName: 'QUALCOMM Incorporated', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Semiconductors', cik: '0000804328' },
  { ticker: 'INTC', displayTicker: 'INTC', companyName: 'Intel Corporation', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Semiconductors', cik: '0000050863' },
  { ticker: 'IBM', displayTicker: 'IBM', companyName: 'International Business Machines Corporation', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Technology', industry: 'IT Consulting & Hybrid Cloud', cik: '0000051143' },
  { ticker: 'PLTR', displayTicker: 'PLTR', companyName: 'Palantir Technologies Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Data Analytics & AI', cik: '0001321655' },
  { ticker: 'UBER', displayTicker: 'UBER', companyName: 'Uber Technologies, Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Industrials', industry: 'Mobility & Logistics', cik: '0001543151' },
  { ticker: 'LMT', displayTicker: 'LMT', companyName: 'Lockheed Martin Corporation', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Industrials', industry: 'Aerospace & Defense', cik: '0000936468' },
  { ticker: 'RTX', displayTicker: 'RTX', companyName: 'RTX Corporation', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Industrials', industry: 'Aerospace & Defense', cik: '0000101829' },
  { ticker: 'GS', displayTicker: 'GS', companyName: 'The Goldman Sachs Group, Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Financials', industry: 'Investment Banking', cik: '0000886982' },
  { ticker: 'MS', displayTicker: 'MS', companyName: 'Morgan Stanley', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Financials', industry: 'Investment Banking', cik: '0000895421' },
  { ticker: 'BLK', displayTicker: 'BLK', companyName: 'BlackRock, Inc.', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Financials', industry: 'Asset Management', cik: '0001364742' },
  { ticker: 'MCD', displayTicker: 'MCD', companyName: "McDonald's Corporation", exchange: 'NYSE', securityType: 'Common Stock', sector: 'Consumer Discretionary', industry: 'Restaurants', cik: '0000063908' },
  { ticker: 'FOXA', displayTicker: 'FOXA', companyName: 'Fox Corporation (Class A)', exchange: 'NASDAQ', securityType: 'Share Class', shareClassLabel: 'Class A', sector: 'Communication Services', industry: 'Broadcasting', cik: '0001754301' },
  { ticker: 'FOX', displayTicker: 'FOX', companyName: 'Fox Corporation (Class B)', exchange: 'NASDAQ', securityType: 'Share Class', shareClassLabel: 'Class B', sector: 'Communication Services', industry: 'Broadcasting', cik: '0001754301' },
  // ---- NYSE American Listed Equities ----
  { ticker: 'URG', displayTicker: 'URG', companyName: 'Ur-Energy Inc.', exchange: 'NYSE AMERICAN', securityType: 'Common Stock', sector: 'Energy', industry: 'Uranium & Nuclear Fuel' },
  { ticker: 'UEC', displayTicker: 'UEC', companyName: 'Uranium Energy Corp.', exchange: 'NYSE AMERICAN', securityType: 'Common Stock', sector: 'Energy', industry: 'Uranium & Nuclear Fuel' },
  { ticker: 'NG', displayTicker: 'NG', companyName: 'NovaGold Resources Inc.', exchange: 'NYSE AMERICAN', securityType: 'Common Stock', sector: 'Materials', industry: 'Gold Mining' },
  { ticker: 'SENS', displayTicker: 'SENS', companyName: 'Senseonics Holdings, Inc.', exchange: 'NYSE AMERICAN', securityType: 'Common Stock', sector: 'Healthcare', industry: 'Medical Devices' },
  { ticker: 'TMP', displayTicker: 'TMP', companyName: 'Tompkins Financial Corporation', exchange: 'NYSE AMERICAN', securityType: 'Common Stock', sector: 'Financials', industry: 'Regional Banks' },

  // ---- US-Listed ADRs (Clearly Identified) ----
  { ticker: 'TSM', displayTicker: 'TSM', companyName: 'Taiwan Semiconductor Manufacturing Co. (ADR)', exchange: 'NYSE', securityType: 'ADR', isAdr: true, country: 'Taiwan', sector: 'Technology', industry: 'Semiconductor Foundry' },
  { ticker: 'ARM', displayTicker: 'ARM', companyName: 'Arm Holdings plc (ADR)', exchange: 'NASDAQ', securityType: 'ADR', isAdr: true, country: 'United Kingdom', sector: 'Technology', industry: 'Semiconductor IP' },
  { ticker: 'ASML', displayTicker: 'ASML', companyName: 'ASML Holding N.V. (ADR)', exchange: 'NASDAQ', securityType: 'ADR', isAdr: true, country: 'Netherlands', sector: 'Technology', industry: 'Semiconductor Equipment' },
  { ticker: 'NVO', displayTicker: 'NVO', companyName: 'Novo Nordisk A/S (ADR)', exchange: 'NYSE', securityType: 'ADR', isAdr: true, country: 'Denmark', sector: 'Healthcare', industry: 'Pharmaceuticals' },
  { ticker: 'SAP', displayTicker: 'SAP', companyName: 'SAP SE (ADR)', exchange: 'NYSE', securityType: 'ADR', isAdr: true, country: 'Germany', sector: 'Technology', industry: 'Enterprise Software' },
  { ticker: 'SONY', displayTicker: 'SONY', companyName: 'Sony Group Corporation (ADR)', exchange: 'NYSE', securityType: 'ADR', isAdr: true, country: 'Japan', sector: 'Technology', industry: 'Consumer Electronics' },
  { ticker: 'TM', displayTicker: 'TM', companyName: 'Toyota Motor Corporation (ADR)', exchange: 'NYSE', securityType: 'ADR', isAdr: true, country: 'Japan', sector: 'Consumer Discretionary', industry: 'Automobiles' },
  { ticker: 'BABA', displayTicker: 'BABA', companyName: 'Alibaba Group Holding Ltd. (ADR)', exchange: 'NYSE', securityType: 'ADR', isAdr: true, country: 'China', sector: 'Consumer Discretionary', industry: 'E-Commerce & Cloud' },
  { ticker: 'AZN', displayTicker: 'AZN', companyName: 'AstraZeneca PLC (ADR)', exchange: 'NASDAQ', securityType: 'ADR', isAdr: true, country: 'United Kingdom', sector: 'Healthcare', industry: 'Pharmaceuticals' },
  { ticker: 'SHEL', displayTicker: 'SHEL', companyName: 'Shell plc (ADR)', exchange: 'NYSE', securityType: 'ADR', isAdr: true, country: 'United Kingdom', sector: 'Energy', industry: 'Integrated Oil & Gas' },
  { ticker: 'MELI', displayTicker: 'MELI', companyName: 'MercadoLibre, Inc.', exchange: 'NASDAQ', securityType: 'Common Stock', country: 'Uruguay / US Listed', sector: 'Consumer Discretionary', industry: 'E-Commerce & Fintech' },
  { ticker: 'NU', displayTicker: 'NU', companyName: 'Nu Holdings Ltd.', exchange: 'NYSE', securityType: 'Common Stock', country: 'Brazil / US Listed', sector: 'Financials', industry: 'Digital Banking' },

  // ---- US-Listed ETFs (Segregated ETF Category) ----
  { ticker: 'SPY', displayTicker: 'SPY', companyName: 'SPDR S&P 500 ETF Trust', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Broad Market ETF', industry: 'US Large-Cap Index ETF', shortEligible: true },
  { ticker: 'QQQ', displayTicker: 'QQQ', companyName: 'Invesco QQQ Trust (Nasdaq-100 ETF)', exchange: 'NASDAQ', securityType: 'ETF', sector: 'Broad Market ETF', industry: 'US Large-Cap Growth ETF', shortEligible: true },
  { ticker: 'IWM', displayTicker: 'IWM', companyName: 'iShares Russell 2000 ETF', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Broad Market ETF', industry: 'US Small-Cap Index ETF', shortEligible: true },
  { ticker: 'DIA', displayTicker: 'DIA', companyName: 'SPDR Dow Jones Industrial Average ETF', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Broad Market ETF', industry: 'US Blue-Chip Price-Weighted ETF', shortEligible: true },
  { ticker: 'VTI', displayTicker: 'VTI', companyName: 'Vanguard Total Stock Market ETF', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Broad Market ETF', industry: 'US Total Market Index ETF' },
  { ticker: 'VOO', displayTicker: 'VOO', companyName: 'Vanguard S&P 500 ETF', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Broad Market ETF', industry: 'US Large-Cap Index ETF' },
  { ticker: 'XLK', displayTicker: 'XLK', companyName: 'Technology Select Sector SPDR Fund', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Sector ETF', industry: 'US Technology Sector ETF' },
  { ticker: 'XLF', displayTicker: 'XLF', companyName: 'Financial Select Sector SPDR Fund', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Sector ETF', industry: 'US Financials Sector ETF' },
  { ticker: 'XLV', displayTicker: 'XLV', companyName: 'Health Care Select Sector SPDR Fund', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Sector ETF', industry: 'US Healthcare Sector ETF' },
  { ticker: 'XLE', displayTicker: 'XLE', companyName: 'Energy Select Sector SPDR Fund', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Sector ETF', industry: 'US Energy Sector ETF' },
  { ticker: 'XLI', displayTicker: 'XLI', companyName: 'Industrial Select Sector SPDR Fund', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Sector ETF', industry: 'US Industrials Sector ETF' },
  { ticker: 'SMH', displayTicker: 'SMH', companyName: 'VanEck Semiconductor ETF', exchange: 'NASDAQ', securityType: 'ETF', sector: 'Thematic ETF', industry: 'Semiconductors ETF' },
  { ticker: 'GLD', displayTicker: 'GLD', companyName: 'SPDR Gold Shares ETF', exchange: 'NYSE ARCA', securityType: 'ETF', sector: 'Commodity ETF', industry: 'Physical Gold Bullion ETF' },
  { ticker: 'TLT', displayTicker: 'TLT', companyName: 'iShares 20+ Year Treasury Bond ETF', exchange: 'NASDAQ', securityType: 'ETF', sector: 'Fixed Income ETF', industry: 'Long-Duration US Treasury ETF' },

  // ---- Historical / Delisted Records (Identifiable, strictly non-tradable) ----
  { ticker: 'ATVI', displayTicker: 'ATVI', companyName: 'Activision Blizzard, Inc. (Acquired / Delisted)', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Communication Services', industry: 'Interactive Home Entertainment', listingStatus: 'Delisted', fractionalEligible: false, shortEligible: false },
  { ticker: 'TWTR', displayTicker: 'TWTR', companyName: 'Twitter, Inc. (Taken Private / Delisted)', exchange: 'NYSE', securityType: 'Common Stock', sector: 'Communication Services', industry: 'Interactive Media & Services', listingStatus: 'Delisted', fractionalEligible: false, shortEligible: false },
  { ticker: 'SPLK', displayTicker: 'SPLK', companyName: 'Splunk Inc. (Acquired by Cisco / Delisted)', exchange: 'NASDAQ', securityType: 'Common Stock', sector: 'Technology', industry: 'Enterprise Observability Software', listingStatus: 'Delisted', fractionalEligible: false, shortEligible: false },
];

const GLOBAL_CACHE_FILE = '/tmp/northman-global-master.json';
const SEC_USER_AGENT = 'NorthManAnalytics/1.0 contact@northmananalytics.com';

class USSecurityMasterService {
  private records: USSecurityRecord[] = [];
  private byTicker = new Map<string, USSecurityRecord>();
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private lastQuoteRefresh = 0;

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.buildMaster();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async buildMaster(): Promise<void> {
    const map = new Map<string, USSecurityRecord>();
    const nowIso = new Date().toISOString();

    for (const s of US_FLAGSHIP_SEEDS) {
      const status: USListingStatus = s.listingStatus ?? 'Active';
      map.set(s.ticker.toUpperCase(), {
        ticker: s.ticker.toUpperCase(),
        displayTicker: s.displayTicker,
        companyName: s.companyName,
        exchange: s.exchange,
        securityType: s.securityType,
        cusip: null,
        cik: s.cik ?? null,
        isin: null,
        industry: s.industry,
        sector: s.sector,
        listingStatus: status,
        tradable: status === 'Active',
        country: s.country ?? 'United States',
        primaryListing: s.exchange,
        isAdr: Boolean(s.isAdr || s.securityType === 'ADR'),
        shareClassLabel: s.shareClassLabel ?? null,
        fractionalEligible: s.fractionalEligible ?? status === 'Active',
        shortEligible: s.shortEligible ?? status === 'Active',
        lastUpdated: nowIso,
        price: null,
        prevClose: null,
        changeAbs: null,
        changePercent: null,
        marketCap: null,
        volume: null,
        avgVolume: null,
        week52High: null,
        week52Low: null,
      });
    }

    // Merge SEC EDGAR ~10,000 SEC-registered US equities (keeping distinct share classes, excluding warrants/notes/funds)
    try {
      let rawText: string | null = null;
      const stat = await fs.stat(GLOBAL_CACHE_FILE).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs < 24 * 60 * 60 * 1000) {
        rawText = await fs.readFile(GLOBAL_CACHE_FILE, 'utf8');
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
          signal: controller.signal,
          headers: { 'User-Agent': SEC_USER_AGENT },
        });
        clearTimeout(timer);
        if (res.ok) {
          rawText = await res.text();
          await fs.writeFile(GLOBAL_CACHE_FILE, rawText, 'utf8').catch(() => {});
        }
      }

      if (rawText) {
        const parsed = JSON.parse(rawText) as Record<
          string,
          { cik_str?: number; ticker?: string; title?: string }
        >;
        const seenDisplayTickers = new Set<string>();
        const seenNormalizedCompanies = new Set<string>();

        for (const entry of Object.values(parsed)) {
          const rawTicker = entry?.ticker?.trim().toUpperCase();
          const title = entry?.title?.trim();
          const cikNum = entry?.cik_str;
          if (!rawTicker || !title || !cikNum) continue;
          // Exclude warrants, rights, units, bonds/notes, trusts, mutual funds
          if (
            /-(WT|WS|UN|RI)$/.test(rawTicker) ||
            / (WARRANT|RIGHTS|UNIT|NOTE|DEBENTURE|TRUST|FUND|ETF)\b/i.test(title)
          ) {
            continue;
          }

          const yahooTicker = rawTicker.replace(/\./g, '-');
          const cik = String(cikNum).padStart(10, '0');
          const existing = map.get(yahooTicker) ?? map.get(rawTicker);
          if (existing) {
            if (!existing.cik) existing.cik = cik;
            seenDisplayTickers.add(yahooTicker);
            continue;
          }
          if (seenDisplayTickers.has(yahooTicker)) continue;

          // Keep multiple genuinely distinct share classes (e.g. .A / .B / -A / -B / GOOG / GOOGL),
          // while preventing duplicate company entries on identical class names
          const isShareClass = /[.-][ABC]$/.test(rawTicker);
          const companyKey = `${cik}:${isShareClass ? rawTicker : 'PRIMARY'}`;
          if (seenNormalizedCompanies.has(companyKey)) continue;
          seenNormalizedCompanies.add(companyKey);
          seenDisplayTickers.add(yahooTicker);

          const isAdr = /\bADR\b|ADS\b|SPONSORED|AMERICAN DEPOSITARY/i.test(title);
          map.set(yahooTicker, {
            ticker: yahooTicker,
            displayTicker: rawTicker,
            companyName: title,
            exchange: 'US OTC / SEC',
            securityType: isAdr ? 'ADR' : isShareClass ? 'Share Class' : 'Common Stock',
            cusip: null,
            cik,
            isin: null,
            industry: 'SEC Registered Issuer',
            sector: 'US Listed Equities',
            listingStatus: 'Active',
            tradable: true,
            country: 'United States',
            primaryListing: 'US Exchange (SEC)',
            isAdr,
            shareClassLabel: isShareClass ? `Class ${rawTicker.slice(-1)}` : null,
            fractionalEligible: true,
            shortEligible: true,
            lastUpdated: nowIso,
            price: null,
            prevClose: null,
            changeAbs: null,
            changePercent: null,
            marketCap: null,
            volume: null,
            avgVolume: null,
            week52High: null,
            week52Low: null,
          });
        }
      }
    } catch {
      // Flagship seed universe still works cleanly if SEC endpoint is unreachable
    }

    this.records = Array.from(map.values());
    this.byTicker.clear();
    for (const r of this.records) {
      this.byTicker.set(r.ticker.toUpperCase(), r);
      this.byTicker.set(r.displayTicker.toUpperCase(), r);
    }
    this.initialized = true;
    await this.refreshFlagshipQuotes(false);
  }

  private applyQuote(rec: USSecurityRecord, q: YahooQuoteRaw): void {
    if (typeof q.regularMarketPrice === 'number' && Number.isFinite(q.regularMarketPrice)) {
      rec.price = Number(q.regularMarketPrice.toFixed(4));
    }
    if (typeof q.regularMarketPreviousClose === 'number' && Number.isFinite(q.regularMarketPreviousClose)) {
      rec.prevClose = Number(q.regularMarketPreviousClose.toFixed(4));
    }
    if (typeof q.regularMarketChange === 'number' && Number.isFinite(q.regularMarketChange)) {
      rec.changeAbs = Number(q.regularMarketChange.toFixed(4));
    }
    if (typeof q.regularMarketChangePercent === 'number' && Number.isFinite(q.regularMarketChangePercent)) {
      rec.changePercent = Number(q.regularMarketChangePercent.toFixed(2));
    }
    if (typeof q.marketCap === 'number' && Number.isFinite(q.marketCap)) {
      rec.marketCap = q.marketCap;
    }
    if (typeof q.regularMarketVolume === 'number' && Number.isFinite(q.regularMarketVolume)) {
      rec.volume = q.regularMarketVolume;
    }
    if (typeof q.averageDailyVolume3Month === 'number' && Number.isFinite(q.averageDailyVolume3Month)) {
      rec.avgVolume = q.averageDailyVolume3Month;
    }
    if (typeof q.fiftyTwoWeekHigh === 'number' && Number.isFinite(q.fiftyTwoWeekHigh)) {
      rec.week52High = q.fiftyTwoWeekHigh;
    }
    if (typeof q.fiftyTwoWeekLow === 'number' && Number.isFinite(q.fiftyTwoWeekLow)) {
      rec.week52Low = q.fiftyTwoWeekLow;
    }
    rec.lastUpdated = new Date().toISOString();
  }

  async refreshFlagshipQuotes(force = false): Promise<void> {
    if (!force && Date.now() - this.lastQuoteRefresh < 90_000) return;
    const activeSeeds = US_FLAGSHIP_SEEDS.filter((s) => (s.listingStatus ?? 'Active') === 'Active').map(
      (s) => s.ticker
    );
    const quoteMap = await fetchYahooBatchQuotes(activeSeeds);
    for (const [sym, q] of quoteMap.entries()) {
      const rec = this.byTicker.get(sym.toUpperCase());
      if (rec && rec.listingStatus === 'Active') {
        this.applyQuote(rec, q);
      }
    }
    this.lastQuoteRefresh = Date.now();
  }

  async hydrateTickers(tickers: string[]): Promise<void> {
    await this.ensureInitialized();
    const toFetch = tickers
      .map((t) => this.byTicker.get(t.toUpperCase()))
      .filter((r): r is USSecurityRecord => Boolean(r && r.listingStatus === 'Active'))
      .map((r) => r.ticker);
    if (toFetch.length === 0) return;
    const quoteMap = await fetchYahooBatchQuotes(toFetch.slice(0, 50));
    for (const [sym, q] of quoteMap.entries()) {
      const rec = this.byTicker.get(sym.toUpperCase());
      if (rec) this.applyQuote(rec, q);
    }
  }

  async getSecurity(ticker: string): Promise<USSecurityRecord | null> {
    await this.ensureInitialized();
    const rec = this.byTicker.get(ticker.trim().toUpperCase()) ?? null;
    if (rec && rec.listingStatus === 'Active' && rec.price === null) {
      await this.hydrateTickers([rec.ticker]);
    }
    return rec;
  }

  async getByTickerMap(): Promise<Map<string, USSecurityRecord>> {
    await this.ensureInitialized();
    return this.byTicker;
  }

  async searchSecurities(params: {
    q?: string;
    exchange?: string;
    securityType?: 'All' | 'EQUITIES_ONLY' | USSecurityType;
    sector?: string;
    includeDelisted?: boolean;
    limit?: number;
  }): Promise<{ totalMatching: number; items: USSecurityRecord[] }> {
    await this.ensureInitialized();
    await this.refreshFlagshipQuotes(false);

    const query = params.q?.trim().toLowerCase() ?? '';
    const exchange = params.exchange && params.exchange !== 'All' ? params.exchange.toUpperCase() : null;
    const secType = params.securityType ?? 'EQUITIES_ONLY';
    const sector = params.sector && params.sector !== 'All' ? params.sector.toLowerCase() : null;
    const includeDelisted = Boolean(params.includeDelisted);
    const limit = Math.min(100, Math.max(1, params.limit ?? 30));

    let filtered = this.records.filter((r) => {
      if (!includeDelisted && r.listingStatus === 'Delisted') return false;
      if (exchange && r.exchange.toUpperCase() !== exchange) return false;
      if (secType === 'EQUITIES_ONLY' && r.securityType === 'ETF') return false;
      if (secType !== 'All' && secType !== 'EQUITIES_ONLY' && r.securityType !== secType) return false;
      if (sector && r.sector.toLowerCase() !== sector) return false;
      if (query) {
        const match =
          r.ticker.toLowerCase().includes(query) ||
          r.displayTicker.toLowerCase().includes(query) ||
          r.companyName.toLowerCase().includes(query) ||
          r.exchange.toLowerCase().includes(query) ||
          r.industry.toLowerCase().includes(query) ||
          r.sector.toLowerCase().includes(query) ||
          (r.cik && r.cik.includes(query));
        if (!match) return false;
      }
      return true;
    });

    // Rank exact ticker match first, then prefix ticker match, then market cap / flagship status
    filtered.sort((a, b) => {
      if (query) {
        const aExact = a.ticker.toLowerCase() === query || a.displayTicker.toLowerCase() === query ? 1 : 0;
        const bExact = b.ticker.toLowerCase() === query || b.displayTicker.toLowerCase() === query ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aPref = a.ticker.toLowerCase().startsWith(query) ? 1 : 0;
        const bPref = b.ticker.toLowerCase().startsWith(query) ? 1 : 0;
        if (aPref !== bPref) return bPref - aPref;
      }
      const aQuoted = a.price !== null ? 1 : 0;
      const bQuoted = b.price !== null ? 1 : 0;
      if (aQuoted !== bQuoted) return bQuoted - aQuoted;
      return (b.marketCap ?? 0) - (a.marketCap ?? 0);
    });

    const sliced = filtered.slice(0, limit);
    // Hydrate top unquoted hits on demand so search rows show real price/mcap
    const unquoted = sliced.filter((r) => r.listingStatus === 'Active' && r.price === null).slice(0, 12);
    if (unquoted.length > 0) {
      await this.hydrateTickers(unquoted.map((u) => u.ticker));
    }

    return {
      totalMatching: filtered.length,
      items: sliced,
    };
  }

  async getMarketOverview(): Promise<{
    gainers: USSecurityRecord[];
    losers: USSecurityRecord[];
    mostActive: USSecurityRecord[];
    etfs: USSecurityRecord[];
    sectors: Array<{ sector: string; count: number; avgChangePercent: number }>;
    breadth: { advances: number; declines: number; unchanged: number };
    totalActiveSecurities: number;
  }> {
    await this.ensureInitialized();
    await this.refreshFlagshipQuotes(false);

    const quotedEquities = this.records.filter(
      (r) => r.listingStatus === 'Active' && r.securityType !== 'ETF' && r.price !== null && r.changePercent !== null
    );
    const etfs = this.records.filter((r) => r.securityType === 'ETF' && r.listingStatus === 'Active');

    const gainers = [...quotedEquities]
      .filter((r) => (r.changePercent ?? 0) > 0)
      .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0))
      .slice(0, 8);

    const losers = [...quotedEquities]
      .filter((r) => (r.changePercent ?? 0) < 0)
      .sort((a, b) => (a.changePercent ?? 0) - (b.changePercent ?? 0))
      .slice(0, 8);

    const mostActive = [...quotedEquities]
      .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
      .slice(0, 8);

    const secMap = new Map<string, number[]>();
    let advances = 0;
    let declines = 0;
    let unchanged = 0;
    for (const r of quotedEquities) {
      const chg = r.changePercent ?? 0;
      if (chg > 0.02) advances += 1;
      else if (chg < -0.02) declines += 1;
      else unchanged += 1;
      const list = secMap.get(r.sector) ?? [];
      list.push(chg);
      secMap.set(r.sector, list);
    }

    const sectors = Array.from(secMap.entries())
      .map(([sector, changes]) => ({
        sector,
        count: changes.length,
        avgChangePercent: Number((changes.reduce((s, v) => s + v, 0) / changes.length).toFixed(2)),
      }))
      .sort((a, b) => b.avgChangePercent - a.avgChangePercent);

    return {
      gainers,
      losers,
      mostActive,
      etfs,
      sectors,
      breadth: { advances, declines, unchanged },
      totalActiveSecurities: this.records.filter((r) => r.listingStatus === 'Active').length,
    };
  }
}

export const usSecurityMaster = new USSecurityMasterService();
