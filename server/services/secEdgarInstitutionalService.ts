import fs from 'fs/promises';
import { XMLParser } from 'fast-xml-parser';
import { usSecurityMaster } from './usSecurityMaster.ts';
import { computeQuarterlyHoldingsDiff, type RawInfotableEntry } from '../../src/utils/sharkLensEngine.ts';
import type {
  CorporateInsiderTransaction,
  InstitutionSummary,
  InstitutionalMovementRecord,
  InvestorCategory,
} from '../../src/types/sharkLens.ts';

const SEC_USER_AGENT = 'NorthManAnalytics/1.0 contact@northmananalytics.com';
const SEC_DISK_CACHE_PATH = '/tmp/northman-shark-sec-cache-v2.json';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface TrackedInstitutionMeta {
  id: string;
  cik: string;
  name: string;
  country: string;
  investorCategory: InvestorCategory;
}

export const TRACKED_US_INSTITUTIONS: TrackedInstitutionMeta[] = [
  { id: 'berkshire-hathaway', cik: '0001067983', name: 'Berkshire Hathaway Inc.', country: 'United States', investorCategory: 'Institutional Manager' },
  { id: 'pershing-square', cik: '0001336528', name: 'Pershing Square Capital Management, L.P.', country: 'United States', investorCategory: 'Hedge Fund' },
  { id: 'appaloosa', cik: '0001656456', name: 'Appaloosa LP', country: 'United States', investorCategory: 'Hedge Fund' },
  { id: 'coatue', cik: '0001135730', name: 'Coatue Management LLC', country: 'United States', investorCategory: 'Hedge Fund' },
  { id: 'tiger-global', cik: '0001167483', name: 'Tiger Global Management LLC', country: 'United States', investorCategory: 'Hedge Fund' },
  { id: 'baupost', cik: '0001061768', name: 'Baupost Group LLC', country: 'United States', investorCategory: 'Hedge Fund' },
  { id: 'bridgewater', cik: '0001350694', name: 'Bridgewater Associates, LP', country: 'United States', investorCategory: 'Institutional Manager' },
  { id: 'scion', cik: '0001649339', name: 'Scion Asset Management, LLC', country: 'United States', investorCategory: 'Hedge Fund' },
];

const KNOWN_CUSIP_MAP: Record<string, { symbol: string; sector: string }> = {
  '037833100': { symbol: 'AAPL', sector: 'Technology' },
  '594918104': { symbol: 'MSFT', sector: 'Technology' },
  '67066G104': { symbol: 'NVDA', sector: 'Technology' },
  '023135106': { symbol: 'AMZN', sector: 'Consumer Discretionary' },
  '02079K305': { symbol: 'GOOGL', sector: 'Communication Services' },
  '02079K107': { symbol: 'GOOG', sector: 'Communication Services' },
  '30303M102': { symbol: 'META', sector: 'Communication Services' },
  '084670702': { symbol: 'BRK-B', sector: 'Financials' },
  '11135F101': { symbol: 'AVGO', sector: 'Technology' },
  '88160R101': { symbol: 'TSLA', sector: 'Consumer Discretionary' },
  '532457108': { symbol: 'LLY', sector: 'Healthcare' },
  '46625H100': { symbol: 'JPM', sector: 'Financials' },
  '92826C839': { symbol: 'V', sector: 'Financials' },
  '57636Q104': { symbol: 'MA', sector: 'Financials' },
  '931142103': { symbol: 'WMT', sector: 'Consumer Staples' },
  '91324P102': { symbol: 'UNH', sector: 'Healthcare' },
  '30231G102': { symbol: 'XOM', sector: 'Energy' },
  '68389X105': { symbol: 'ORCL', sector: 'Technology' },
  '22160K105': { symbol: 'COST', sector: 'Consumer Staples' },
  '64110L106': { symbol: 'NFLX', sector: 'Communication Services' },
  '79466L302': { symbol: 'CRM', sector: 'Technology' },
  '007903107': { symbol: 'AMD', sector: 'Technology' },
  '060505104': { symbol: 'BAC', sector: 'Financials' },
  '166764100': { symbol: 'CVX', sector: 'Energy' },
  '191216100': { symbol: 'KO', sector: 'Consumer Staples' },
  '025816109': { symbol: 'AXP', sector: 'Financials' },
  '674599105': { symbol: 'OXY', sector: 'Energy' },
  '500754106': { symbol: 'KHC', sector: 'Consumer Staples' },
  '615369105': { symbol: 'MCO', sector: 'Financials' },
  '171340102': { symbol: 'CB', sector: 'Financials' },
  '192446102': { symbol: 'CTSH', sector: 'Technology' },
  '90353T100': { symbol: 'UBER', sector: 'Industrials' },
  '169656105': { symbol: 'CMG', sector: 'Consumer Discretionary' },
  '43300A203': { symbol: 'HLT', sector: 'Consumer Discretionary' },
  '09857L108': { symbol: 'BKNG', sector: 'Consumer Discretionary' },
  '40412C101': { symbol: 'HCA', sector: 'Healthcare' },
  '01609W102': { symbol: 'BABA', sector: 'Consumer Discretionary' },
  '874039100': { symbol: 'TSM', sector: 'Technology' },
  'N07059210': { symbol: 'ASML', sector: 'Technology' },
  '670100205': { symbol: 'NVO', sector: 'Healthcare' },
  '78462F103': { symbol: 'SPY', sector: 'Broad Market ETF' },
  '46090E103': { symbol: 'QQQ', sector: 'Broad Market ETF' },
  '464287655': { symbol: 'IWM', sector: 'Broad Market ETF' },
  '81369Y803': { symbol: 'XLK', sector: 'Sector ETF' },
};

const KNOWN_ISSUER_PREFIXES: Array<{ prefix: string; symbol: string; sector: string }> = [
  { prefix: 'BANK OF AMER', symbol: 'BAC', sector: 'Financials' },
  { prefix: 'DELTA AIR LINES', symbol: 'DAL', sector: 'Industrials' },
  { prefix: 'DAVITA', symbol: 'DVA', sector: 'Healthcare' },
  { prefix: 'LENNAR', symbol: 'LEN', sector: 'Consumer Discretionary' },
  { prefix: 'KROGER', symbol: 'KR', sector: 'Consumer Staples' },
  { prefix: 'VERISIGN', symbol: 'VRSN', sector: 'Technology' },
  { prefix: 'NUCOR', symbol: 'NUE', sector: 'Materials' },
  { prefix: 'CAPITAL ONE', symbol: 'COF', sector: 'Financials' },
  { prefix: 'MACYS', symbol: 'M', sector: 'Consumer Discretionary' },
  { prefix: 'BROOKFIELD', symbol: 'BN', sector: 'Financials' },
  { prefix: 'RESTAURANT BRANDS', symbol: 'QSR', sector: 'Consumer Discretionary' },
  { prefix: 'MICRON', symbol: 'MU', sector: 'Technology' },
  { prefix: 'VISTRA', symbol: 'VST', sector: 'Utilities' },
  { prefix: 'LAM RESEARCH', symbol: 'LRCX', sector: 'Technology' },
  { prefix: 'BOEING', symbol: 'BA', sector: 'Industrials' },
  { prefix: 'NRG ENERGY', symbol: 'NRG', sector: 'Utilities' },
  { prefix: 'APPLIED MAT', symbol: 'AMAT', sector: 'Technology' },
  { prefix: 'BAIDU', symbol: 'BIDU', sector: 'Communication Services' },
  { prefix: 'AMERICAN AIRLINES', symbol: 'AAL', sector: 'Industrials' },
  { prefix: 'PG E', symbol: 'PCG', sector: 'Utilities' },
  { prefix: 'ENERGY TRANSFER', symbol: 'ET', sector: 'Energy' },
  { prefix: 'MPLX', symbol: 'MPLX', sector: 'Energy' },
  { prefix: 'HOWARD HUGHES', symbol: 'HHH', sector: 'Real Estate' },
  { prefix: 'HERC', symbol: 'HRI', sector: 'Industrials' },
  { prefix: 'SIRIUS', symbol: 'SIRI', sector: 'Communication Services' },
  { prefix: 'CHARTER COMM', symbol: 'CHTR', sector: 'Communication Services' },
  { prefix: 'LIBERTY', symbol: 'LBRDK', sector: 'Communication Services' },
  { prefix: 'DOMINOS PIZZA', symbol: 'DPZ', sector: 'Consumer Discretionary' },
  { prefix: 'POOL CORP', symbol: 'POOL', sector: 'Industrials' },
  { prefix: 'CONSTELLATION BRANDS', symbol: 'STZ', sector: 'Consumer Staples' },
  { prefix: 'ULTRAGENYX', symbol: 'RARE', sector: 'Healthcare' },
  { prefix: 'COREWEAVE', symbol: 'CRWV', sector: 'Technology' },
  { prefix: 'MODINE', symbol: 'MOD', sector: 'Industrials' },
  { prefix: 'SOLSTICE', symbol: 'SOLS', sector: 'Materials' },
  { prefix: 'MOLINA', symbol: 'MOH', sector: 'Healthcare' },
  { prefix: 'LULULEMON', symbol: 'LULU', sector: 'Consumer Discretionary' },
  { prefix: 'ESTEE LAUDER', symbol: 'EL', sector: 'Consumer Staples' },
  { prefix: 'UNITEDHEALTH', symbol: 'UNH', sector: 'Healthcare' },
  { prefix: 'AMAZON', symbol: 'AMZN', sector: 'Consumer Discretionary' },
  { prefix: 'ALPHABET', symbol: 'GOOGL', sector: 'Communication Services' },
  { prefix: 'APPLE', symbol: 'AAPL', sector: 'Technology' },
  { prefix: 'BERKSHIRE HATHAWAY', symbol: 'BRK-B', sector: 'Financials' },
  { prefix: 'TAIWAN SEMICONDUCTOR', symbol: 'TSM', sector: 'Technology' },
  { prefix: 'ADVANCED MICRO DEVICES', symbol: 'AMD', sector: 'Technology' },
  { prefix: 'ASML', symbol: 'ASML', sector: 'Technology' },
  { prefix: 'ALIBABA', symbol: 'BABA', sector: 'Consumer Discretionary' },
  { prefix: 'ISHARES', symbol: 'IWM', sector: 'Broad Market ETF' },
  { prefix: 'SPDR S P 500', symbol: 'SPY', sector: 'Broad Market ETF' },
  { prefix: 'INVESCO QQQ', symbol: 'QQQ', sector: 'Broad Market ETF' },
];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  trimValues: true,
});

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchSecJson<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': SEC_USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSecText(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': SEC_USER_AGENT,
        Accept: 'application/xml, text/xml, text/plain',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cleanIssuerName(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\b(INC|CORP|CORPORATION|LTD|LIMITED|CO|PLC|NV|SA|CLASS [ABC]|CL [ABC]|NEW|DEL|ADR|HLDG|HLDGS|COM|INTL|FINL|MANUFAC|MFG|SPA)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface SecSubmissionsRecent {
  accessionNumber?: string[];
  filingDate?: string[];
  reportDate?: string[];
  form?: string[];
  primaryDocument?: string[];
  primaryDocDescription?: string[];
}

interface CachedSecState {
  fetchedAt: number;
  institutions: InstitutionSummary[];
  movements: InstitutionalMovementRecord[];
}

class SecEdgarInstitutionalService {
  private cache: CachedSecState | null = null;
  private inflight: Promise<CachedSecState> | null = null;
  private issuerLookupMap = new Map<string, { symbol: string; sector: string }>();
  private stockFilingsCache = new Map<
    string,
    {
      fetchedAt: number;
      data: {
        insiderTransactions: CorporateInsiderTransaction[];
        significantFilings: Array<{
          form: string;
          filingDate: string;
          reportDate: string | null;
          description: string;
          sourceUrl: string;
        }>;
      };
    }
  >();

  private async ensureIssuerLookup() {
    if (this.issuerLookupMap.size > 0) return;
    try {
      const { items } = await usSecurityMaster.searchSecurities({ limit: 5000 });
      for (const sec of items) {
        const cleaned = cleanIssuerName(sec.companyName);
        if (cleaned.length >= 3 && !this.issuerLookupMap.has(cleaned)) {
          this.issuerLookupMap.set(cleaned, { symbol: sec.ticker, sector: sec.sector });
        }
      }
    } catch {
      // Fallback safely to KNOWN_CUSIP_MAP + KNOWN_ISSUER_PREFIXES
    }
  }

  private resolveIssuerSymbol(cusip: string, issuerName: string): { symbol: string; sector: string } {
    const cusipMatch = KNOWN_CUSIP_MAP[cusip.trim().toUpperCase()];
    if (cusipMatch) return cusipMatch;
    const upperRaw = issuerName.toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    for (const p of KNOWN_ISSUER_PREFIXES) {
      if (upperRaw.includes(p.prefix)) return { symbol: p.symbol, sector: p.sector };
    }
    const cleaned = cleanIssuerName(issuerName);
    const direct = this.issuerLookupMap.get(cleaned);
    if (direct) return direct;
    const fallbackSym = cleaned.split(' ')[0]?.slice(0, 8) || cusip || 'UNKNOWN';
    return { symbol: fallbackSym, sector: 'Equities' };
  }

  private async parseInfotableFromAccession(
    cik: string,
    accession: string
  ): Promise<RawInfotableEntry[] | null> {
    const cikNumeric = String(Number(cik));
    const accNoDash = accession.replace(/-/g, '');
    const indexUrl = `https://www.sec.gov/Archives/edgar/data/${cikNumeric}/${accNoDash}/index.json`;
    const indexJson = await fetchSecJson<{
      directory?: { item?: Array<{ name: string; size?: number }> };
    }>(indexUrl);
    const files = indexJson?.directory?.item ?? [];
    const xmlCandidates = files.filter(
      (f) => f.name.toLowerCase().endsWith('.xml') && !f.name.toLowerCase().includes('primary_doc')
    );

    if (xmlCandidates.length === 0) return null;

    // Pick largest non-primary XML file (infotable XML is always much larger than primary_doc metadata)
    const infoFile =
      xmlCandidates.find((f) => /info|table|13f/i.test(f.name)) ??
      xmlCandidates.sort((a, b) => Number(b.size ?? 0) - Number(a.size ?? 0))[0];

    if (!infoFile) return null;
    await sleep(110);
    const xmlText = await fetchSecText(
      `https://www.sec.gov/Archives/edgar/data/${cikNumeric}/${accNoDash}/${infoFile.name}`
    );
    if (!xmlText) return null;

    const parsed = xmlParser.parse(xmlText) as Record<string, unknown>;
    const root = (parsed.informationTable ?? parsed) as { infoTable?: unknown };
    const rawList = Array.isArray(root?.infoTable)
      ? root.infoTable
      : root?.infoTable
        ? [root.infoTable]
        : [];

    if (rawList.length === 0) return null;

    const out: RawInfotableEntry[] = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const issuerName = String(rec.nameOfIssuer ?? '').trim();
      const cusip = String(rec.cusip ?? '').trim().toUpperCase();
      const rawVal = Number(rec.value ?? 0);
      // SEC changed 13F infotable `value` units from thousands ($x1000) to whole dollars ($x1) in Jan 2023.
      // Any post-2023 13F uses whole dollars if values align with share*price; checking magnitude cleanly:
      const shrsNode = (rec.shrsOrPrnAmt ?? {}) as Record<string, unknown>;
      const shares = Number(shrsNode.sshPrnamt ?? 0);
      if (!issuerName || !Number.isFinite(shares) || shares <= 0) continue;

      let marketValueUsd = Number.isFinite(rawVal) ? rawVal : 0;
      if (shares > 0 && marketValueUsd > 0 && marketValueUsd / shares < 0.2) {
        marketValueUsd *= 1000;
      }

      const rawPutCall = rec.putCall ? String(rec.putCall).trim().toUpperCase() : null;
      const putCall = rawPutCall === 'PUT' || rawPutCall === 'CALL' ? rawPutCall : null;
      const resolved = this.resolveIssuerSymbol(cusip, issuerName);

      out.push({
        cusip,
        issuerName,
        symbol: resolved.symbol,
        sector: resolved.sector,
        shares,
        marketValueUsd,
        putCall,
      });
    }

    return out.length > 0 ? out : null;
  }

  private async loadSingleInstitution(meta: TrackedInstitutionMeta): Promise<InstitutionSummary | null> {
    const paddedCik = meta.cik.padStart(10, '0');
    const subUrl = `https://data.sec.gov/submissions/CIK${paddedCik}.json`;
    const sub = await fetchSecJson<{ filings?: { recent?: SecSubmissionsRecent } }>(subUrl);
    const recent = sub?.filings?.recent;
    if (!recent || !Array.isArray(recent.form)) {
      return {
        id: meta.id,
        name: meta.name,
        cik: paddedCik,
        country: meta.country,
        investorCategory: meta.investorCategory,
        latestFormType: '13F-HR',
        latestReportPeriod: null,
        latestFilingDate: null,
        previousReportPeriod: null,
        officialTotalValueUsd: null,
        officialPositionsCount: null,
        bothPeriodsComplete: false,
        availabilityStatus: 'Incomplete',
        sourceName: 'SEC EDGAR',
        sourceUrl: `https://www.sec.gov/edgar/browse/?CIK=${paddedCik}`,
        filingHistory: [],
        holdings: [],
        counts: { newPositions: 0, increased: 0, reduced: 0, exited: 0 },
        disclaimer: 'SEC EDGAR submission index temporarily unreachable from server.',
      };
    }

    const filings13F: Array<{
      accessionNumber: string;
      form: string;
      filingDate: string;
      reportDate: string;
      url: string;
    }> = [];

    for (let i = 0; i < recent.form.length; i++) {
      const form = String(recent.form[i] ?? '');
      if (form === '13F-HR' || form === '13F-HR/A') {
        const acc = String(recent.accessionNumber?.[i] ?? '');
        const fDate = String(recent.filingDate?.[i] ?? '');
        const rDate = String(recent.reportDate?.[i] ?? fDate);
        const cikNum = String(Number(paddedCik));
        const accNoDash = acc.replace(/-/g, '');
        filings13F.push({
          accessionNumber: acc,
          form,
          filingDate: fDate,
          reportDate: rDate,
          url: `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoDash}/`,
        });
      }
      if (filings13F.length >= 8) break;
    }

    // Deduplicate to strictly distinct reportDate quarters for reliable quarter-over-quarter diff
    const base13Fs = filings13F.filter((f) => f.form === '13F-HR');
    const chosenLatest = base13Fs[0] ?? filings13F[0];
    const chosenPrev = base13Fs.find((f) => f.reportDate && f.reportDate !== chosenLatest?.reportDate) ?? null;

    if (!chosenLatest) {
      return {
        id: meta.id,
        name: meta.name,
        cik: paddedCik,
        country: meta.country,
        investorCategory: meta.investorCategory,
        latestFormType: null,
        latestReportPeriod: null,
        latestFilingDate: null,
        previousReportPeriod: null,
        officialTotalValueUsd: null,
        officialPositionsCount: null,
        bothPeriodsComplete: false,
        availabilityStatus: 'Not Disclosed',
        sourceName: 'SEC EDGAR',
        sourceUrl: `https://www.sec.gov/edgar/browse/?CIK=${paddedCik}`,
        filingHistory: [],
        holdings: [],
        counts: { newPositions: 0, increased: 0, reduced: 0, exited: 0 },
        disclaimer: 'No recent Form 13F-HR filings present in SEC submissions history.',
      };
    }

    await sleep(110);
    const currentEntries = await this.parseInfotableFromAccession(paddedCik, chosenLatest.accessionNumber);
    let previousEntries: RawInfotableEntry[] | null = null;
    if (chosenPrev) {
      await sleep(110);
      previousEntries = await this.parseInfotableFromAccession(paddedCik, chosenPrev.accessionNumber);
    }

    if (!currentEntries || currentEntries.length === 0) {
      return {
        id: meta.id,
        name: meta.name,
        cik: paddedCik,
        country: meta.country,
        investorCategory: meta.investorCategory,
        latestFormType: chosenLatest.form,
        latestReportPeriod: chosenLatest.reportDate,
        latestFilingDate: chosenLatest.filingDate,
        previousReportPeriod: chosenPrev?.reportDate ?? null,
        officialTotalValueUsd: null,
        officialPositionsCount: null,
        bothPeriodsComplete: false,
        availabilityStatus: 'Incomplete',
        sourceName: 'SEC EDGAR Form 13F-HR',
        sourceUrl: chosenLatest.url,
        filingHistory: filings13F,
        holdings: [],
        counts: { newPositions: 0, increased: 0, reduced: 0, exited: 0 },
        disclaimer: 'Form 13F-HR XML infotable could not be parsed cleanly.',
      };
    }

    const diff = computeQuarterlyHoldingsDiff({
      currentEntries,
      previousEntries,
      currentReportPeriod: chosenLatest.reportDate,
      previousReportPeriod: chosenPrev?.reportDate ?? null,
      filingDate: chosenLatest.filingDate,
      sourceUrl: chosenLatest.url,
    });

    return {
      id: meta.id,
      name: meta.name,
      cik: paddedCik,
      country: meta.country,
      investorCategory: meta.investorCategory,
      latestFormType: chosenLatest.form,
      latestReportPeriod: chosenLatest.reportDate,
      latestFilingDate: chosenLatest.filingDate,
      previousReportPeriod: chosenPrev?.reportDate ?? null,
      officialTotalValueUsd: diff.totalValueUsd,
      officialPositionsCount: diff.rows.filter((r) => (r.shares ?? 0) > 0).length,
      bothPeriodsComplete: diff.bothPeriodsComplete,
      availabilityStatus: diff.bothPeriodsComplete ? 'Delayed' : 'Incomplete',
      sourceName: 'SEC EDGAR Form 13F-HR',
      sourceUrl: chosenLatest.url,
      filingHistory: filings13F,
      holdings: diff.rows,
      counts: diff.counts,
      disclaimer:
        'Quarterly SEC Form 13F-HR snapshots carry up to a 45-day regulatory reporting lag after quarter-end, exclude short equity positions and non-US exchange listings, and reflect long US reportable equity/option positions as of the reporting period.',
    };
  }

  private buildMovementsFromInstitutions(institutions: InstitutionSummary[]): InstitutionalMovementRecord[] {
    const retrievedAt = new Date().toISOString();
    const out: InstitutionalMovementRecord[] = [];

    for (const inst of institutions) {
      const slice = inst.holdings.slice(0, 60);
      for (let idx = 0; idx < slice.length; idx++) {
        const row = slice[idx];
        if (row.changeType === 'UNCHANGED' || row.changeType === 'INCOMPLETE_DATA') continue;

        let signalLabel: InstitutionalMovementRecord['signalLabel'] = 'INCREASED HOLDINGS';
        if (row.changeType === 'NEW_POSITION') signalLabel = 'NEW POSITIONS';
        else if (row.changeType === 'REDUCED') signalLabel = 'REDUCED HOLDINGS';
        else if (row.changeType === 'REPORTED_EXIT') signalLabel = 'REPORTED EXITS';

        const mvUsd = row.marketValueUsd ?? 0;
        const valStr =
          mvUsd >= 1e9
            ? `$${(mvUsd / 1e9).toFixed(2)}B`
            : mvUsd >= 1e6
              ? `$${(mvUsd / 1e6).toFixed(1)}M`
              : mvUsd > 0
                ? `$${Math.round(mvUsd).toLocaleString('en-US')}`
                : null;

        out.push({
          id: `sec-13f-${inst.id}-${row.symbol}-${row.cusip || 'EQ'}-${row.putCall ?? 'EQ'}-${row.reportingPeriod}-${idx}`,
          institutionId: inst.id,
          institutionName: inst.name,
          investorCategory: inst.investorCategory,
          symbol: row.symbol,
          companyName: row.issuerName,
          market: 'US',
          country: 'United States',
          sector: row.sector ?? 'Equities',
          changeType: row.changeType,
          signalLabel,
          sharesBefore: row.previousShares,
          sharesAfter: row.shares,
          sharesDelta: row.sharesDelta,
          pctChange: row.sharesDeltaPercent,
          valueDisplay: valStr,
          pctHeld: row.weightPercent,
          meta: {
            evidenceClass: 'REPORTED HOLDING CHANGE',
            availabilityStatus: 'Delayed',
            reportingPeriod: row.reportingPeriod,
            filingDate: row.filingDate,
            retrievedAt,
            sourceName: 'SEC EDGAR Form 13F-HR',
            sourceUrl: row.sourceUrl,
            isPeriodicFiling: true,
            lagNotice: 'Quarterly Form 13F-HR (up to 45-day SEC reporting lag)',
          },
        });
      }
    }

    return out;
  }

  async getSnapshot(): Promise<CachedSecState> {
    if (this.cache && Date.now() - this.cache.fetchedAt < CACHE_TTL_MS) {
      return this.cache;
    }
    if (this.inflight) return this.inflight;

    this.inflight = (async () => {
      // Check persistent warm disk cache first
      try {
        const raw = await fs.readFile(SEC_DISK_CACHE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as CachedSecState;
        if (
          parsed?.fetchedAt &&
          Date.now() - parsed.fetchedAt < CACHE_TTL_MS &&
          Array.isArray(parsed.institutions) &&
          parsed.institutions.length > 0
        ) {
          this.cache = parsed;
          return parsed;
        }
      } catch {
        // Cache miss
      }

      await this.ensureIssuerLookup();
      const institutions: InstitutionSummary[] = [];
      for (const meta of TRACKED_US_INSTITUTIONS) {
        const loaded = await this.loadSingleInstitution(meta);
        if (loaded) institutions.push(loaded);
        await sleep(120);
      }

      const movements = this.buildMovementsFromInstitutions(institutions);
      const next: CachedSecState = {
        fetchedAt: Date.now(),
        institutions,
        movements,
      };
      this.cache = next;
      fs.writeFile(SEC_DISK_CACHE_PATH, JSON.stringify(next)).catch(() => {});
      return next;
    })().finally(() => {
      this.inflight = null;
    });

    return this.inflight;
  }

  async getInstitutionById(id: string): Promise<InstitutionSummary | null> {
    const snap = await this.getSnapshot();
    return snap.institutions.find((i) => i.id.toLowerCase() === id.toLowerCase()) ?? null;
  }

  /**
   * Fetches genuine recent SEC Form 4 XML insider transactions + SC 13D/13G institutional filings
   * for any US-listed stock with a CIK.
   */
  async getUsStockFilingsAndInsiders(
    cik: string,
    symbol: string,
    companyName: string
  ): Promise<{
    insiderTransactions: CorporateInsiderTransaction[];
    significantFilings: Array<{
      form: string;
      filingDate: string;
      reportDate: string | null;
      description: string;
      sourceUrl: string;
    }>;
  }> {
    const paddedCik = cik.padStart(10, '0');
    const cached = this.stockFilingsCache.get(paddedCik);
    if (cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000) {
      return cached.data;
    }

    const sub = await fetchSecJson<{ filings?: { recent?: SecSubmissionsRecent } }>(
      `https://data.sec.gov/submissions/CIK${paddedCik}.json`
    );
    const recent = sub?.filings?.recent;
    if (!recent || !Array.isArray(recent.form)) {
      return { insiderTransactions: [], significantFilings: [] };
    }

    const cikNum = String(Number(paddedCik));
    const significantFilings: Array<{
      form: string;
      filingDate: string;
      reportDate: string | null;
      description: string;
      sourceUrl: string;
    }> = [];
    const form4Candidates: Array<{ accession: string; filingDate: string; primaryDoc: string }> = [];

    for (let i = 0; i < recent.form.length; i++) {
      const form = String(recent.form[i] ?? '');
      const acc = String(recent.accessionNumber?.[i] ?? '');
      const fDate = String(recent.filingDate?.[i] ?? '');
      const rDate = recent.reportDate?.[i] ? String(recent.reportDate[i]) : null;
      const doc = String(recent.primaryDocument?.[i] ?? '');
      const desc = String(recent.primaryDocDescription?.[i] ?? '');
      const accNoDash = acc.replace(/-/g, '');

      if (form === '4' || form === '4/A') {
        if (form4Candidates.length < 6 && doc) {
          form4Candidates.push({ accession: acc, filingDate: fDate, primaryDoc: doc });
        }
      } else if (
        form.startsWith('SC 13D') ||
        form.startsWith('SC 13G') ||
        form.startsWith('SCHEDULE 13') ||
        form === '8-K'
      ) {
        if (significantFilings.length < 10) {
          const cleanDoc = doc.replace(/^xsl[^/]+\//i, '');
          significantFilings.push({
            form,
            filingDate: fDate,
            reportDate: rDate,
            description: desc || `${form} regulatory filing for ${symbol}`,
            sourceUrl: `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoDash}/${cleanDoc || 'index.json'}`,
          });
        }
      }
      if (form4Candidates.length >= 6 && significantFilings.length >= 10) break;
    }

    const retrievedAt = new Date().toISOString();
    const insiderTransactions: CorporateInsiderTransaction[] = [];

    const xmlResults = await Promise.all(
      form4Candidates.slice(0, 5).map(async (f4, i) => {
        if (i > 0) await sleep(i * 45);
        const rawXmlDoc = f4.primaryDoc.replace(/^xsl[^/]+\//i, '');
        const accNoDash = f4.accession.replace(/-/g, '');
        const xmlUrl = `https://www.sec.gov/Archives/edgar/data/${cikNum}/${accNoDash}/${rawXmlDoc}`;
        const xmlText = await fetchSecText(xmlUrl);
        return { f4, xmlUrl, xmlText };
      })
    );

    for (const { f4, xmlUrl, xmlText } of xmlResults) {
      if (!xmlText || !xmlText.includes('ownershipDocument')) continue;
      try {
        const parsed = xmlParser.parse(xmlText) as {
          ownershipDocument?: Record<string, unknown>;
        };
        const docNode = parsed?.ownershipDocument;
        if (!docNode) continue;

        const ownerNode = Array.isArray(docNode.reportingOwner)
          ? (docNode.reportingOwner[0] as Record<string, unknown>)
          : (docNode.reportingOwner as Record<string, unknown> | undefined);
        const ownerId = (ownerNode?.reportingOwnerId ?? {}) as Record<string, unknown>;
        const ownerRel = (ownerNode?.reportingOwnerRelationship ?? {}) as Record<string, unknown>;
        const insiderName = String(ownerId.rptOwnerName ?? 'Corporate Insider').trim();
        const role = String(ownerRel.officerTitle ?? '').trim() || (Number(ownerRel.isDirector) === 1 ? 'Director' : 'Reporting Insider');

        const ndTable = (docNode.nonDerivativeTable ?? {}) as Record<string, unknown>;
        const txRaw = ndTable.nonDerivativeTransaction;
        const txList = Array.isArray(txRaw) ? txRaw : txRaw ? [txRaw] : [];

        for (let idx = 0; idx < txList.length; idx++) {
          const tx = txList[idx] as Record<string, unknown>;
          const coding = (tx.transactionCoding ?? {}) as Record<string, unknown>;
          const code = String(coding.transactionCode ?? '').toUpperCase();
          const amounts = (tx.transactionAmounts ?? {}) as Record<string, unknown>;
          const shares = Number((amounts.transactionShares as Record<string, unknown>)?.value ?? NaN);
          const price = Number((amounts.transactionPricePerShare as Record<string, unknown>)?.value ?? NaN);
          const txDate = String((tx.transactionDate as Record<string, unknown>)?.value ?? f4.filingDate);

          let txType: CorporateInsiderTransaction['transactionType'] = 'OTHER';
          if (code === 'P') txType = 'BUY';
          else if (code === 'S') txType = 'SELL';
          else if (code === 'A' || code === 'M' || code === 'F') txType = 'AWARD_OR_TAX';

          insiderTransactions.push({
            id: `form4-${f4.accession}-${idx}`,
            symbol,
            companyName,
            market: 'US',
            insiderName,
            insiderRole: role,
            transactionType: txType,
            shares: Number.isFinite(shares) ? shares : null,
            pricePerShare: Number.isFinite(price) && price > 0 ? price : null,
            totalValue: Number.isFinite(shares) && Number.isFinite(price) && price > 0 ? shares * price : null,
            currency: 'USD',
            transactionDate: txDate,
            filingDate: f4.filingDate,
            meta: {
              evidenceClass: 'CONFIRMED DISCLOSED TRANSACTION',
              availabilityStatus: 'Available',
              reportingPeriod: txDate,
              filingDate: f4.filingDate,
              retrievedAt,
              sourceName: 'SEC EDGAR Form 4',
              sourceUrl: xmlUrl,
              isPeriodicFiling: false,
            },
          });
        }
      } catch {
        // Skip malformed XML
      }
    }

    const result = { insiderTransactions, significantFilings };
    this.stockFilingsCache.set(paddedCik, { fetchedAt: Date.now(), data: result });
    return result;
  }
}

export const secEdgarInstitutionalService = new SecEdgarInstitutionalService();
