import { NORTHMAN_INDICES_SEED } from '../../src/data/indicesData.ts';
import type { StockChartPeriod } from '../../src/types/equity.ts';
import type {
  IndianIndexCategory,
  IndianIndexConstituentItem,
  IndianIndexDetailResponse,
  IndianIndexDirectoryResponse,
  IndianIndexSummary,
} from '../../src/types/global.ts';
import type { DataFeedStatus, IndexId } from '../../src/types/terminal.ts';
import { computeIndexPerformanceStats } from '../../src/utils/globalCalculations.ts';
import { securityMaster } from './securityMaster.ts';
import { fetchYahooBatchQuotes, fetchYahooChart } from './yahooSession.ts';

interface IndexCatalogDefinition {
  slug: string;
  symbol: string;
  yahooSymbol?: string;
  nseCsvSlug?: string; // e.g. 'ind_nifty50list.csv'
  name: string;
  exchange: 'NSE' | 'BSE' | 'NorthMan';
  category: IndianIndexCategory;
  returnType: IndianIndexSummary['returnType'];
  isEquityIndex: boolean;
  isNorthManProprietary?: boolean;
  northmanId?: IndexId;
  constituentCount: number | null;
  description: string;
  weightingMethodology: string;
  rebalancingFrequency: string;
  baseDateAndValue: string;
}

const INDIAN_INDEX_CATALOG: IndexCatalogDefinition[] = [
  // ---- NorthMan Proprietary Benchmarks (Preserved 100%) ----
  {
    slug: 'northman-defense-index',
    symbol: 'NM-DEF',
    name: 'NorthMan Defense Index',
    exchange: 'NorthMan',
    category: 'NorthMan Proprietary',
    returnType: 'Price Return',
    isEquityIndex: true,
    isNorthManProprietary: true,
    northmanId: 'defense',
    constituentCount: NORTHMAN_INDICES_SEED.defense.constituentCount,
    description: NORTHMAN_INDICES_SEED.defense.description,
    weightingMethodology: NORTHMAN_INDICES_SEED.defense.methodology.weighting,
    rebalancingFrequency: NORTHMAN_INDICES_SEED.defense.methodology.rebalancing,
    baseDateAndValue: `${NORTHMAN_INDICES_SEED.defense.methodology.baseDate} · Base ${NORTHMAN_INDICES_SEED.defense.methodology.baseValue}`,
  },
  {
    slug: 'northman-bank-index',
    symbol: 'NM-BNK',
    name: 'NorthMan Bank Index',
    exchange: 'NorthMan',
    category: 'NorthMan Proprietary',
    returnType: 'Price Return',
    isEquityIndex: true,
    isNorthManProprietary: true,
    northmanId: 'bank',
    constituentCount: NORTHMAN_INDICES_SEED.bank.constituentCount,
    description: NORTHMAN_INDICES_SEED.bank.description,
    weightingMethodology: NORTHMAN_INDICES_SEED.bank.methodology.weighting,
    rebalancingFrequency: NORTHMAN_INDICES_SEED.bank.methodology.rebalancing,
    baseDateAndValue: `${NORTHMAN_INDICES_SEED.bank.methodology.baseDate} · Base ${NORTHMAN_INDICES_SEED.bank.methodology.baseValue}`,
  },
  {
    slug: 'northman-it-index',
    symbol: 'NM-IT',
    name: 'NorthMan IT Index',
    exchange: 'NorthMan',
    category: 'NorthMan Proprietary',
    returnType: 'Price Return',
    isEquityIndex: true,
    isNorthManProprietary: true,
    northmanId: 'it',
    constituentCount: NORTHMAN_INDICES_SEED.it.constituentCount,
    description: NORTHMAN_INDICES_SEED.it.description,
    weightingMethodology: NORTHMAN_INDICES_SEED.it.methodology.weighting,
    rebalancingFrequency: NORTHMAN_INDICES_SEED.it.methodology.rebalancing,
    baseDateAndValue: `${NORTHMAN_INDICES_SEED.it.methodology.baseDate} · Base ${NORTHMAN_INDICES_SEED.it.methodology.baseValue}`,
  },

  // ---- Broad Market Indices ----
  {
    slug: 'nifty-50',
    symbol: 'NIFTY 50',
    yahooSymbol: '^NSEI',
    nseCsvSlug: 'ind_nifty50list.csv',
    name: 'NIFTY 50 Index',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 50,
    description: 'India flagship equity benchmark tracking 50 largest & most liquid NSE ordinary companies by free-float market capitalization.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual (March & September)',
    baseDateAndValue: '03 Nov 1995 · Base 1000',
  },
  {
    slug: 'bse-sensex',
    symbol: 'SENSEX',
    yahooSymbol: '^BSESN',
    name: 'BSE SENSEX',
    exchange: 'BSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 30,
    description: 'S&P BSE SENSEX benchmark comprising 30 financially sound, actively traded blue-chip companies listed on BSE.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual (June & December)',
    baseDateAndValue: 'FY 1978–79 · Base 100',
  },
  {
    slug: 'nifty-next-50',
    symbol: 'NIFTY NEXT 50',
    yahooSymbol: '^NSMIDCP',
    nseCsvSlug: 'ind_niftynext50list.csv',
    name: 'NIFTY Next 50',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 50,
    description: 'Tracks 50 large-cap companies from NIFTY 100 after excluding the NIFTY 50 constituents.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '03 Nov 1996 · Base 1000',
  },
  {
    slug: 'nifty-100',
    symbol: 'NIFTY 100',
    yahooSymbol: '^CNX100',
    nseCsvSlug: 'ind_nifty100list.csv',
    name: 'NIFTY 100',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 100,
    description: 'Large-cap universe benchmark combining NIFTY 50 and NIFTY Next 50.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2003 · Base 1000',
  },
  {
    slug: 'nifty-midcap-50',
    symbol: 'NIFTY MIDCAP 50',
    yahooSymbol: '^NSEMDCP50',
    nseCsvSlug: 'ind_niftymidcap50list.csv',
    name: 'NIFTY Midcap 50',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 50,
    description: 'Tracks price behaviour of the 50 largest liquid mid-capitalization stocks on NSE.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2004 · Base 1000',
  },
  {
    slug: 'nifty-midcap-100',
    symbol: 'NIFTY MIDCAP 100',
    yahooSymbol: 'NIFTY_MIDCAP_100.NS',
    nseCsvSlug: 'ind_niftymidcap100list.csv',
    name: 'NIFTY Midcap 100',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 100,
    description: 'Broad mid-cap benchmark capturing performance across 100 mid-capitalization Indian equities.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2003 · Base 1000',
  },
  {
    slug: 'nifty-smallcap-100',
    symbol: 'NIFTY SMLCAP 100',
    yahooSymbol: '^CNXSC',
    nseCsvSlug: 'ind_niftysmallcap100list.csv',
    name: 'NIFTY Smallcap 100',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 100,
    description: 'Measures performance of 100 small-capitalization liquid equities representing emerging domestic businesses.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2004 · Base 1000',
  },
  {
    slug: 'nifty-midsmallcap-400',
    symbol: 'NIFTY MIDSML 400',
    yahooSymbol: 'NIFTYMIDSML400.NS',
    nseCsvSlug: 'ind_niftymidsmallcap400list.csv',
    name: 'NIFTY MidSmallcap 400',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 400,
    description: 'Combines NIFTY Midcap 150 and NIFTY Smallcap 250 representing the broad non-large-cap Indian universe.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Apr 2005 · Base 1000',
  },
  {
    slug: 'nifty-500',
    symbol: 'NIFTY 500',
    yahooSymbol: '^CRSLDX',
    nseCsvSlug: 'ind_nifty500list.csv',
    name: 'NIFTY 500',
    exchange: 'NSE',
    category: 'Broad Market',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 500,
    description: 'Broad-market flagship spanning the top 500 NSE companies across large, mid, and small-cap segments.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: 'FY 1994 · Base 1000',
  },

  // ---- Sectoral Indices ----
  {
    slug: 'nifty-bank',
    symbol: 'NIFTY BANK',
    yahooSymbol: '^NSEBANK',
    nseCsvSlug: 'ind_niftybanklist.csv',
    name: 'NIFTY Bank',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 12,
    description: 'Tracks the 12 most liquid and large capitalized Indian banking stocks traded on NSE.',
    weightingMethodology: 'Free-float market capitalization (capped at 33% / top-3 62%)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2000 · Base 1000',
  },
  {
    slug: 'nifty-it',
    symbol: 'NIFTY IT',
    yahooSymbol: '^CNXIT',
    nseCsvSlug: 'ind_niftyitlist.csv',
    name: 'NIFTY IT',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 10,
    description: 'Captures Indian information technology & software export leaders.',
    weightingMethodology: 'Free-float market capitalization (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 1996 · Base 1000',
  },
  {
    slug: 'nifty-financial-services',
    symbol: 'NIFTY FIN SERVICE',
    yahooSymbol: '^CNXFIN',
    nseCsvSlug: 'ind_niftyfinancelist.csv',
    name: 'NIFTY Financial Services',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 20,
    description: 'Tracks banks, NBFCs, insurers, housing finance, and capital market institutions.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2004 · Base 1000',
  },
  {
    slug: 'nifty-auto',
    symbol: 'NIFTY AUTO',
    yahooSymbol: '^CNXAUTO',
    nseCsvSlug: 'ind_niftyautolist.csv',
    name: 'NIFTY Auto',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 15,
    description: 'Tracks passenger vehicles, two-wheelers, commercial OEMs, and auto ancillary manufacturers.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2004 · Base 1000',
  },
  {
    slug: 'nifty-pharma',
    symbol: 'NIFTY PHARMA',
    yahooSymbol: '^CNXPHARMA',
    nseCsvSlug: 'ind_niftypharmalist.csv',
    name: 'NIFTY Pharma',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 20,
    description: 'Tracks formulations, APIs, biosimilars, and Indian pharmaceutical exporters.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2001 · Base 1000',
  },
  {
    slug: 'nifty-fmcg',
    symbol: 'NIFTY FMCG',
    yahooSymbol: '^CNXFMCG',
    nseCsvSlug: 'ind_niftyfmcglist.csv',
    name: 'NIFTY FMCG',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 15,
    description: 'Consumer staples index spanning packaged foods, personal care, beverages, and household brands.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 1996 · Base 1000',
  },
  {
    slug: 'nifty-energy',
    symbol: 'NIFTY ENERGY',
    yahooSymbol: '^CNXENERGY',
    nseCsvSlug: 'ind_niftyenergylist.csv',
    name: 'NIFTY Energy',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 10,
    description: 'Tracks oil & gas, refining, power generation, transmission, and renewable utilities.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2001 · Base 1000',
  },
  {
    slug: 'nifty-metal',
    symbol: 'NIFTY METAL',
    yahooSymbol: '^CNXMETAL',
    nseCsvSlug: 'ind_niftymetallist.csv',
    name: 'NIFTY Metal',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 15,
    description: 'Tracks integrated steel, aluminium, zinc, copper, and mineral extraction companies.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2004 · Base 1000',
  },
  {
    slug: 'nifty-realty',
    symbol: 'NIFTY REALTY',
    yahooSymbol: '^CNXREALTY',
    nseCsvSlug: 'ind_niftyrealtylist.csv',
    name: 'NIFTY Realty',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 10,
    description: 'Tracks residential, commercial, and mixed-use Indian real estate developers.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '29 Dec 2006 · Base 1000',
  },
  {
    slug: 'nifty-psu-bank',
    symbol: 'NIFTY PSU BANK',
    yahooSymbol: '^CNXPSUBANK',
    nseCsvSlug: 'ind_niftypsubanklist.csv',
    name: 'NIFTY PSU Bank',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 12,
    description: 'Tracks public sector commercial banks listed on NSE.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2004 · Base 1000',
  },
  {
    slug: 'nifty-media',
    symbol: 'NIFTY MEDIA',
    yahooSymbol: '^CNXMEDIA',
    nseCsvSlug: 'ind_niftymedialist.csv',
    name: 'NIFTY Media',
    exchange: 'NSE',
    category: 'Sectoral',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 10,
    description: 'Tracks broadcasting, publishing, exhibition, and entertainment equities.',
    weightingMethodology: 'Free-float market capitalization weighted (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '30 Dec 2005 · Base 1000',
  },

  // ---- Thematic Indices ----
  {
    slug: 'nifty-infra',
    symbol: 'NIFTY INFRA',
    yahooSymbol: '^CNXINFRA',
    nseCsvSlug: 'ind_niftyinfralist.csv',
    name: 'NIFTY Infrastructure',
    exchange: 'NSE',
    category: 'Thematic',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 30,
    description: 'Captures EPC, power, ports, telecom, logistics, and capital goods leaders driving Indian capex.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 Jan 2004 · Base 1000',
  },
  {
    slug: 'nifty-consumption',
    symbol: 'NIFTY CONSUMPTION',
    yahooSymbol: '^CNXCONSUM',
    nseCsvSlug: 'ind_niftyconsumptionlist.csv',
    name: 'NIFTY India Consumption',
    exchange: 'NSE',
    category: 'Thematic',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 30,
    description: 'Thematic proxy for domestic discretionary & staple household consumption.',
    weightingMethodology: 'Free-float market capitalization (10% cap)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '02 Jan 2006 · Base 1000',
  },
  {
    slug: 'nifty-mnc',
    symbol: 'NIFTY MNC',
    yahooSymbol: '^CNXMNC',
    nseCsvSlug: 'ind_niftymnclist.csv',
    name: 'NIFTY MNC',
    exchange: 'NSE',
    category: 'Thematic',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 30,
    description: 'Tracks listed Indian subsidiaries of multinational corporations with >=50% foreign promoter shareholding.',
    weightingMethodology: 'Free-float market capitalization (10% cap)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '02 Jan 1995 · Base 1000',
  },
  {
    slug: 'nifty-pse',
    symbol: 'NIFTY PSE',
    yahooSymbol: '^CNXPSE',
    nseCsvSlug: 'ind_niftypselist.csv',
    name: 'NIFTY PSE',
    exchange: 'NSE',
    category: 'Thematic',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 20,
    description: 'Tracks Central Public Sector Enterprises (CPSEs) where Government of India holds >=51% equity.',
    weightingMethodology: 'Free-float market capitalization (capped)',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '02 Jan 1995 · Base 1000',
  },
  {
    slug: 'nifty-services-sector',
    symbol: 'NIFTY SERV SECTOR',
    yahooSymbol: '^CNXSERVICE',
    nseCsvSlug: 'ind_niftyservicelist.csv',
    name: 'NIFTY Services Sector',
    exchange: 'NSE',
    category: 'Thematic',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 30,
    description: 'Tracks IT, banking, aviation, telecom, and hospitality service companies.',
    weightingMethodology: 'Free-float market capitalization weighted',
    rebalancingFrequency: 'Semi-annual',
    baseDateAndValue: '01 May 2007 · Base 1000',
  },

  // ---- Strategy & Factor Indices ----
  {
    slug: 'nifty-dividend-opportunities-50',
    symbol: 'NIFTY DIV OPPS 50',
    yahooSymbol: '^CNXDIVOP',
    nseCsvSlug: 'ind_niftydivopps50list.csv',
    name: 'NIFTY Dividend Opportunities 50',
    exchange: 'NSE',
    category: 'Strategy & Factor',
    returnType: 'Price Return',
    isEquityIndex: true,
    constituentCount: 50,
    description: 'Selects 50 high-yielding dividend payers from the top 300 NSE universe weighted by trailing annual dividend yield.',
    weightingMethodology: 'Free-float dividend yield weighted',
    rebalancingFrequency: 'Annual',
    baseDateAndValue: '01 Oct 2007 · Base 1000',
  },
  {
    slug: 'nifty-alpha-50',
    symbol: 'NIFTY ALPHA 50',
    yahooSymbol: 'NIFTYALPHA50.NS',
    nseCsvSlug: 'ind_niftyalpha50list.csv',
    name: 'NIFTY Alpha 50',
    exchange: 'NSE',
    category: 'Strategy & Factor',
    returnType: 'Composite Strategy',
    isEquityIndex: true,
    constituentCount: 50,
    description: 'Factor index selecting 50 stocks from the NIFTY 300 universe ranked by Jensen Alpha.',
    weightingMethodology: 'Alpha-score weighted (capped)',
    rebalancingFrequency: 'Quarterly',
    baseDateAndValue: '31 Dec 2003 · Base 1000',
  },

  // ---- Volatility ----
  {
    slug: 'india-vix',
    symbol: 'INDIA VIX',
    yahooSymbol: '^INDIAVIX',
    name: 'India VIX',
    exchange: 'NSE',
    category: 'Volatility',
    returnType: 'Volatility Index',
    isEquityIndex: true,
    constituentCount: null,
    description: 'Measures expected 30-day annualized implied volatility derived from NIFTY 50 index option order books.',
    weightingMethodology: 'Model-free Black-Scholes implied variance across near & next-month NIFTY options',
    rebalancingFrequency: 'Continuous intraday tick calculation',
    baseDateAndValue: '04 Nov 2007 · Annualized %',
  },

  // ---- Fixed-Income / Debt Indices (Explicitly Separated) ----
  {
    slug: 'nifty-10yr-gsec',
    symbol: 'NIFTY 10Y G-SEC',
    name: 'NIFTY 10 yr Benchmark G-Sec Index',
    exchange: 'NSE',
    category: 'Fixed Income & Debt',
    returnType: 'Total Return (TRI)',
    isEquityIndex: false,
    constituentCount: 1,
    description: 'Tracks clean and dirty total return performance of the on-the-run 10-year Government of India Sovereign Bond.',
    weightingMethodology: 'Sovereign benchmark duration bond pricing (FBIL / NDS-OM)',
    rebalancingFrequency: 'On new 10Y benchmark sovereign issuance',
    baseDateAndValue: '03 Sep 2001 · Base 1000 (Requires NSE Indices Feed)',
  },
  {
    slug: 'nifty-aaa-corporate-bond',
    symbol: 'NIFTY AAA CORP BOND',
    name: 'NIFTY AAA Corporate Bond Index',
    exchange: 'NSE',
    category: 'Fixed Income & Debt',
    returnType: 'Total Return (TRI)',
    isEquityIndex: false,
    constituentCount: null,
    description: 'Fixed-income index measuring total return of AAA-rated INR corporate debentures across tenors.',
    weightingMethodology: 'Issuance amount / maturity bucket weighted',
    rebalancingFrequency: 'Monthly',
    baseDateAndValue: '01 Jan 2014 · Base 1000 (Requires NSE Indices Feed)',
  },
];

const CATALOG_BY_SLUG = new Map(INDIAN_INDEX_CATALOG.map((d) => [d.slug, d]));

const INDEX_DIR_TTL_MS = 90 * 1000;
let directoryCache: { fetchedAt: number; data: IndianIndexDirectoryResponse } | null = null;
const csvCache = new Map<string, { fetchedAt: number; rows: Array<{ symbol: string; name: string; industry: string; isin: string; series: string }> }>();
const detailCache = new Map<string, { fetchedAt: number; data: IndianIndexDetailResponse }>();

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

async function fetchNseConstituentCsv(
  csvSlug: string
): Promise<Array<{ symbol: string; name: string; industry: string; isin: string; series: string }>> {
  const hit = csvCache.get(csvSlug);
  if (hit && Date.now() - hit.fetchedAt < 24 * 60 * 60 * 1000) {
    return hit.rows;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`https://nsearchives.nseindia.com/content/indices/${csvSlug}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const text = await res.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const idxName = headers.findIndex((h) => h.includes('company'));
    const idxInd = headers.findIndex((h) => h.includes('industry'));
    const idxSym = headers.findIndex((h) => h.includes('symbol'));
    const idxSer = headers.findIndex((h) => h.includes('series'));
    const idxIsin = headers.findIndex((h) => h.includes('isin'));

    const rows: Array<{ symbol: string; name: string; industry: string; isin: string; series: string }> = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const symbol = cols[idxSym] ?? '';
      if (!symbol || symbol.toUpperCase().startsWith('DUMMY')) continue;
      rows.push({
        symbol: symbol.trim().toUpperCase(),
        name: (cols[idxName] ?? symbol).trim(),
        industry: (cols[idxInd] ?? 'Broad Equity').trim(),
        series: (cols[idxSer] ?? 'EQ').trim(),
        isin: (cols[idxIsin] ?? '').trim(),
      });
    }
    csvCache.set(csvSlug, { fetchedAt: Date.now(), rows });
    return rows;
  } catch {
    return [];
  }
}

function isIndianMarketOpenIST(now = new Date()): boolean {
  const istString = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(istString);
  const day = istDate.getDay();
  if (day === 0 || day === 6) return false;
  const minutes = istDate.getHours() * 60 + istDate.getMinutes();
  return minutes >= 9 * 60 + 15 && minutes <= 15 * 60 + 30;
}

export async function getIndianIndexDirectory(): Promise<IndianIndexDirectoryResponse> {
  if (directoryCache && Date.now() - directoryCache.fetchedAt < INDEX_DIR_TTL_MS) {
    return directoryCache.data;
  }

  const nowIso = new Date().toISOString();
  const indiaOpen = isIndianMarketOpenIST();
  const yahooSymbols = INDIAN_INDEX_CATALOG.map((d) => d.yahooSymbol).filter((s): s is string => Boolean(s));
  const yahooMap = await fetchYahooBatchQuotes(yahooSymbols);

  const items: IndianIndexSummary[] = INDIAN_INDEX_CATALOG.map((def) => {
    if (def.isNorthManProprietary && def.northmanId) {
      const nm = NORTHMAN_INDICES_SEED[def.northmanId];
      return {
        slug: def.slug,
        symbol: def.symbol,
        name: def.name,
        exchange: def.exchange,
        category: def.category,
        returnType: def.returnType,
        isEquityIndex: true,
        isNorthManProprietary: true,
        northmanId: def.northmanId,
        constituentCount: nm.constituentCount,
        constituentCsvAvailable: true,
        lastValue: nm.value,
        changeAbs: nm.changeAbs,
        changePercent: nm.changePercent,
        dayHigh: nm.intradayHigh,
        dayLow: nm.intradayLow,
        week52High: null,
        week52Low: null,
        return1M: null,
        return1Y: nm.indexReturn1Y,
        cagr3Y: null,
        pe: nm.indexPE,
        pb: null,
        dividendYield: null,
        valuationSource: 'Calculated',
        status: (indiaOpen ? 'snapshot' : 'closed') as DataFeedStatus,
        lastUpdated: nm.lastUpdated,
        description: def.description,
      };
    }

    if (!def.isEquityIndex || !def.yahooSymbol) {
      return {
        slug: def.slug,
        symbol: def.symbol,
        name: def.name,
        exchange: def.exchange,
        category: def.category,
        returnType: def.returnType,
        isEquityIndex: def.isEquityIndex,
        constituentCount: def.constituentCount,
        constituentCsvAvailable: false,
        lastValue: null,
        changeAbs: null,
        changePercent: null,
        dayHigh: null,
        dayLow: null,
        week52High: null,
        week52Low: null,
        return1M: null,
        return1Y: null,
        cagr3Y: null,
        pe: null,
        pb: null,
        dividendYield: null,
        valuationSource: 'Unavailable',
        status: 'unavailable',
        lastUpdated: null,
        description: def.description,
      };
    }

    const q = yahooMap.get(def.yahooSymbol);
    const price = typeof q?.regularMarketPrice === 'number' ? Number(q.regularMarketPrice.toFixed(2)) : null;
    const prev = typeof q?.regularMarketPreviousClose === 'number' ? q.regularMarketPreviousClose : null;
    const chgAbs =
      typeof q?.regularMarketChange === 'number'
        ? Number(q.regularMarketChange.toFixed(2))
        : price !== null && prev !== null
          ? Number((price - prev).toFixed(2))
          : null;
    const chgPct =
      typeof q?.regularMarketChangePercent === 'number'
        ? Number(q.regularMarketChangePercent.toFixed(2))
        : chgAbs !== null && prev && prev > 0
          ? Number(((chgAbs / prev) * 100).toFixed(2))
          : null;

    const pe = typeof q?.trailingPE === 'number' && q.trailingPE > 0 ? Number(q.trailingPE.toFixed(2)) : null;
    const pb = typeof q?.priceToBook === 'number' && q.priceToBook > 0 ? Number(q.priceToBook.toFixed(2)) : null;

    return {
      slug: def.slug,
      symbol: def.symbol,
      name: def.name,
      exchange: def.exchange,
      category: def.category,
      returnType: def.returnType,
      isEquityIndex: true,
      constituentCount: def.constituentCount,
      constituentCsvAvailable: Boolean(def.nseCsvSlug),
      lastValue: price,
      changeAbs: chgAbs,
      changePercent: chgPct,
      dayHigh: typeof q?.regularMarketDayHigh === 'number' ? Number(q.regularMarketDayHigh.toFixed(2)) : null,
      dayLow: typeof q?.regularMarketDayLow === 'number' ? Number(q.regularMarketDayLow.toFixed(2)) : null,
      week52High: typeof q?.fiftyTwoWeekHigh === 'number' ? Number(q.fiftyTwoWeekHigh.toFixed(2)) : null,
      week52Low: typeof q?.fiftyTwoWeekLow === 'number' ? Number(q.fiftyTwoWeekLow.toFixed(2)) : null,
      return1M: null,
      return1Y: null,
      cagr3Y: null,
      pe,
      pb,
      dividendYield: null,
      valuationSource: pe !== null || pb !== null ? 'Calculated' : 'Unavailable',
      status: price !== null ? ((indiaOpen ? 'delayed' : 'closed') as DataFeedStatus) : 'unavailable',
      lastUpdated: price !== null ? nowIso : null,
      description: def.description,
    };
  });

  const catMap = new Map<IndianIndexCategory, number>();
  for (const item of items) {
    catMap.set(item.category, (catMap.get(item.category) ?? 0) + 1);
  }
  const categories = Array.from(catMap.entries()).map(([category, count]) => ({ category, count }));

  const payload: IndianIndexDirectoryResponse = {
    totalTracked: items.length,
    equityCount: items.filter((i) => i.isEquityIndex).length,
    fixedIncomeCount: items.filter((i) => !i.isEquityIndex).length,
    liveQuotedCount: items.filter((i) => i.lastValue !== null).length,
    categories,
    items,
    lastUpdated: nowIso,
    quality: {
      source: 'Yahoo Finance Benchmark Index Quotes & NSE Archives Official Constituent Lists',
      reportingPeriod: nowIso.slice(0, 10),
      lastUpdated: nowIso,
      frequency: indiaOpen ? 'Real-Time / Intraday' : 'Daily',
      unit: 'Index Points (INR Equity Universe)',
      status: 'Available',
      note: 'NSE Fixed Income / TRI-only series lacking public feeds are marked Unavailable rather than estimated.',
    },
  };

  directoryCache = { fetchedAt: Date.now(), data: payload };
  return payload;
}

function periodToYahooRangeInterval(period: StockChartPeriod | '10Y'): { range: string; interval: string } {
  switch (period) {
    case '1D':
      return { range: '1d', interval: '5m' };
    case '1W':
      return { range: '5d', interval: '15m' };
    case '1M':
      return { range: '1mo', interval: '1d' };
    case '3M':
      return { range: '3mo', interval: '1d' };
    case '6M':
      return { range: '6mo', interval: '1d' };
    case '1Y':
      return { range: '1y', interval: '1d' };
    case '3Y':
      return { range: '3y', interval: '1wk' };
    case '5Y':
      return { range: '5y', interval: '1wk' };
    case '10Y':
      return { range: '10y', interval: '1mo' };
    case 'ALL':
    default:
      return { range: 'max', interval: '1mo' };
  }
}

export async function getIndianIndexDetail(
  slug: string,
  period: StockChartPeriod | '10Y' = '1Y'
): Promise<IndianIndexDetailResponse | null> {
  const def = CATALOG_BY_SLUG.get(slug);
  if (!def) return null;

  const cacheKey = `${slug}:${period}`;
  const hit = detailCache.get(cacheKey);
  if (hit && Date.now() - hit.fetchedAt < 2 * 60 * 1000) {
    return hit.data;
  }

  const dir = await getIndianIndexDirectory();
  const summary = dir.items.find((i) => i.slug === slug);
  if (!summary) return null;

  // Handle NorthMan Proprietary Indices seamlessly from verified seed
  if (def.isNorthManProprietary && def.northmanId) {
    const nm = NORTHMAN_INDICES_SEED[def.northmanId];
    const tfMap: Partial<Record<StockChartPeriod | '10Y', keyof typeof nm.historyByTimeframe>> = {
      '1D': '1D',
      '1W': '1W',
      '1M': '1M',
      '3M': '3M',
      '6M': '6M',
      '1Y': '1Y',
      '3Y': '3Y',
      '5Y': 'ALL',
      '10Y': 'ALL',
      ALL: 'ALL',
    };
    const pts = nm.historyByTimeframe[tfMap[period] ?? '1Y'].map((p) => ({
      time: p.time,
      close: p.value,
    }));
    const allPts = nm.historyByTimeframe.ALL.map((p) => ({ time: p.time, close: p.value }));
    const stats = computeIndexPerformanceStats(allPts);

    const constituents: IndianIndexConstituentItem[] = nm.constituents.map((c) => ({
      symbol: c.symbol,
      name: c.name,
      industry: c.category,
      weightPct: c.weight,
      price: c.price,
      changePercent: c.changePercent,
      marketCapCr: c.marketCapCr,
      pe: c.pe ?? null,
      inMaster: true,
    }));

    const out: IndianIndexDetailResponse = {
      summary,
      performance: {
        ...stats,
        return1Y: nm.indexReturn1Y,
      },
      chartPeriod: period,
      points: pts,
      constituents,
      constituentsNote: 'Exact NorthMan proprietary methodology constituent weights displayed.',
      methodology: {
        indexFamily: 'NorthMan Proprietary Benchmark',
        calculationBasis: nm.methodology.calculation,
        weightingMethodology: def.weightingMethodology,
        rebalancingFrequency: def.rebalancingFrequency,
        baseDateAndValue: def.baseDateAndValue,
        coverageNote: `Full constituent matrix (${nm.constituentCount} holdings) preserved verbatim.`,
        sourceAttribution: 'NorthMan Analytics Index Engine',
      },
      quality: {
        source: 'NorthMan Analytics Proprietary Index Matrix',
        reportingPeriod: nm.lastUpdated.slice(0, 10),
        lastUpdated: nm.lastUpdated,
        frequency: 'Daily',
        unit: 'Index Points (Price Return)',
        status: 'Available',
      },
    };
    detailCache.set(cacheKey, { fetchedAt: Date.now(), data: out });
    return out;
  }

  // Standard NSE / BSE Equity & Fixed Income Index
  const [chartRes, statsChartRes, csvRows] = await Promise.all([
    def.yahooSymbol
      ? fetchYahooChart(def.yahooSymbol, periodToYahooRangeInterval(period).range, periodToYahooRangeInterval(period).interval)
      : Promise.resolve(null),
    def.yahooSymbol
      ? fetchYahooChart(def.yahooSymbol, '5y', '1d')
      : Promise.resolve(null),
    def.nseCsvSlug ? fetchNseConstituentCsv(def.nseCsvSlug) : Promise.resolve([]),
  ]);

  const points: IndianIndexDetailResponse['points'] = [];
  const ts = chartRes?.timestamp ?? [];
  const quote = chartRes?.indicators?.quote?.[0];
  for (let i = 0; i < ts.length; i++) {
    const close = quote?.close?.[i];
    if (typeof close !== 'number' || !Number.isFinite(close)) continue;
    const isIntraday = period === '1D' || period === '1W';
    points.push({
      time: isIntraday ? String(ts[i]) : new Date(ts[i] * 1000).toISOString().slice(0, 10),
      close: Number(close.toFixed(2)),
      open: typeof quote?.open?.[i] === 'number' ? Number(quote.open[i]!.toFixed(2)) : undefined,
      high: typeof quote?.high?.[i] === 'number' ? Number(quote.high[i]!.toFixed(2)) : undefined,
      low: typeof quote?.low?.[i] === 'number' ? Number(quote.low[i]!.toFixed(2)) : undefined,
    });
  }

  // Compute 5Y performance stats from daily chart
  const dailySeries: Array<{ time: string; close: number; high?: number; low?: number }> = [];
  const sTs = statsChartRes?.timestamp ?? [];
  const sQuote = statsChartRes?.indicators?.quote?.[0];
  for (let i = 0; i < sTs.length; i++) {
    const c = sQuote?.close?.[i];
    if (typeof c === 'number' && Number.isFinite(c)) {
      dailySeries.push({
        time: new Date(sTs[i] * 1000).toISOString().slice(0, 10),
        close: c,
        high: typeof sQuote?.high?.[i] === 'number' ? sQuote.high[i]! : undefined,
        low: typeof sQuote?.low?.[i] === 'number' ? sQuote.low[i]! : undefined,
      });
    }
  }
  const performance = computeIndexPerformanceStats(dailySeries);

  // Resolve constituents against SecurityMaster so live prices/MCap/PE appear honestly
  await securityMaster.ensureInitialized();
  const constituents: IndianIndexConstituentItem[] = [];
  for (const row of csvRows) {
    const eq = securityMaster.findByIdentifierSync(row.symbol);
    constituents.push({
      symbol: row.symbol,
      name: eq?.name ?? row.name,
      industry: eq?.industry ?? row.industry,
      isin: eq?.isin ?? row.isin,
      series: row.series,
      weightPct: null, // NEVER fabricated — NSE official constituent weights require commercial factsheet/feed
      price: eq?.price ?? null,
      changePercent: eq?.changePercent ?? null,
      marketCapCr: eq?.marketCapCr ?? null,
      pe: eq?.pe ?? null,
      inMaster: Boolean(eq),
    });
  }

  const out: IndianIndexDetailResponse = {
    summary: {
      ...summary,
      return1M: performance.return1M ?? summary.return1M,
      return1Y: performance.return1Y ?? summary.return1Y,
      cagr3Y: performance.cagr3Y ?? summary.cagr3Y,
      week52High: summary.week52High ?? performance.high52W,
      week52Low: summary.week52Low ?? performance.low52W,
    },
    performance,
    chartPeriod: period,
    points,
    constituents,
    constituentsNote:
      constituents.length > 0
        ? `Official constituent membership (${constituents.length} stocks) synced from NSE Archives. Exact index weightings are withheld unless licensed from ${def.exchange} Indices Ltd.`
        : def.isEquityIndex
          ? `Constituent weights & full roster for ${def.name} require an official ${def.exchange} Indices factsheet feed.`
          : 'Fixed-income debt index holdings & yield-to-maturity breakdown require an NSE Indices Debt data license.',
    methodology: {
      indexFamily: `${def.exchange} ${def.category}`,
      calculationBasis: `${def.returnType} (${def.isEquityIndex ? 'Indian Equity Universe' : 'Fixed Income / Debt'})`,
      weightingMethodology: def.weightingMethodology,
      rebalancingFrequency: def.rebalancingFrequency,
      baseDateAndValue: def.baseDateAndValue,
      coverageNote:
        def.returnType === 'Price Return'
          ? 'Chart displays Price Return Index levels (dividends excluded unless marked TRI).'
          : 'Index classification reflects Total Return / Strategy / Volatility basis.',
      sourceAttribution: `${def.exchange} Official Constituent List · Yahoo Finance Historical Price Index`,
    },
    quality: {
      source: def.yahooSymbol
        ? `Yahoo Finance (${def.yahooSymbol}) & NSE Indices Archives`
        : `${def.exchange} Official Index Catalog`,
      reportingPeriod: new Date().toISOString().slice(0, 10),
      lastUpdated: new Date().toISOString(),
      frequency: def.yahooSymbol ? 'Daily' : 'Periodic Master Sync',
      unit: def.category === 'Volatility' ? 'Annualized %' : 'Index Points',
      status: points.length > 0 ? 'Available' : 'Insufficient data',
    },
  };

  detailCache.set(cacheKey, { fetchedAt: Date.now(), data: out });
  return out;
}
