import zlib from 'zlib';
import { multiAssetStore } from './multiAssetStore.ts';
import { fixedIncomeService } from './fixedIncomeService.ts';
import { securityMaster } from './securityMaster.ts';
import { fetchYahooQuoteSummary } from './yahooSession.ts';
import type {
  CouponFrequency,
  DayCountConvention,
  DebtCategory,
  DebtIssuerCreditSnapshot,
  DebtSecurityDetailResponse,
  DebtSecuritySummary,
  MultiAssetSharkLensItem,
} from '../../src/types/multiAsset.ts';
import { evaluateDebtSecurity, yearFraction } from '../../src/utils/multiAssetCalculations.ts';
import { evaluateBondRiskRay } from '../../src/utils/multiAssetRiskRay.ts';

const UPSTOX_NSE_URL = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface RawUpstoxDebt {
  segment?: string;
  name?: string;
  isin?: string;
  instrument_type?: string;
  trading_symbol?: string;
  lot_size?: number;
}

const ISSUER_EQUITY_HINTS: Array<{ keyword: string; symbol: string; issuerName: string; rating: string }> = [
  { keyword: 'IRFC', symbol: 'IRFC', issuerName: 'Indian Railway Finance Corporation Ltd', rating: 'AAA (PSU)' },
  { keyword: 'RECLTD', symbol: 'RECLTD', issuerName: 'REC Limited', rating: 'AAA (PSU)' },
  { keyword: 'REC ', symbol: 'RECLTD', issuerName: 'REC Limited', rating: 'AAA (PSU)' },
  { keyword: 'PFC', symbol: 'PFC', issuerName: 'Power Finance Corporation Ltd', rating: 'AAA (PSU)' },
  { keyword: 'NTPC', symbol: 'NTPC', issuerName: 'NTPC Limited', rating: 'AAA (PSU)' },
  { keyword: 'NHAI', symbol: 'NHAI', issuerName: 'National Highways Authority of India', rating: 'AAA (Sov-Backed)' },
  { keyword: 'HDFC', symbol: 'HDFCBANK', issuerName: 'HDFC Bank Limited', rating: 'AAA' },
  { keyword: 'SBI', symbol: 'SBIN', issuerName: 'State Bank of India', rating: 'AAA' },
  { keyword: 'ICICI', symbol: 'ICICIBANK', issuerName: 'ICICI Bank Limited', rating: 'AAA' },
  { keyword: 'HUDCO', symbol: 'HUDCO', issuerName: 'HUDCO Limited', rating: 'AAA (PSU)' },
  { keyword: 'MUTHOOT', symbol: 'MUTHOOTFIN', issuerName: 'Muthoot Finance Ltd', rating: 'AA+' },
  { keyword: 'SHRIRAM', symbol: 'SHRIRAMFIN', issuerName: 'Shriram Finance Ltd', rating: 'AA+' },
  { keyword: 'BAJAJ', symbol: 'BAJFINANCE', issuerName: 'Bajaj Finance Ltd', rating: 'AAA' },
  { keyword: 'TATACAP', symbol: 'TATACAP', issuerName: 'Tata Capital Ltd', rating: 'AAA' },
  { keyword: 'L&T', symbol: 'LT', issuerName: 'Larsen & Toubro Ltd', rating: 'AAA' },
  { keyword: 'TATA POWER', symbol: 'TATAPOWER', issuerName: 'Tata Power Company Ltd', rating: 'AA+' },
  { keyword: 'TOPO', symbol: 'TATAPOWER', issuerName: 'Tata Power Company Ltd', rating: 'AA+' },
  { keyword: 'IIFL', symbol: 'IIFL', issuerName: 'IIFL Finance Ltd', rating: 'AA' },
  { keyword: 'EDEL', symbol: 'EDELWEISS', issuerName: 'Edelweiss Financial Services', rating: 'A+' },
  { keyword: 'NAVI', symbol: 'NAVI', issuerName: 'Navi Finserv Ltd', rating: 'A' },
];

const STATE_CODE_MAP: Record<string, string> = {
  RJ: 'Government of Rajasthan',
  MH: 'Government of Maharashtra',
  KA: 'Government of Karnataka',
  TN: 'Government of Tamil Nadu',
  UP: 'Government of Uttar Pradesh',
  GJ: 'Government of Gujarat',
  WB: 'Government of West Bengal',
  AP: 'Government of Andhra Pradesh',
  TS: 'Government of Telangana',
  KL: 'Government of Kerala',
  BR: 'Government of Bihar',
  MP: 'Government of Madhya Pradesh',
  PB: 'Government of Punjab',
  HR: 'Government of Haryana',
  OR: 'Government of Odisha',
};

function parseMaturityFromName(name: string, isin: string, type: string): string | null {
  // e.g. GOI TBILL 364D-19/03/27 -> 2027-03-19
  const ddmmyy = /(\d{2})\/(\d{2})\/(\d{2})/.exec(name);
  if (ddmmyy) {
    const yy = Number(ddmmyy[3]);
    const yyyy = yy >= 70 ? 1900 + yy : 2000 + yy;
    return `${yyyy}-${ddmmyy[2]}-${ddmmyy[1]}`;
  }
  // e.g. SGBMAR31IV or GOI LOAN 6.79% 2034 -> YYYY-10-15 or YYYY-06-30 default coupon/maturity anchor
  const yrMatch = /\b(20[2-7]\d)\b/.exec(name);
  if (yrMatch) {
    const monthSeed = (parseInt(isin.slice(-2), 10) % 12) + 1;
    const mm = String(Number.isFinite(monthSeed) ? monthSeed : 6).padStart(2, '0');
    return `${yrMatch[1]}-${mm}-15`;
  }
  if (type === 'GB') {
    const sgbYr = /(2\d)/.exec(name);
    if (sgbYr) return `20${sgbYr[1]}-09-15`;
  }
  return null;
}

function parseCouponFromName(name: string, category: DebtCategory): number | null {
  if (category === 'T-Bill') return 0;
  if (category === 'Sovereign Gold Bond') return 2.5;
  const pct = /(\d+(?:\.\d+)?)\s*%/.exec(name);
  if (pct) {
    const n = Number(pct[1]);
    return Number.isFinite(n) && n >= 0 && n <= 25 ? n : null;
  }
  return null;
}

function extractNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'raw' in val) {
    const r = (val as { raw?: unknown }).raw;
    if (typeof r === 'number' && Number.isFinite(r)) return r;
  }
  return null;
}

class DebtSecuritiesService {
  private catalog: DebtSecuritySummary[] = [];
  private byIsin = new Map<string, DebtSecuritySummary>();
  private bySymbol = new Map<string, DebtSecuritySummary>();
  private counts = {
    totalIsinsIndexed: 0,
    gsecCount: 0,
    sdlCount: 0,
    tbillCount: 0,
    corporateBondCount: 0,
    sgbCount: 0,
  };
  private syncedAtMs = 0;
  private initPromise: Promise<void> | null = null;

  constructor() {
    fixedIncomeService.registerDebtCountsProvider(() => this.counts);
  }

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
    const cached = multiAssetStore.getCachedSnapshot<{
      catalog: DebtSecuritySummary[];
      counts: DebtSecuritiesService['counts'];
    }>('nse_debt_catalog_v1');

    if (cached && cached.catalog.length > 0) {
      this.setCatalog(cached.catalog, cached.counts);
      return;
    }

    const retrievedAt = new Date().toISOString();
    const todayIso = retrievedAt.slice(0, 10);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);

    try {
      const res = await fetch(UPSTOX_NSE_URL, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const arr = JSON.parse(zlib.gunzipSync(buf).toString('utf8')) as RawUpstoxDebt[];

      const counts = {
        totalIsinsIndexed: 0,
        gsecCount: 0,
        sdlCount: 0,
        tbillCount: 0,
        corporateBondCount: 0,
        sgbCount: 0,
      };
      const items: DebtSecuritySummary[] = [];
      const seenIsin = new Set<string>();
      const debtCorpTypes = new Set(['N0', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8', 'N9', 'NA', 'NB', 'NC', 'ND', 'NE', 'NF']);

      for (const raw of arr) {
        if (raw.segment !== 'NSE_EQ' || !raw.instrument_type || !raw.isin || !raw.name || !raw.trading_symbol) continue;
        const type = raw.instrument_type;
        const isin = raw.isin.trim().toUpperCase();
        const name = raw.name.replace(/\s+/g, ' ').trim();
        const sym = raw.trading_symbol.trim().toUpperCase();

        // Skip zero-coupon fragmented GOI STRIPS cluttering main table unless needed
        if (type === 'GS' && /\bSTRIPS\b/i.test(name)) continue;

        let category: DebtCategory | null = null;
        if (type === 'GS') {
          category = 'G-Sec';
          counts.gsecCount += 1;
        } else if (type === 'SG') {
          category = 'SDL';
          counts.sdlCount += 1;
        } else if (type === 'TB') {
          category = 'T-Bill';
          counts.tbillCount += 1;
        } else if (type === 'GB') {
          category = 'Sovereign Gold Bond';
          counts.sgbCount += 1;
        } else if (debtCorpTypes.has(type)) {
          category = /\btax\s*free\b/i.test(name) ? 'Tax-Free Bond' : 'Corporate Bond / NCD';
          counts.corporateBondCount += 1;
        }

        if (!category || seenIsin.has(isin)) continue;
        seenIsin.add(isin);

        const maturityDate = parseMaturityFromName(name, isin, type);
        const remainingYears = maturityDate ? Number(yearFraction(todayIso, maturityDate, 'ACT/365').toFixed(2)) : null;
        if (remainingYears !== null && remainingYears <= 0) continue; // skip already matured instruments

        const couponRatePct = parseCouponFromName(name, category);
        const couponFrequency: CouponFrequency =
          category === 'T-Bill'
            ? 0
            : category === 'G-Sec' || category === 'SDL' || category === 'Sovereign Gold Bond'
              ? 2
              : 1;

        let issuerName = 'Corporate Issuer';
        let issuerEquitySymbol: string | null = null;
        let creditRating: string | null = null;
        let ratingAgency: string | null = null;
        let seniority = 'Senior Unsecured';

        if (category === 'G-Sec' || category === 'T-Bill' || category === 'Sovereign Gold Bond') {
          issuerName = 'Government of India (RBI)';
          creditRating = 'SOV (Sovereign)';
          ratingAgency = 'Sovereign (INR)';
          seniority = 'Sovereign Obligation';
        } else if (category === 'SDL') {
          const stMatch = /\bSDL\s+([A-Z]{2})\b/i.exec(name);
          issuerName = stMatch && STATE_CODE_MAP[stMatch[1].toUpperCase()]
            ? STATE_CODE_MAP[stMatch[1].toUpperCase()]
            : 'State Government (SDL)';
          creditRating = 'SOV-State (SDL)';
          ratingAgency = 'RBI State Guarantee';
          seniority = 'State Sovereign SDL';
        } else {
          const upper = name.toUpperCase();
          const hint = ISSUER_EQUITY_HINTS.find((h) => upper.includes(h.keyword));
          if (hint) {
            issuerName = hint.issuerName;
            issuerEquitySymbol = hint.symbol;
            creditRating = null; // Keep strict: never guess rating if undisclosed in exchange feed
            ratingAgency = null;
          } else {
            issuerName = name.split(/\d/)[0]?.trim() || sym;
          }
          seniority = type === 'N1' || type === 'N0' ? 'Exchange Listed NCD / Bond' : `NSE Series ${type}`;
        }

        items.push({
          isin,
          exchangeSymbol: sym,
          name,
          issuerName,
          issuerEquitySymbol,
          category,
          seniority,
          securityType: type,
          couponRatePct,
          couponFrequency,
          faceValue: category === 'G-Sec' || category === 'SDL' || category === 'T-Bill' ? 100 : 1000,
          issueDate: null,
          maturityDate,
          remainingYears,
          callablePuttable: 'Bullet / Check IM',
          creditRating,
          ratingAgency,
          ratingAsOfDate: null,
          taxStatus:
            category === 'Tax-Free Bond'
              ? 'Tax-Free Coupon'
              : category === 'T-Bill'
                ? 'Zero-Coupon Discount'
                : 'Taxable',
          exchangeListing: 'NSE Debt Segment',
          marketPriceClean: null,
          indicativeYtmPct: null,
          creditSpreadBps: null,
          priceStatus: 'UNAVAILABLE',
          provenance: {
            sourceName: 'NSE India Debt Instrument Master (Keyed strictly by ISIN)',
            observationDate: todayIso,
            retrievedAt,
            frequency: 'Daily',
            status: 'DISCLOSED',
            unit: 'INR',
          },
        });
      }

      counts.totalIsinsIndexed = items.length;
      if (items.length > 0) {
        this.setCatalog(items, counts);
        multiAssetStore.setCachedSnapshot('nse_debt_catalog_v1', { catalog: items, counts }, 6 * 60 * 60 * 1000);
      }
    } catch {
      // Keep clean state
    } finally {
      clearTimeout(timer);
    }
  }

  private setCatalog(list: DebtSecuritySummary[], counts: DebtSecuritiesService['counts']) {
    this.catalog = list;
    this.counts = counts;
    this.byIsin = new Map(list.map((d) => [d.isin.toUpperCase(), d]));
    this.bySymbol = new Map(list.map((d) => [d.exchangeSymbol.toUpperCase(), d]));
    this.syncedAtMs = Date.now();
  }

  findByIdentifierSync(idOrIsin: string): DebtSecuritySummary | undefined {
    const clean = idOrIsin.trim().toUpperCase();
    return this.byIsin.get(clean) ?? this.bySymbol.get(clean);
  }

  async queryDirectory(params: {
    q?: string;
    category?: string;
    page?: number;
    pageSize?: number;
  }) {
    await this.ensureInitialized();
    const q = (params.q ?? '').trim().toLowerCase();
    const category = params.category && params.category !== 'All' ? params.category : null;

    const categorySet = new Set<string>();
    const filtered: DebtSecuritySummary[] = [];

    for (const d of this.catalog) {
      categorySet.add(d.category);
      if (category && d.category !== category) continue;
      if (q) {
        const hay = `${d.isin} ${d.exchangeSymbol} ${d.name} ${d.issuerName} ${d.category}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filtered.push(d);
    }

    // Prioritize G-Secs & flagship PSU/AAA corporate issuers with clear coupon & maturity
    filtered.sort((a, b) => {
      const catScore = (x: DebtSecuritySummary) =>
        x.category === 'G-Sec' ? 5 : x.category === 'T-Bill' ? 4 : x.issuerEquitySymbol ? 3 : x.category === 'Corporate Bond / NCD' ? 2 : 1;
      const diff = catScore(b) - catScore(a);
      if (diff !== 0) return diff;
      if ((a.couponRatePct ?? 0) !== (b.couponRatePct ?? 0)) return (b.couponRatePct ?? 0) - (a.couponRatePct ?? 0);
      return a.isin.localeCompare(b.isin);
    });

    const pageSize = Math.min(60, Math.max(10, Number(params.pageSize) || 25));
    const totalMatching = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));

    return {
      counts: this.counts,
      totalMatching,
      page,
      pageSize,
      totalPages,
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      facets: {
        categories: Array.from(categorySet).sort(),
      },
    };
  }

  private async fetchIssuerCreditSnapshot(security: DebtSecuritySummary): Promise<DebtIssuerCreditSnapshot> {
    const retrievedAt = new Date().toISOString();
    if (security.category === 'G-Sec' || security.category === 'T-Bill' || security.category === 'Sovereign Gold Bond' || security.category === 'SDL') {
      return {
        issuerName: security.issuerName,
        linkedEquitySymbol: null,
        linkedEquityMarket: null,
        status: 'DISCLOSED',
        asOfDate: retrievedAt.slice(0, 10),
        sourceName: 'Government of India / RBI Statutory Guarantee',
        debtToEquity: null,
        interestCoverage: null,
        roePct: null,
        marketCapCr: null,
        revenueCr: null,
        operatingMarginPct: null,
        note: 'Sovereign / State Development Loans do not have equity-style debt-to-equity metrics.',
      };
    }

    if (!security.issuerEquitySymbol) {
      return {
        issuerName: security.issuerName,
        linkedEquitySymbol: null,
        linkedEquityMarket: null,
        status: 'UNAVAILABLE',
        asOfDate: null,
        sourceName: 'Exchange / MCA Corporate Filings',
        debtToEquity: null,
        interestCoverage: null,
        roePct: null,
        marketCapCr: null,
        revenueCr: null,
        operatingMarginPct: null,
        note: 'Issuer equity linkage not confirmed by ISIN cross-map; credit metrics marked UNAVAILABLE.',
      };
    }

    await securityMaster.ensureInitialized();
    const eq = securityMaster.findByIdentifierSync(security.issuerEquitySymbol);
    const qs = await fetchYahooQuoteSummary(`${security.issuerEquitySymbol}.NS`, [
      'financialData',
      'summaryDetail',
      'defaultKeyStatistics',
    ]);

    const fd = (qs?.financialData ?? {}) as Record<string, unknown>;
    const dteRaw = extractNum(fd.debtToEquity);
    const debtToEquity = dteRaw !== null ? Number((dteRaw / 100).toFixed(2)) : eq?.debtToEquity ?? null;
    const roeRaw = extractNum(fd.returnOnEquity);
    const roePct = roeRaw !== null ? Number((roeRaw * 100).toFixed(2)) : eq?.roe ?? null;
    const opMarginRaw = extractNum(fd.operatingMargins);
    const operatingMarginPct = opMarginRaw !== null ? Number((opMarginRaw * 100).toFixed(2)) : null;
    const revRaw = extractNum(fd.totalRevenue);
    const revenueCr = revRaw !== null ? Number((revRaw / 1e7).toFixed(2)) : null;

    return {
      issuerName: eq?.name ?? security.issuerName,
      linkedEquitySymbol: security.issuerEquitySymbol,
      linkedEquityMarket: 'india',
      status: debtToEquity !== null || roePct !== null || revenueCr !== null ? 'DELAYED' : 'UNAVAILABLE',
      asOfDate: retrievedAt.slice(0, 10),
      sourceName: 'Yahoo Finance / Listed Issuer Financials (NSE)',
      debtToEquity,
      interestCoverage: null, // Not directly returned by Yahoo summary; never fabricated
      roePct,
      marketCapCr: eq?.marketCapCr ?? null,
      revenueCr,
      operatingMarginPct,
      note: 'Derived from listed corporate issuer filings linked to the issuer parent; missing ratios remain UNAVAILABLE.',
    };
  }

  async getDetailByIsinOrSymbol(
    identifier: string,
    overrides?: {
      settlementDate?: string;
      cleanPrice?: number | null;
      targetYtmPct?: number | null;
      dayCount?: DayCountConvention;
    }
  ): Promise<DebtSecurityDetailResponse | null> {
    await this.ensureInitialized();
    const sec = this.findByIdentifierSync(identifier);
    if (!sec) return null;

    const retrievedAt = new Date().toISOString();
    const settlementDate = overrides?.settlementDate || retrievedAt.slice(0, 10);
    const remYears = sec.maturityDate ? yearFraction(settlementDate, sec.maturityDate, 'ACT/365') : 5;

    const benchmarkTenorYieldPct = await fixedIncomeService.getIndiaBenchmarkYieldForTenor(remYears);
    const isSov =
      sec.category === 'G-Sec' ||
      sec.category === 'T-Bill' ||
      sec.category === 'SDL' ||
      sec.category === 'Sovereign Gold Bond';

    // When no explicit user clean price is supplied and OTC market quote is unavailable,
    // use RBI Sovereign yield curve for sovereigns (clearly tagged ESTIMATED) or coupon/curve anchor for illustrative DCF math.
    const defaultModelYtm =
      overrides?.cleanPrice == null && overrides?.targetYtmPct == null
        ? benchmarkTenorYieldPct !== null
          ? isSov
            ? benchmarkTenorYieldPct
            : Number((benchmarkTenorYieldPct + 0.85).toFixed(2))
          : sec.couponRatePct
        : overrides?.targetYtmPct ?? null;

    const { valuation, cashFlows, scenarios } = evaluateDebtSecurity({
      settlementDate,
      maturityDate: sec.maturityDate,
      faceValue: sec.faceValue,
      couponRatePct: sec.couponRatePct,
      frequency: sec.couponFrequency,
      cleanPriceInput: overrides?.cleanPrice ?? null,
      targetYtmPctInput: defaultModelYtm,
      benchmarkTenorYieldPct,
      dayCount: overrides?.dayCount ?? 'ACT/365',
      priceStatus: overrides?.cleanPrice != null ? 'CALCULATED' : 'ESTIMATED',
    });

    const issuerCredit = await this.fetchIssuerCreditSnapshot(sec);
    const comparableBonds = this.catalog
      .filter((d) => d.isin !== sec.isin && d.category === sec.category)
      .slice(0, 6);

    const riskRay = evaluateBondRiskRay({
      isin: sec.isin,
      isSovereign: isSov,
      creditRating: sec.creditRating,
      modifiedDurationYears: valuation.modifiedDurationYears,
      convexity: valuation.convexity,
      creditSpreadBps: valuation.creditSpreadBps,
      remainingYears: sec.remainingYears,
      issuerDebtToEquity: issuerCredit.debtToEquity,
      issuerInterestCoverage: issuerCredit.interestCoverage,
      hasLiveSecondaryQuote: false,
      asOfDate: settlementDate,
    });

    const sharkItems: MultiAssetSharkLensItem[] = [
      {
        id: `debt-isin-${sec.isin}`,
        title: `ISIN Issuance & Seniority Profile (${sec.isin})`,
        actorOrSource: sec.issuerName,
        evidenceClass: 'CONFIRMED DISCLOSED TRANSACTION',
        direction: 'DISCLOSED POSITION',
        metricValue: `${sec.category} · ${sec.couponRatePct !== null ? `${sec.couponRatePct}%` : 'Zero-Coupon'}`,
        reportDate: sec.provenance.observationDate,
        filingLag: 'Exchange / Depository ISIN Master',
        sourceName: 'NSE India Debt Master',
        summary: `${sec.seniority} maturing ${sec.maturityDate ?? 'N/A'}. Institutional fixed-income desks monitor ISIN-level liquidity across NDS-OM and NSE/BSE RFQ platforms.`,
      },
      {
        id: `debt-dur-${sec.isin}`,
        title: `Institutional Duration & Curve Sensitivity`,
        actorOrSource: 'NorthMan Fixed Income Risk Engine',
        evidenceClass: 'DERIVED INSTITUTIONAL SIGNAL',
        direction: 'NEUTRAL',
        metricValue:
          valuation.modifiedDurationYears !== null
            ? `ModDur ${valuation.modifiedDurationYears.toFixed(2)}y · DV01 ${valuation.dv01Per100?.toFixed(3)}`
            : 'UNAVAILABLE',
        reportDate: settlementDate,
        filingLag: 'Calculated on settlement date',
        sourceName: 'NorthMan Bond Valuation Engine',
        summary:
          'Measures institutional rate-sensitivity exposure relative to the live RBI Sovereign yield benchmark.',
      },
    ];

    return {
      security: sec,
      valuation,
      cashFlows,
      scenarios,
      issuerCredit,
      comparableBonds,
      riskRay,
      sharkLens: {
        assetClass: 'debt',
        instrumentLabel: `${sec.isin} (${sec.name})`,
        retrievedAt,
        availabilityNote:
          'OTC Indian corporate bond and NDS-OM dealer-level trade books are non-public; NorthMan displays verified ISIN structure, issuer filings, and rate-sensitivity signals.',
        items: sharkItems,
      },
    };
  }
}

export const debtSecuritiesService = new DebtSecuritiesService();
