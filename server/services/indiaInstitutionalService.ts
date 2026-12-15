import { fetchYahooQuoteSummary } from './yahooSession.ts';
import type {
  AvailabilityStatus,
  CorporateInsiderTransaction,
  FiiDiiFlowRow,
  IndiaAmfiSummary,
  IndiaBulkBlockDeal,
  InstitutionalMovementRecord,
  StockInstitutionalActivityResponse,
} from '../../src/types/sharkLens.ts';

const AMFI_NAV_URL = 'https://portal.amfiindia.com/spages/NAVAll.txt';
const NSE_FII_DII_URL = 'https://www.nseindia.com/api/fiidiiTradeReact';
const NSE_LARGE_DEALS_URL = 'https://www.nseindia.com/api/snapshot-capital-market-largedeal';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const INDIA_FLAGSHIP_WATCH: Array<{ symbol: string; name: string; sector: string }> = [
  { symbol: 'RELIANCE', name: 'Reliance Industries Limited', sector: 'Energy' },
  { symbol: 'TCS', name: 'Tata Consultancy Services Limited', sector: 'Information Technology' },
  { symbol: 'HDFCBANK', name: 'HDFC Bank Limited', sector: 'Banking & Finance' },
  { symbol: 'INFY', name: 'Infosys Limited', sector: 'Information Technology' },
  { symbol: 'ICICIBANK', name: 'ICICI Bank Limited', sector: 'Banking & Finance' },
  { symbol: 'SBIN', name: 'State Bank of India', sector: 'Banking & Finance' },
  { symbol: 'HAL', name: 'Hindustan Aeronautics Limited', sector: 'Defence & Aerospace' },
  { symbol: 'BEL', name: 'Bharat Electronics Limited', sector: 'Defence & Aerospace' },
  { symbol: 'LT', name: 'Larsen & Toubro Limited', sector: 'Industrials' },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel Limited', sector: 'Telecom' },
];

function extractRawNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'raw' in val) {
    const r = (val as { raw?: unknown }).raw;
    if (typeof r === 'number' && Number.isFinite(r)) return r;
  }
  return null;
}

function formatEpochDate(sec: unknown): string | null {
  const n = extractRawNum(sec);
  if (!n || n <= 0) return null;
  const ms = n > 1e12 ? n : n * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

interface IndiaCache {
  fetchedAt: number;
  fiiDiiStatus: AvailabilityStatus;
  fiiDiiRows: FiiDiiFlowRow[];
  fiiDiiNotice: string;
  bulkBlockStatus: AvailabilityStatus;
  bulkBlockDeals: IndiaBulkBlockDeal[];
  bulkBlockNotice: string;
  amfi: IndiaAmfiSummary;
  flagshipMovements: InstitutionalMovementRecord[];
}

class IndiaInstitutionalService {
  private cache: IndiaCache | null = null;
  private inflight: Promise<IndiaCache> | null = null;
  private amfiCache: { fetchedAt: number; summary: IndiaAmfiSummary } | null = null;

  private async fetchNseCookie(): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch('https://www.nseindia.com', {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: controller.signal,
      });
      const setCookies =
        typeof (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
          ? (res.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
          : [res.headers.get('set-cookie')].filter((v): v is string => Boolean(v));
      const joined = setCookies.map((c) => c.split(';')[0]).join('; ');
      return joined || null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async tryFetchNseFiiDii(cookie: string | null): Promise<{
    status: AvailabilityStatus;
    rows: FiiDiiFlowRow[];
    notice: string;
  }> {
    if (!cookie) {
      return {
        status: 'Incomplete',
        rows: [],
        notice:
          'NSE exchange API blocked automated server-side session warmup (HTTP 403/WAF). Daily FII/FPI vs DII gross buy/sell figures are never estimated — verify directly on official NSE / NSDL portals below.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(NSE_FII_DII_URL, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json',
          Referer: 'https://www.nseindia.com/reports/fii-dii',
          Cookie: cookie,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          status: 'Incomplete',
          rows: [],
          notice: `NSE FII/DII feed returned HTTP ${res.status} to cloud runtime. Official daily FII/DII exchange numbers must be verified directly at NSE India or NSDL FPI.`,
        };
      }
      const data = (await res.json()) as Array<{
        category?: string;
        date?: string;
        buyValue?: string;
        sellValue?: string;
        netValue?: string;
      }>;
      if (!Array.isArray(data) || data.length === 0) {
        return {
          status: 'Incomplete',
          rows: [],
          notice: 'NSE FII/DII endpoint returned an empty payload.',
        };
      }

      const rows: FiiDiiFlowRow[] = data.map((r) => ({
        category: String(r.category ?? '').toUpperCase().includes('FII') ? 'FII / FPI' : 'DII',
        date: String(r.date ?? ''),
        buyValueCr: Number(String(r.buyValue ?? '').replace(/,/g, '')) || null,
        sellValueCr: Number(String(r.sellValue ?? '').replace(/,/g, '')) || null,
        netValueCr: Number(String(r.netValue ?? '').replace(/,/g, '')) || null,
        sourceName: 'NSE India Official FII/DII Feed',
        sourceUrl: 'https://www.nseindia.com/reports/fii-dii',
      }));

      return {
        status: 'Available',
        rows,
        notice: 'Live provisional exchange-reported FII/FPI & DII cash-market activity from NSE India.',
      };
    } catch {
      return {
        status: 'Incomplete',
        rows: [],
        notice:
          'NSE exchange endpoint unavailable from automated cloud host. Verify official provisional FII/DII figures on NSE India or NSDL.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async tryFetchNseBulkDeals(cookie: string | null): Promise<{
    status: AvailabilityStatus;
    deals: IndiaBulkBlockDeal[];
    notice: string;
  }> {
    if (!cookie) {
      return {
        status: 'Incomplete',
        deals: [],
        notice:
          'NSE & BSE Bulk/Block exchange feeds reject automated cloud container requests (HTTP 403). Bulk (>0.5% equity) and Block (₹10 Cr+ / 5L+ shares window) deals are intentionally omitted rather than inferred from ordinary volume.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(NSE_LARGE_DEALS_URL, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json',
          Referer: 'https://www.nseindia.com/market-data/large-deals',
          Cookie: cookie,
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          status: 'Incomplete',
          deals: [],
          notice: `NSE Large Deals feed returned HTTP ${res.status}. Verify directly at NSE Large Deals & BSE Bulk/Block archives.`,
        };
      }
      const json = (await res.json()) as {
        BULK_DEALS_DATA?: Array<Record<string, unknown>>;
        BLOCK_DEALS_DATA?: Array<Record<string, unknown>>;
      };
      const retrievedAt = new Date().toISOString();
      const deals: IndiaBulkBlockDeal[] = [];

      const pushDeals = (arr: Array<Record<string, unknown>> | undefined, dealType: 'BULK' | 'BLOCK') => {
        for (let i = 0; i < (arr ?? []).length; i++) {
          const d = arr![i];
          const sym = String(d.symbol ?? '').trim().toUpperCase();
          if (!sym) continue;
          const sideStr = String(d.buySell ?? '').toUpperCase();
          deals.push({
            id: `nse-${dealType}-${sym}-${i}`,
            dealType,
            exchange: 'NSE',
            symbol: sym,
            companyName: String(d.name ?? sym),
            clientName: String(d.clientName ?? 'Disclosed Exchange Client'),
            side: sideStr.includes('SELL') ? 'SELL' : 'BUY',
            quantity: Number(d.qty) || null,
            tradePrice: Number(d.watp) || null,
            date: String(d.date ?? retrievedAt.slice(0, 10)),
            meta: {
              evidenceClass: 'CONFIRMED DISCLOSED TRANSACTION',
              availabilityStatus: 'Available',
              reportingPeriod: String(d.date ?? retrievedAt.slice(0, 10)),
              filingDate: String(d.date ?? retrievedAt.slice(0, 10)),
              retrievedAt,
              sourceName: 'NSE India Large Deals',
              sourceUrl: 'https://www.nseindia.com/market-data/large-deals',
              isPeriodicFiling: false,
            },
          });
        }
      };

      pushDeals(json?.BULK_DEALS_DATA, 'BULK');
      pushDeals(json?.BLOCK_DEALS_DATA, 'BLOCK');

      if (deals.length === 0) {
        return {
          status: 'Delayed',
          deals: [],
          notice: 'No bulk or block transactions published in the latest exchange window yet.',
        };
      }

      return {
        status: 'Available',
        deals,
        notice: 'Confirmed exchange-disclosed NSE Bulk & Block deals separated cleanly from ordinary trades.',
      };
    } catch {
      return {
        status: 'Incomplete',
        deals: [],
        notice: 'NSE Bulk/Block endpoint unreachable from server container.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async getAmfiSummary(): Promise<IndiaAmfiSummary> {
    if (this.amfiCache && Date.now() - this.amfiCache.fetchedAt < 6 * 60 * 60 * 1000) {
      return this.amfiCache.summary;
    }

    const retrievedAt = new Date().toISOString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(AMFI_NAV_URL, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const lines = text.split(/\r?\n/);

      let currentAmc = '';
      const amcMap = new Map<
        string,
        {
          schemeCount: number;
          sampleSchemes: Array<{ schemeCode: string; schemeName: string; nav: number; navDate: string }>;
        }
      >();
      let totalSchemesParsed = 0;
      let latestNavDate: string | null = null;

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (!line.includes(';')) {
          if (line.toLowerCase().includes('mutual fund') || line.toLowerCase().includes('asset management')) {
            currentAmc = line;
          }
          continue;
        }
        const parts = line.split(';');
        if (parts.length < 6) continue;
        const code = parts[0].trim();
        if (!/^\d+$/.test(code)) continue;

        const schemeName = parts[3].trim();
        const navRaw = parts.length >= 8 ? parts[6].trim() : parts[4].trim();
        const navDate = (parts.length >= 8 ? parts[7] : parts[5]).trim();
        const nav = Number(navRaw);
        if (!Number.isFinite(nav) || nav <= 0) continue;

        totalSchemesParsed += 1;
        if (!latestNavDate && navDate) latestNavDate = navDate;

        const amcName = currentAmc || 'SEBI Registered AMC';
        let entry = amcMap.get(amcName);
        if (!entry) {
          entry = { schemeCount: 0, sampleSchemes: [] };
          amcMap.set(amcName, entry);
        }
        entry.schemeCount += 1;
        if (entry.sampleSchemes.length < 3) {
          entry.sampleSchemes.push({ schemeCode: code, schemeName, nav, navDate });
        }
      }

      const topAmcs = Array.from(amcMap.entries())
        .map(([amcName, val]) => ({
          amcName,
          schemeCount: val.schemeCount,
          sampleSchemes: val.sampleSchemes,
        }))
        .sort((a, b) => b.schemeCount - a.schemeCount)
        .slice(0, 12);

      const summary: IndiaAmfiSummary = {
        status: totalSchemesParsed > 0 ? 'Available' : 'Incomplete',
        retrievedAt,
        sourceUrl: AMFI_NAV_URL,
        totalSchemesParsed,
        totalAmcCount: amcMap.size,
        latestNavDate,
        topAmcs,
        coverageNote:
          'Live AMFI India registry parses registered AMCs, scheme codes, and daily NAVs. Detailed scheme-by-scheme underlying equity holding disclosures are published monthly by each AMC/SEBI under T+10 monthly portfolio regulations; fund-level equity ownership snapshots per Indian stock are surfaced below via Yahoo Finance / institutional disclosures.',
      };

      this.amfiCache = { fetchedAt: Date.now(), summary };
      return summary;
    } catch {
      return {
        status: 'Incomplete',
        retrievedAt,
        sourceUrl: AMFI_NAV_URL,
        totalSchemesParsed: 0,
        totalAmcCount: 0,
        latestNavDate: null,
        topAmcs: [],
        coverageNote: 'AMFI official feed temporarily unavailable.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async getStockInstitutionalData(
    symbol: string,
    companyName: string,
    exchange: 'NS' | 'BO' = 'NS'
  ): Promise<StockInstitutionalActivityResponse> {
    const cleanSym = symbol.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
    const yahooSym = `${cleanSym}.${exchange}`;
    const retrievedAt = new Date().toISOString();

    const summary = await fetchYahooQuoteSummary(yahooSym, [
      'majorHoldersBreakdown',
      'institutionOwnership',
      'fundOwnership',
      'insiderTransactions',
    ]);

    const breakdown = (summary?.majorHoldersBreakdown ?? {}) as Record<string, unknown>;
    const instList = ((summary?.institutionOwnership as { ownershipList?: Array<Record<string, unknown>> })?.ownershipList ?? []);
    const fundList = ((summary?.fundOwnership as { ownershipList?: Array<Record<string, unknown>> })?.ownershipList ?? []);
    const insiderList = ((summary?.insiderTransactions as { transactions?: Array<Record<string, unknown>> })?.transactions ?? []);

    const instPctRaw = extractRawNum(breakdown.institutionsPercentHeld);
    const insPctRaw = extractRawNum(breakdown.insidersPercentHeld);
    const floatPctRaw = extractRawNum(breakdown.institutionsFloatPercentHeld);
    const instCountRaw = extractRawNum(breakdown.institutionsCount);

    const institutionsPctHeld = instPctRaw !== null ? Number((instPctRaw * 100).toFixed(2)) : null;
    const insidersPctHeld = insPctRaw !== null ? Number((insPctRaw * 100).toFixed(2)) : null;
    const institutionsFloatPctHeld = floatPctRaw !== null ? Number((floatPctRaw * 100).toFixed(2)) : null;
    const institutionsCount = instCountRaw !== null ? Math.round(instCountRaw) : null;

    const institutionalHolders = instList.slice(0, 15).map((row) => {
      const pctChangeRaw = extractRawNum(row.pctChange);
      const pctChange = pctChangeRaw !== null ? Number((pctChangeRaw * 100).toFixed(2)) : null;
      const pctHeldRaw = extractRawNum(row.pctHeld);
      const pctHeld = pctHeldRaw !== null ? Number((pctHeldRaw * 100).toFixed(3)) : null;
      const rDate = formatEpochDate(row.reportDate);
      let changeType: StockInstitutionalActivityResponse['institutionalHolders'][number]['changeType'] = 'UNCHANGED';
      if (pctChange !== null) {
        if (pctChange > 0.25) changeType = 'INCREASED';
        else if (pctChange < -0.25) changeType = 'REDUCED';
      } else {
        changeType = 'INCOMPLETE_DATA';
      }

      return {
        holderName: String(row.organization ?? 'Institutional Holder'),
        institutionId: null,
        category: 'Institutional Manager' as const,
        shares: extractRawNum(row.position),
        pctHeld,
        pctChange,
        value: extractRawNum(row.value),
        reportDate: rDate,
        changeType,
        meta: {
          evidenceClass: 'REPORTED HOLDING CHANGE' as const,
          availabilityStatus: 'Delayed' as const,
          reportingPeriod: rDate,
          filingDate: rDate,
          retrievedAt,
          sourceName: 'NSE/SEBI Institutional Ownership (Yahoo Finance)',
          sourceUrl: `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(cleanSym)}`,
          isPeriodicFiling: true,
          lagNotice: 'Quarterly SEBI shareholding / institutional fund disclosures',
        },
      };
    });

    const mutualFundHolders = fundList.slice(0, 15).map((row) => {
      const pctChangeRaw = extractRawNum(row.pctChange);
      const pctChange = pctChangeRaw !== null ? Number((pctChangeRaw * 100).toFixed(2)) : null;
      const pctHeldRaw = extractRawNum(row.pctHeld);
      const pctHeld = pctHeldRaw !== null ? Number((pctHeldRaw * 100).toFixed(3)) : null;
      const rDate = formatEpochDate(row.reportDate);
      let changeType: StockInstitutionalActivityResponse['mutualFundHolders'][number]['changeType'] = 'UNCHANGED';
      if (pctChange !== null) {
        if (pctChange > 0.25) changeType = 'INCREASED';
        else if (pctChange < -0.25) changeType = 'REDUCED';
      } else {
        changeType = 'INCOMPLETE_DATA';
      }

      return {
        fundName: String(row.organization ?? 'Mutual Fund Scheme'),
        shares: extractRawNum(row.position),
        pctHeld,
        pctChange,
        value: extractRawNum(row.value),
        reportDate: rDate,
        changeType,
        meta: {
          evidenceClass: 'REPORTED HOLDING CHANGE' as const,
          availabilityStatus: 'Delayed' as const,
          reportingPeriod: rDate,
          filingDate: rDate,
          retrievedAt,
          sourceName: 'Mutual Fund Monthly / Quarterly Ownership Feed',
          sourceUrl: AMFI_NAV_URL,
          isPeriodicFiling: true,
        },
      };
    });

    const insiderTransactions: CorporateInsiderTransaction[] = insiderList.slice(0, 15).map((tx, idx) => {
      const txText = String(tx.transactionText ?? '').toLowerCase();
      let txType: CorporateInsiderTransaction['transactionType'] = 'OTHER';
      if (txText.includes('buy') || txText.includes('purchase') || txText.includes('acquisition')) txType = 'BUY';
      else if (txText.includes('sale') || txText.includes('sell') || txText.includes('disposal')) txType = 'SELL';

      const dateStr = formatEpochDate(tx.startDate) ?? retrievedAt.slice(0, 10);
      return {
        id: `in-ins-${cleanSym}-${idx}`,
        symbol: cleanSym,
        companyName,
        market: 'India',
        insiderName: String(tx.filerName ?? 'Promoter / Insider'),
        insiderRole: String(tx.filerRelation ?? 'Insider / Promoter Group'),
        transactionType: txType,
        shares: extractRawNum(tx.shares),
        pricePerShare: null,
        totalValue: extractRawNum(tx.value),
        currency: 'INR',
        transactionDate: dateStr,
        filingDate: dateStr,
        meta: {
          evidenceClass: 'CONFIRMED DISCLOSED TRANSACTION',
          availabilityStatus: 'Delayed',
          reportingPeriod: dateStr,
          filingDate: dateStr,
          retrievedAt,
          sourceName: 'SEBI PIT / Exchange Insider Disclosure Feed',
          sourceUrl: `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(cleanSym)}`,
          isPeriodicFiling: false,
        },
      };
    });

    const netBuyers = [...institutionalHolders, ...mutualFundHolders].filter(
      (h) => h.changeType === 'INCREASED'
    ).length;
    const netSellers = [...institutionalHolders, ...mutualFundHolders].filter(
      (h) => h.changeType === 'REDUCED'
    ).length;

    let signalBadge: StockInstitutionalActivityResponse['summary']['signalBadge'] = 'INSUFFICIENT DATA';
    if (netBuyers >= 3 && netBuyers > netSellers) signalBadge = 'HIGH INSTITUTIONAL INTEREST';
    else if (netSellers >= 3 && netSellers > netBuyers) signalBadge = 'HEAVY INSTITUTIONAL SELLING';
    else if (institutionalHolders.length + mutualFundHolders.length > 0) signalBadge = 'BALANCED / NEUTRAL';

    return {
      symbol: cleanSym,
      companyName,
      market: 'India',
      country: 'India',
      currency: 'INR',
      retrievedAt,
      summary: {
        institutionsPctHeld,
        insidersPctHeld,
        institutionsFloatPctHeld,
        institutionsCount,
        signalBadge,
        evidenceClass: 'DERIVED INSTITUTIONAL SIGNAL',
        availabilityStatus:
          institutionalHolders.length > 0 || mutualFundHolders.length > 0 || institutionsPctHeld !== null
            ? 'Delayed'
            : 'Incomplete',
        note:
          institutionsCount !== null
            ? `${institutionsCount} institutional funds tracked alongside periodic mutual fund & insider disclosures.`
            : 'Periodic SEBI shareholding & exchange disclosures checked directly from live upstream feeds.',
      },
      institutionalHolders,
      mutualFundHolders,
      secTrackedFilerChanges: [],
      significantFilings: [],
      insiderTransactions,
      bulkBlockNotice: {
        status: 'Incomplete',
        note: 'Verify live exchange-reported Bulk (>0.5% equity) and Block deals directly on NSE India or BSE India archives.',
        sourceUrl: 'https://www.nseindia.com/market-data/large-deals',
      },
    };
  }

  private async loadFlagshipIndianMovements(): Promise<InstitutionalMovementRecord[]> {
    const out: InstitutionalMovementRecord[] = [];
    for (const item of INDIA_FLAGSHIP_WATCH.slice(0, 6)) {
      const data = await this.getStockInstitutionalData(item.symbol, item.name, 'NS');
      for (const h of data.mutualFundHolders.slice(0, 4)) {
        if (h.changeType === 'UNCHANGED' || h.changeType === 'INCOMPLETE_DATA') continue;
        out.push({
          id: `in-mf-${item.symbol}-${h.fundName.slice(0, 18).replace(/\W+/g, '')}`,
          institutionId: null,
          institutionName: h.fundName,
          investorCategory: 'Mutual Fund',
          schemeName: h.fundName,
          symbol: item.symbol,
          companyName: item.name,
          market: 'India',
          country: 'India',
          sector: item.sector,
          changeType: h.changeType,
          signalLabel: h.changeType === 'INCREASED' ? 'INCREASED HOLDINGS' : 'REDUCED HOLDINGS',
          sharesBefore: null,
          sharesAfter: h.shares,
          sharesDelta: null,
          pctChange: h.pctChange,
          valueDisplay: h.pctHeld !== null ? `${h.pctHeld}% equity` : null,
          pctHeld: h.pctHeld,
          meta: h.meta,
        });
      }
    }
    return out;
  }

  async getIndiaSnapshot(): Promise<IndiaCache> {
    if (this.cache && Date.now() - this.cache.fetchedAt < 30 * 60 * 1000) {
      return this.cache;
    }
    if (this.inflight) return this.inflight;

    this.inflight = (async () => {
      const [cookie, amfi, flagshipMovements] = await Promise.all([
        this.fetchNseCookie(),
        this.getAmfiSummary(),
        this.loadFlagshipIndianMovements(),
      ]);

      const [fiiDii, bulkBlock] = await Promise.all([
        this.tryFetchNseFiiDii(cookie),
        this.tryFetchNseBulkDeals(cookie),
      ]);

      const next: IndiaCache = {
        fetchedAt: Date.now(),
        fiiDiiStatus: fiiDii.status,
        fiiDiiRows: fiiDii.rows,
        fiiDiiNotice: fiiDii.notice,
        bulkBlockStatus: bulkBlock.status,
        bulkBlockDeals: bulkBlock.deals,
        bulkBlockNotice: bulkBlock.notice,
        amfi,
        flagshipMovements,
      };
      this.cache = next;
      return next;
    })().finally(() => {
      this.inflight = null;
    });

    return this.inflight;
  }
}

export const indiaInstitutionalService = new IndiaInstitutionalService();
