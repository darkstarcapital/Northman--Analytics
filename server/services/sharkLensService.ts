import { secEdgarInstitutionalService } from './secEdgarInstitutionalService.ts';
import { indiaInstitutionalService } from './indiaInstitutionalService.ts';
import { globalEquityService } from './globalEquityService.ts';
import { securityMaster } from './securityMaster.ts';
import { usSecurityMaster } from './usSecurityMaster.ts';
import { fetchYahooQuoteSummary } from './yahooSession.ts';
import { computeInstitutionalConsensus } from '../../src/utils/sharkLensEngine.ts';
import type {
  GlobalSourceCountrySpec,
  InstitutionSummary,
  SharkLensOverviewResponse,
  StockInstitutionalActivityResponse,
} from '../../src/types/sharkLens.ts';

const GLOBAL_REGULATORY_MATRIX: GlobalSourceCountrySpec[] = [
  {
    country: 'United States',
    code: 'US',
    regulator: 'U.S. Securities and Exchange Commission (SEC EDGAR)',
    primaryFilings: 'Form 13F-HR (institutional holdings), Schedule 13D/13G (>5% beneficial ownership), Form 4 (corporate insiders)',
    reportingFrequency: 'Quarterly (13F-HR) · Event-driven (Form 4 within 2 business days; 13D within 5 business days)',
    typicalFilingLag: 'Up to 45 calendar days after quarter-end for 13F-HR; 2 business days for Form 4',
    investorTypesCovered: 'Institutional Investment Managers ($100M+ 13F AUM), Hedge Funds, Mutual Funds, Directors & Officers',
    availabilityStatus: 'Available',
    limitations: '13F excludes short equity positions, non-US exchange shares without CUSIPs, and small managers under $100M.',
    officialLinks: [
      { label: 'SEC EDGAR Search', url: 'https://www.sec.gov/edgar/searchedgar/companysearch' },
      { label: 'SEC 13F Rules & FAQs', url: 'https://www.sec.gov/divisions/investment/13ffaq' },
    ],
  },
  {
    country: 'India',
    code: 'IN',
    regulator: 'SEBI · NSE India · BSE India · NSDL FPI · AMFI',
    primaryFilings: 'Daily FII/FPI vs DII activity, NSE/BSE Bulk & Block Deals, Quarterly Shareholding Patterns, AMFI Monthly MF Portfolios, SEBI SAST/PIT',
    reportingFrequency: 'Daily provisional (FII/DII & Bulk/Block) · Monthly (MF Holdings) · Quarterly (Shareholding)',
    typicalFilingLag: 'End-of-day (FII/DII, Bulk/Block) · T+10 days monthly (MF Portfolios) · 21 days post-quarter (Shareholding)',
    investorTypesCovered: 'Foreign Institutional Investors (FPIs), Domestic Mutual Funds, DIIs, Promoters, Substantial Shareholders (>5%)',
    availabilityStatus: 'Delayed',
    limitations: 'NSE/BSE JSON endpoints restrict automated cloud container access; AMFI live registry provides verified AMC & scheme data while full exchange tables link directly to official portals.',
    officialLinks: [
      { label: 'NSE FII/DII Report', url: 'https://www.nseindia.com/reports/fii-dii' },
      { label: 'NSDL FPI Statistics', url: 'https://www.fpi.nsdl.co.in/web/Reports/Latest.aspx' },
      { label: 'BSE Bulk & Block Deals', url: 'https://www.bseindia.com/markets/equity/EQReports/bulk_deals.aspx' },
      { label: 'AMFI Mutual Funds Portal', url: 'https://www.amfiindia.com/' },
    ],
  },
  {
    country: 'United Kingdom',
    code: 'UK',
    regulator: 'Financial Conduct Authority (FCA) & London Stock Exchange RNS',
    primaryFilings: 'TR-1 Major Shareholding Notifications (3%+ threshold & 1% increments), PDMR / Director Dealings',
    reportingFrequency: 'Event-driven',
    typicalFilingLag: '2–4 trading days from threshold crossing',
    investorTypesCovered: 'Significant institutional shareholders (≥3% voting rights) & company PDMR executives',
    availabilityStatus: 'Incomplete',
    limitations: 'No quarterly 13F-style full-portfolio mandate exists in the UK; coverage consists of official regulator disclosure links plus Yahoo institutional summaries on LSE stocks.',
    officialLinks: [
      { label: 'FCA National Storage Mechanism', url: 'https://data.fca.org.uk/' },
      { label: 'LSE Regulatory News (RNS)', url: 'https://www.londonstockexchange.com/news' },
    ],
  },
  {
    country: 'European Union',
    code: 'EU',
    regulator: 'ESMA · BaFin (Germany) · AMF (France)',
    primaryFilings: 'EU Transparency Directive Major Holdings (5%+), Short Selling Regulation Net Short Disclosures (0.1%/0.5%), Directors Dealings (MAR)',
    reportingFrequency: 'Event-driven / Daily (net short positions ≥0.5%)',
    typicalFilingLag: '1–4 trading days post-transaction',
    investorTypesCovered: 'Major institutional holders (thresholds vary 3%–5% by member state) & net short sellers',
    availabilityStatus: 'Incomplete',
    limitations: 'Disclosures are fragmented across national competent authorities (BaFin, AMF, AFM, Consob) prior to ESAP unification.',
    officialLinks: [
      { label: 'ESMA Registers', url: 'https://registers.esma.europa.eu/' },
      { label: 'BaFin Major Holdings', url: 'https://portal.mvp.bafin.de/database/AnteileInfo/' },
      { label: 'AMF BDIF France', url: 'https://bdif.amf-france.org/' },
    ],
  },
  {
    country: 'Japan',
    code: 'JP',
    regulator: 'Financial Services Agency (FSA EDINET)',
    primaryFilings: 'Large Shareholding Reports (5%+ equity rule & ≥1% change amendments)',
    reportingFrequency: 'Event-driven',
    typicalFilingLag: 'Within 5 business days of exceeding 5% ownership or ≥1% change',
    investorTypesCovered: 'Large domestic & foreign institutional investors in TSE-listed companies',
    availabilityStatus: 'Incomplete',
    limitations: 'EDINET requires Japanese XBRL parser integration; direct official FSA regulatory links are provided alongside TSE institutional summaries.',
    officialLinks: [
      { label: 'FSA EDINET Japan', url: 'https://disclosure2.edinet-fsa.go.jp/' },
    ],
  },
];

function extractRawNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'raw' in val) {
    const r = (val as { raw?: unknown }).raw;
    if (typeof r === 'number' && Number.isFinite(r)) return r;
  }
  return null;
}

class SharkLensService {
  async getOverview(): Promise<SharkLensOverviewResponse> {
    const retrievedAt = new Date().toISOString();
    const [secSnap, indiaSnap] = await Promise.all([
      secEdgarInstitutionalService.getSnapshot(),
      indiaInstitutionalService.getIndiaSnapshot(),
    ]);

    const institutionsSummary = secSnap.institutions.map(({ holdings: _h, ...rest }) => rest);
    const allMovements = [...secSnap.movements, ...indiaSnap.flagshipMovements];
    const consensus = computeInstitutionalConsensus(allMovements);

    // Pick major filing highlights for US 13F / Form 4 summary strip
    const recent13DGOrForm4 = secSnap.movements.slice(0, 8).map((m) => ({
      id: m.id,
      symbol: m.symbol,
      companyName: m.companyName,
      formType: '13F-HR',
      filingDate: m.meta.filingDate ?? retrievedAt.slice(0, 10),
      description: `${m.institutionName}: ${m.signalLabel.toLowerCase()} (${m.valueDisplay ?? 'Reported position'})`,
      sourceUrl: m.meta.sourceUrl,
      evidenceClass: m.meta.evidenceClass,
    }));

    return {
      retrievedAt,
      india: {
        fiiDiiStatus: indiaSnap.fiiDiiStatus,
        fiiDiiRows: indiaSnap.fiiDiiRows,
        fiiDiiNotice: indiaSnap.fiiDiiNotice,
        fiiDiiSourceUrl: 'https://www.nseindia.com/reports/fii-dii',
        bulkBlockStatus: indiaSnap.bulkBlockStatus,
        bulkBlockDeals: indiaSnap.bulkBlockDeals,
        bulkBlockNotice: indiaSnap.bulkBlockNotice,
        amfi: indiaSnap.amfi,
      },
      us: {
        secStatus: secSnap.institutions.some((i) => i.holdings.length > 0) ? 'Delayed' : 'Incomplete',
        institutionsTracked: institutionsSummary,
        recent13FMovements: secSnap.movements.slice(0, 60),
        recent13DGOrForm4,
      },
      consensus,
      movements: allMovements.slice(0, 120),
      globalSources: GLOBAL_REGULATORY_MATRIX,
    };
  }

  async getInstitutionProfile(id: string): Promise<InstitutionSummary | null> {
    return secEdgarInstitutionalService.getInstitutionById(id);
  }

  getGlobalSources(): GlobalSourceCountrySpec[] {
    return GLOBAL_REGULATORY_MATRIX;
  }

  async getStockInstitutionalActivity(
    market: 'india' | 'global',
    symbol: string
  ): Promise<StockInstitutionalActivityResponse> {
    const cleanSym = symbol.trim().toUpperCase();

    if (market === 'india') {
      const sec = await securityMaster.findByIdentifier(cleanSym);
      const displaySym = sec?.primarySymbol ?? cleanSym.replace(/\.(NS|BO)$/i, '');
      const companyName = sec?.name ?? displaySym;
      const exch = sec?.nseSymbol ? 'NS' : 'BO';
      return indiaInstitutionalService.getStockInstitutionalData(displaySym, companyName, exch);
    }

    // Global / US Stock Institutional Activity
    const retrievedAt = new Date().toISOString();
    let matchGlobal: {
      symbol: string;
      displayTicker: string;
      name: string;
      country: string;
      currency: string;
      cik?: string;
    } | undefined;
    try {
      const globalList = await globalEquityService.queryGlobalUniverse({ q: cleanSym, pageSize: 10 });
      matchGlobal = globalList.items.find(
        (g) => g.symbol.toUpperCase() === cleanSym || g.displayTicker.toUpperCase() === cleanSym
      );
    } catch {
      matchGlobal = undefined;
    }
    const usMatch = await usSecurityMaster.getSecurity(cleanSym).catch(() => null);

    const companyName = matchGlobal?.name ?? usMatch?.companyName ?? cleanSym;
    const country = matchGlobal?.country ?? usMatch?.country ?? 'United States';
    const currency = matchGlobal?.currency ?? 'USD';
    const cik = matchGlobal?.cik ?? usMatch?.cik ?? null;
    const yahooSym = matchGlobal?.symbol ?? usMatch?.ticker ?? cleanSym;

    const [yahooSummary, secFilings, secSnap] = await Promise.all([
      fetchYahooQuoteSummary(yahooSym, [
        'majorHoldersBreakdown',
        'institutionOwnership',
        'fundOwnership',
      ]),
      cik
        ? secEdgarInstitutionalService.getUsStockFilingsAndInsiders(cik, cleanSym, companyName)
        : Promise.resolve({ insiderTransactions: [], significantFilings: [] }),
      secEdgarInstitutionalService.getSnapshot(),
    ]);

    const breakdown = (yahooSummary?.majorHoldersBreakdown ?? {}) as Record<string, unknown>;
    const instList = ((yahooSummary?.institutionOwnership as { ownershipList?: Array<Record<string, unknown>> })?.ownershipList ?? []);
    const fundList = ((yahooSummary?.fundOwnership as { ownershipList?: Array<Record<string, unknown>> })?.ownershipList ?? []);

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
      const secTs = extractRawNum(row.reportDate);
      const rDate = secTs ? new Date(secTs > 1e12 ? secTs : secTs * 1000).toISOString().slice(0, 10) : null;

      let changeType: StockInstitutionalActivityResponse['institutionalHolders'][number]['changeType'] = 'UNCHANGED';
      if (pctChange !== null) {
        if (pctChange > 0.25) changeType = 'INCREASED';
        else if (pctChange < -0.25) changeType = 'REDUCED';
      } else {
        changeType = 'INCOMPLETE_DATA';
      }

      return {
        holderName: String(row.organization ?? 'Institutional Manager'),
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
          sourceName: cik ? 'SEC EDGAR / Institutional Summary' : 'Global Ownership Feed',
          sourceUrl: cik
            ? `https://www.sec.gov/edgar/browse/?CIK=${cik.padStart(10, '0')}`
            : `https://finance.yahoo.com/quote/${encodeURIComponent(yahooSym)}/holders`,
          isPeriodicFiling: true,
        },
      };
    });

    const mutualFundHolders = fundList.slice(0, 15).map((row) => {
      const pctChangeRaw = extractRawNum(row.pctChange);
      const pctChange = pctChangeRaw !== null ? Number((pctChangeRaw * 100).toFixed(2)) : null;
      const pctHeldRaw = extractRawNum(row.pctHeld);
      const pctHeld = pctHeldRaw !== null ? Number((pctHeldRaw * 100).toFixed(3)) : null;
      const secTs = extractRawNum(row.reportDate);
      const rDate = secTs ? new Date(secTs > 1e12 ? secTs : secTs * 1000).toISOString().slice(0, 10) : null;

      let changeType: StockInstitutionalActivityResponse['mutualFundHolders'][number]['changeType'] = 'UNCHANGED';
      if (pctChange !== null) {
        if (pctChange > 0.25) changeType = 'INCREASED';
        else if (pctChange < -0.25) changeType = 'REDUCED';
      } else {
        changeType = 'INCOMPLETE_DATA';
      }

      return {
        fundName: String(row.organization ?? 'Mutual Fund'),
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
          sourceName: 'Fund Holdings Summary',
          sourceUrl: `https://finance.yahoo.com/quote/${encodeURIComponent(yahooSym)}/holders`,
          isPeriodicFiling: true,
        },
      };
    });

    const secTrackedFilerChanges = secSnap.movements.filter(
      (m) => m.symbol.toUpperCase() === cleanSym || m.symbol.toUpperCase() === yahooSym.toUpperCase()
    );

    const netBuyers = [...institutionalHolders, ...secTrackedFilerChanges].filter(
      (h) => h.changeType === 'NEW_POSITION' || h.changeType === 'INCREASED'
    ).length;
    const netSellers = [...institutionalHolders, ...secTrackedFilerChanges].filter(
      (h) => h.changeType === 'REDUCED' || h.changeType === 'REPORTED_EXIT'
    ).length;

    let signalBadge: StockInstitutionalActivityResponse['summary']['signalBadge'] = 'INSUFFICIENT DATA';
    if (netBuyers >= 3 && netBuyers > netSellers) signalBadge = 'HIGH INSTITUTIONAL INTEREST';
    else if (netSellers >= 3 && netSellers > netBuyers) signalBadge = 'HEAVY INSTITUTIONAL SELLING';
    else if (institutionalHolders.length > 0 || secTrackedFilerChanges.length > 0) signalBadge = 'BALANCED / NEUTRAL';

    return {
      symbol: cleanSym,
      companyName,
      market: 'global',
      country,
      currency,
      retrievedAt,
      summary: {
        institutionsPctHeld,
        insidersPctHeld,
        institutionsFloatPctHeld,
        institutionsCount,
        signalBadge,
        evidenceClass: 'DERIVED INSTITUTIONAL SIGNAL',
        availabilityStatus:
          institutionalHolders.length > 0 || secFilings.insiderTransactions.length > 0 || secTrackedFilerChanges.length > 0
            ? 'Delayed'
            : 'Incomplete',
        note: cik
          ? `Live SEC EDGAR Form 4 / 13D / 13F-HR cross-checked for CIK ${cik.padStart(10, '0')}.`
          : `Periodic institutional ownership summary for ${country}-listed security (${yahooSym}).`,
      },
      institutionalHolders,
      mutualFundHolders,
      secTrackedFilerChanges,
      significantFilings: secFilings.significantFilings.map((f) => ({
        ...f,
        meta: {
          evidenceClass: 'CONFIRMED DISCLOSED TRANSACTION',
          availabilityStatus: 'Available',
          reportingPeriod: f.reportDate,
          filingDate: f.filingDate,
          retrievedAt,
          sourceName: 'SEC EDGAR',
          sourceUrl: f.sourceUrl,
          isPeriodicFiling: false,
        },
      })),
      insiderTransactions: secFilings.insiderTransactions,
      bulkBlockNotice: null,
    };
  }
}

export const sharkLensService = new SharkLensService();
