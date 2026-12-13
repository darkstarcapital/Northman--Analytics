import { XMLParser } from 'fast-xml-parser';
import { multiAssetStore } from './multiAssetStore.ts';
import type {
  FixedIncomeAnalyticsResponse,
  MacroRateIndicator,
  MultiAssetSharkLensItem,
  YieldCurvePoint,
} from '../../src/types/multiAsset.ts';

const RBI_HOME_URL = 'https://www.rbi.org.in/';
const US_TREASURY_XML_BASE =
  'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=';
const WORLDBANK_IN_CPI_URL =
  'https://api.worldbank.org/v2/country/IND/indicator/FP.CPI.TOTL.ZG?format=json&per_page=4';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface UsTreasuryRow {
  date: string;
  tenors: Record<string, number | null>;
}

const US_TENOR_FIELDS: Array<{ xmlKey: string; label: string; years: number }> = [
  { xmlKey: 'BC_1MONTH', label: '1M', years: 1 / 12 },
  { xmlKey: 'BC_3MONTH', label: '3M', years: 0.25 },
  { xmlKey: 'BC_6MONTH', label: '6M', years: 0.5 },
  { xmlKey: 'BC_1YEAR', label: '1Y', years: 1 },
  { xmlKey: 'BC_2YEAR', label: '2Y', years: 2 },
  { xmlKey: 'BC_3YEAR', label: '3Y', years: 3 },
  { xmlKey: 'BC_5YEAR', label: '5Y', years: 5 },
  { xmlKey: 'BC_7YEAR', label: '7Y', years: 7 },
  { xmlKey: 'BC_10YEAR', label: '10Y', years: 10 },
  { xmlKey: 'BC_20YEAR', label: '20Y', years: 20 },
  { xmlKey: 'BC_30YEAR', label: '30Y', years: 30 },
];

export interface RbiMarketRatesSnapshot {
  retrievedAt: string;
  observationDate: string | null;
  policyRepoRate: number | null;
  sdfRate: number | null;
  msfRate: number | null;
  bankRate: number | null;
  fixedReverseRepoRate: number | null;
  crrPct: number | null;
  slrPct: number | null;
  tbill91Yield: number | null;
  tbill182Yield: number | null;
  tbill364Yield: number | null;
  gsecBenchmarkLabel: string | null;
  gsecBenchmarkYield: number | null;
  indiaCpiAnnualPct: number | null;
  indiaCpiYear: string | null;
}

function classifyCurveShape(
  spread10Y2YBps: number | null,
  spread10Y3MBps: number | null
): 'Normal (Upward)' | 'Flat' | 'Inverted' | 'Unavailable' {
  const spread = spread10Y2YBps ?? spread10Y3MBps;
  if (spread === null) return 'Unavailable';
  if (spread < -10) return 'Inverted';
  if (spread <= 20) return 'Flat';
  return 'Normal (Upward)';
}

class FixedIncomeService {
  private debtCountsProvider:
    | (() => {
        totalIsinsIndexed: number;
        gsecCount: number;
        sdlCount: number;
        tbillCount: number;
        corporateBondCount: number;
        sgbCount: number;
      })
    | null = null;

  registerDebtCountsProvider(
    fn: () => {
      totalIsinsIndexed: number;
      gsecCount: number;
      sdlCount: number;
      tbillCount: number;
      corporateBondCount: number;
      sgbCount: number;
    }
  ) {
    this.debtCountsProvider = fn;
  }

  async getRbiMacroSnapshot(): Promise<RbiMarketRatesSnapshot> {
    const cached = multiAssetStore.getCachedSnapshot<RbiMarketRatesSnapshot>('rbi_macro_snapshot_v1');
    if (cached) return cached;

    const retrievedAt = new Date().toISOString();
    let policyRepoRate: number | null = null;
    let sdfRate: number | null = null;
    let msfRate: number | null = null;
    let bankRate: number | null = null;
    let fixedReverseRepoRate: number | null = null;
    let crrPct: number | null = null;
    let slrPct: number | null = null;
    let tbill91Yield: number | null = null;
    let tbill182Yield: number | null = null;
    let tbill364Yield: number | null = null;
    let gsecBenchmarkLabel: string | null = null;
    let gsecBenchmarkYield: number | null = null;
    let observationDate: string | null = null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(RBI_HOME_URL, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: controller.signal,
      });
      if (res.ok) {
        const html = await res.text();
        const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ');

        const grabNum = (re: RegExp): number | null => {
          const m = re.exec(text);
          if (!m) return null;
          const n = Number(m[1]);
          return Number.isFinite(n) ? n : null;
        };

        policyRepoRate = grabNum(/Policy Repo Rate\s*:\s*([\d.]+)%/i);
        sdfRate = grabNum(/Standing Deposit Facility Rate\s*:\s*([\d.]+)%/i);
        msfRate = grabNum(/Marginal Standing Facility Rate\s*:\s*([\d.]+)%/i);
        bankRate = grabNum(/Bank Rate\s*:\s*([\d.]+)%/i);
        fixedReverseRepoRate = grabNum(/Fixed Reverse Repo Rate\s*:\s*([\d.]+)%/i);
        crrPct = grabNum(/CRR\s*:\s*([\d.]+)%/i);
        slrPct = grabNum(/SLR\s*:\s*([\d.]+)%/i);
        tbill91Yield = grabNum(/91 day T-bills\s*:\s*([\d.]+)%/i);
        tbill182Yield = grabNum(/182 day T-bills\s*:\s*([\d.]+)%/i);
        tbill364Yield = grabNum(/364 day T-bills\s*:\s*([\d.]+)%/i);

        const gsecMatch = /(\d+\.\d+%\s*GS\s*\d{4})\s*:\s*([\d.]+)%/i.exec(text);
        if (gsecMatch) {
          gsecBenchmarkLabel = gsecMatch[1].replace(/\s+/g, ' ').trim();
          const gy = Number(gsecMatch[2]);
          if (Number.isFinite(gy)) gsecBenchmarkYield = gy;
        }

        const asOnMatch = /#?\s*as on\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/i.exec(text);
        if (asOnMatch) {
          const parsedDt = Date.parse(asOnMatch[1]);
          if (Number.isFinite(parsedDt)) {
            observationDate = new Date(parsedDt).toISOString().slice(0, 10);
          }
        }
      }
    } catch {
      // Leave null cleanly
    } finally {
      clearTimeout(timer);
    }

    let indiaCpiAnnualPct: number | null = null;
    let indiaCpiYear: string | null = null;
    try {
      const wbRes = await fetch(WORLDBANK_IN_CPI_URL, { headers: { 'User-Agent': BROWSER_UA } });
      if (wbRes.ok) {
        const json = (await wbRes.json()) as [unknown, Array<{ date?: string; value?: number | null }>];
        const valid = (json?.[1] ?? []).find((r) => typeof r.value === 'number' && Number.isFinite(r.value));
        if (valid && typeof valid.value === 'number') {
          indiaCpiAnnualPct = Number(valid.value.toFixed(2));
          indiaCpiYear = valid.date ?? null;
        }
      }
    } catch {
      // Leave null cleanly
    }

    const snap: RbiMarketRatesSnapshot = {
      retrievedAt,
      observationDate,
      policyRepoRate,
      sdfRate,
      msfRate,
      bankRate,
      fixedReverseRepoRate,
      crrPct,
      slrPct,
      tbill91Yield,
      tbill182Yield,
      tbill364Yield,
      gsecBenchmarkLabel,
      gsecBenchmarkYield,
      indiaCpiAnnualPct,
      indiaCpiYear,
    };

    if (policyRepoRate !== null || tbill91Yield !== null) {
      multiAssetStore.setCachedSnapshot('rbi_macro_snapshot_v1', snap, 2 * 60 * 60 * 1000);
    }
    return snap;
  }

  private async fetchUsTreasuryYearRows(year: number): Promise<UsTreasuryRow[]> {
    const cacheKey = `us_treasury_xml_${year}`;
    const cached = multiAssetStore.getCachedSnapshot<UsTreasuryRow[]>(cacheKey);
    if (cached) return cached;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(`${US_TREASURY_XML_BASE}${year}`, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const xml = await res.text();
      const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true });
      const parsed = parser.parse(xml) as {
        feed?: { entry?: Array<{ content?: { properties?: Record<string, unknown> } }> };
      };
      const entries = Array.isArray(parsed?.feed?.entry)
        ? parsed.feed.entry
        : parsed?.feed?.entry
          ? [parsed.feed.entry]
          : [];

      const rows: UsTreasuryRow[] = [];
      for (const e of entries) {
        const props = e?.content?.properties;
        if (!props) continue;
        const rawDate = props.NEW_DATE;
        const dateStr =
          typeof rawDate === 'string'
            ? rawDate.slice(0, 10)
            : typeof rawDate === 'object' && rawDate !== null && '#text' in rawDate
              ? String((rawDate as { '#text'?: string })['#text'] ?? '').slice(0, 10)
              : '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;

        const tenors: Record<string, number | null> = {};
        for (const tf of US_TENOR_FIELDS) {
          const v = props[tf.xmlKey];
          const num =
            typeof v === 'number'
              ? v
              : typeof v === 'string'
                ? Number(v)
                : typeof v === 'object' && v !== null && '#text' in v
                  ? Number((v as { '#text'?: string })['#text'])
                  : Number.NaN;
          tenors[tf.label] = Number.isFinite(num) && num > 0 ? Number(num.toFixed(3)) : null;
        }
        rows.push({ date: dateStr, tenors });
      }
      rows.sort((a, b) => a.date.localeCompare(b.date));
      if (rows.length > 0) {
        multiAssetStore.setCachedSnapshot(cacheKey, rows, 6 * 60 * 60 * 1000);
      }
      return rows;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Returns an approximate verified Indian Sovereign yield benchmark for a given remaining maturity
   * by bracketing observed RBI T-Bill / benchmark G-Sec tenors (explicitly marked ESTIMATED in caller).
   */
  async getIndiaBenchmarkYieldForTenor(remainingYears: number): Promise<number | null> {
    const rbi = await this.getRbiMacroSnapshot();
    const anchors: Array<{ y: number; r: number }> = [];
    if (rbi.tbill91Yield !== null) anchors.push({ y: 0.25, r: rbi.tbill91Yield });
    if (rbi.tbill182Yield !== null) anchors.push({ y: 0.5, r: rbi.tbill182Yield });
    if (rbi.tbill364Yield !== null) anchors.push({ y: 1.0, r: rbi.tbill364Yield });
    if (rbi.policyRepoRate !== null) anchors.push({ y: 0.02, r: rbi.policyRepoRate });
    if (rbi.gsecBenchmarkYield !== null) {
      const mYr = /(\d{4})/.exec(rbi.gsecBenchmarkLabel ?? '')?.[1];
      const tenorY = mYr ? Math.max(5, Number(mYr) - new Date().getFullYear()) : 10;
      anchors.push({ y: tenorY, r: rbi.gsecBenchmarkYield });
    }
    if (anchors.length === 0) return null;
    anchors.sort((a, b) => a.y - b.y);
    if (remainingYears <= anchors[0].y) return Number(anchors[0].r.toFixed(2));
    if (remainingYears >= anchors[anchors.length - 1].y) {
      return Number(anchors[anchors.length - 1].r.toFixed(2));
    }
    for (let i = 1; i < anchors.length; i += 1) {
      if (remainingYears <= anchors[i].y) {
        const lo = anchors[i - 1];
        const hi = anchors[i];
        const w = (remainingYears - lo.y) / (hi.y - lo.y);
        return Number((lo.r + w * (hi.r - lo.r)).toFixed(2));
      }
    }
    return Number(anchors[anchors.length - 1].r.toFixed(2));
  }

  async getFixedIncomeAnalytics(): Promise<FixedIncomeAnalyticsResponse> {
    const retrievedAt = new Date().toISOString();
    const curYear = new Date().getUTCFullYear();

    const [rbi, usCurRows, usPrevRows] = await Promise.all([
      this.getRbiMacroSnapshot(),
      this.fetchUsTreasuryYearRows(curYear),
      this.fetchUsTreasuryYearRows(curYear - 1),
    ]);

    const allUsRows = [...usPrevRows, ...usCurRows].sort((a, b) => a.date.localeCompare(b.date));
    const usLatest = allUsRows[allUsRows.length - 1] ?? null;
    const usPrevDay = allUsRows.length >= 2 ? allUsRows[allUsRows.length - 2] : null;
    const findUsNear = (daysBack: number): UsTreasuryRow | null => {
      if (!usLatest) return null;
      const targetMs = Date.parse(usLatest.date) - daysBack * 86_400_000;
      let best: UsTreasuryRow | null = null;
      for (let i = allUsRows.length - 1; i >= 0; i -= 1) {
        if (Date.parse(allUsRows[i].date) <= targetMs) {
          best = allUsRows[i];
          break;
        }
      }
      return best;
    };
    const us1M = findUsNear(30);
    const us1Y = findUsNear(365);

    const usPoints: YieldCurvePoint[] = US_TENOR_FIELDS.map((tf) => ({
      tenorLabel: tf.label,
      tenorYears: tf.years,
      yieldPct: usLatest?.tenors[tf.label] ?? null,
      previousDayYieldPct: usPrevDay?.tenors[tf.label] ?? null,
      oneMonthAgoYieldPct: us1M?.tenors[tf.label] ?? null,
      oneYearAgoYieldPct: us1Y?.tenors[tf.label] ?? null,
      isInterpolated: false,
      sourceName: 'U.S. Department of the Treasury',
      observationDate: usLatest?.date ?? null,
      status: usLatest?.tenors[tf.label] != null ? 'LIVE' : 'UNAVAILABLE',
    }));

    if (usLatest) {
      multiAssetStore.saveYieldCurveSnapshot('US_TREASURY', usLatest.date, usPoints);
    }

    const us10 = usLatest?.tenors['10Y'] ?? null;
    const us2 = usLatest?.tenors['2Y'] ?? null;
    const us3m = usLatest?.tenors['3M'] ?? null;
    const usSpread10_2 = us10 !== null && us2 !== null ? Math.round((us10 - us2) * 100) : null;
    const usSpread10_3m = us10 !== null && us3m !== null ? Math.round((us10 - us3m) * 100) : null;

    // India Sovereign Curve strictly from verified RBI auction cut-offs & RBI benchmark G-Sec
    const gsecYearMatch = /(\d{4})/.exec(rbi.gsecBenchmarkLabel ?? '');
    const gsecTenorY = gsecYearMatch ? Math.max(2, Number(gsecYearMatch[1]) - curYear) : 10;
    const gsecLabel = gsecYearMatch ? `${gsecTenorY}Y (${rbi.gsecBenchmarkLabel})` : 'Benchmark G-Sec';

    const indiaPoints: YieldCurvePoint[] = [
      {
        tenorLabel: 'Repo (O/N)',
        tenorYears: 1 / 365,
        yieldPct: rbi.policyRepoRate,
        previousDayYieldPct: null,
        oneMonthAgoYieldPct: null,
        oneYearAgoYieldPct: null,
        isInterpolated: false,
        sourceName: 'Reserve Bank of India',
        observationDate: rbi.observationDate,
        status: rbi.policyRepoRate !== null ? 'LIVE' : 'UNAVAILABLE',
      },
      {
        tenorLabel: '91D T-Bill',
        tenorYears: 0.25,
        yieldPct: rbi.tbill91Yield,
        previousDayYieldPct: null,
        oneMonthAgoYieldPct: null,
        oneYearAgoYieldPct: null,
        isInterpolated: false,
        sourceName: 'RBI T-Bill Auction Cut-Off',
        observationDate: rbi.observationDate,
        status: rbi.tbill91Yield !== null ? 'LIVE' : 'UNAVAILABLE',
      },
      {
        tenorLabel: '182D T-Bill',
        tenorYears: 0.5,
        yieldPct: rbi.tbill182Yield,
        previousDayYieldPct: null,
        oneMonthAgoYieldPct: null,
        oneYearAgoYieldPct: null,
        isInterpolated: false,
        sourceName: 'RBI T-Bill Auction Cut-Off',
        observationDate: rbi.observationDate,
        status: rbi.tbill182Yield !== null ? 'LIVE' : 'UNAVAILABLE',
      },
      {
        tenorLabel: '364D T-Bill',
        tenorYears: 1,
        yieldPct: rbi.tbill364Yield,
        previousDayYieldPct: null,
        oneMonthAgoYieldPct: null,
        oneYearAgoYieldPct: null,
        isInterpolated: false,
        sourceName: 'RBI T-Bill Auction Cut-Off',
        observationDate: rbi.observationDate,
        status: rbi.tbill364Yield !== null ? 'LIVE' : 'UNAVAILABLE',
      },
      {
        tenorLabel: gsecLabel,
        tenorYears: gsecTenorY,
        yieldPct: rbi.gsecBenchmarkYield,
        previousDayYieldPct: null,
        oneMonthAgoYieldPct: null,
        oneYearAgoYieldPct: null,
        isInterpolated: false,
        sourceName: 'RBI Reference G-Sec Market Watch',
        observationDate: rbi.observationDate,
        status: rbi.gsecBenchmarkYield !== null ? 'LIVE' : 'UNAVAILABLE',
      },
    ];

    const indiaSpreadLongShort =
      rbi.gsecBenchmarkYield !== null && rbi.tbill91Yield !== null
        ? Math.round((rbi.gsecBenchmarkYield - rbi.tbill91Yield) * 100)
        : null;

    const macroIndicators: MacroRateIndicator[] = [
      {
        id: 'rbi-repo',
        name: 'RBI Policy Repo Rate',
        valuePct: rbi.policyRepoRate,
        unit: '%',
        sourceName: 'Reserve Bank of India (MPC)',
        sourceUrl: RBI_HOME_URL,
        observationDate: rbi.observationDate,
        frequency: 'Event-driven',
        status: rbi.policyRepoRate !== null ? 'LIVE' : 'UNAVAILABLE',
        note: 'Benchmark monetary policy corridor center.',
      },
      {
        id: 'rbi-sdf',
        name: 'RBI SDF / MSF Corridor',
        valuePct: rbi.sdfRate,
        unit: '%',
        sourceName: 'Reserve Bank of India',
        sourceUrl: RBI_HOME_URL,
        observationDate: rbi.observationDate,
        frequency: 'Event-driven',
        status: rbi.sdfRate !== null ? 'LIVE' : 'UNAVAILABLE',
        note:
          rbi.sdfRate !== null && rbi.msfRate !== null
            ? `Floor SDF ${rbi.sdfRate}% · Ceiling MSF ${rbi.msfRate}% · CRR ${rbi.crrPct ?? '—'}% · SLR ${rbi.slrPct ?? '—'}%`
            : 'RBI liquidity corridor rates.',
      },
      {
        id: 'rbi-tbill-91',
        name: '91-Day T-Bill Cut-Off Yield',
        valuePct: rbi.tbill91Yield,
        unit: '%',
        sourceName: 'RBI Primary Auction Results',
        sourceUrl: RBI_HOME_URL,
        observationDate: rbi.observationDate,
        frequency: 'Weekly',
        status: rbi.tbill91Yield !== null ? 'LIVE' : 'UNAVAILABLE',
        note: 'Short-end sovereign risk-free proxy.',
      },
      {
        id: 'rbi-gsec',
        name: rbi.gsecBenchmarkLabel ? `RBI G-Sec (${rbi.gsecBenchmarkLabel})` : 'RBI Long-End G-Sec Benchmark',
        valuePct: rbi.gsecBenchmarkYield,
        unit: '%',
        sourceName: 'RBI Market Watch',
        sourceUrl: RBI_HOME_URL,
        observationDate: rbi.observationDate,
        frequency: 'Daily',
        status: rbi.gsecBenchmarkYield !== null ? 'LIVE' : 'UNAVAILABLE',
        note: 'Sovereign long-tenor benchmark yield.',
      },
      {
        id: 'in-cpi',
        name: 'India Consumer Price Inflation (Annual)',
        valuePct: rbi.indiaCpiAnnualPct,
        unit: '%',
        sourceName: 'World Bank / MoSPI Series',
        sourceUrl: 'https://data.worldbank.org/indicator/FP.CPI.TOTL.ZG?locations=IN',
        observationDate: rbi.indiaCpiYear,
        frequency: 'Monthly',
        status: rbi.indiaCpiAnnualPct !== null ? 'HISTORICAL' : 'UNAVAILABLE',
        note: `Latest World Bank annual CPI print (${rbi.indiaCpiYear ?? 'N/A'}); real policy rate = Repo minus CPI.`,
      },
      {
        id: 'us-10y',
        name: 'US 10-Year Treasury Par Yield',
        valuePct: us10,
        unit: '%',
        sourceName: 'U.S. Treasury Daily Curve',
        sourceUrl: 'https://home.treasury.gov/interest-rates-data-statistics',
        observationDate: usLatest?.date ?? null,
        frequency: 'Daily',
        status: us10 !== null ? 'LIVE' : 'UNAVAILABLE',
        note:
          usSpread10_2 !== null
            ? `2s10s Spread: ${usSpread10_2 > 0 ? '+' : ''}${usSpread10_2} bps`
            : 'Global dollar duration anchor.',
      },
    ];

    const counts = this.debtCountsProvider
      ? this.debtCountsProvider()
      : {
          totalIsinsIndexed: 0,
          gsecCount: 0,
          sdlCount: 0,
          tbillCount: 0,
          corporateBondCount: 0,
          sgbCount: 0,
        };

    const sharkItems: MultiAssetSharkLensItem[] = [
      {
        id: 'fi-rbi-policy',
        title: `RBI Liquidity Corridor & Sovereign Auction Cut-Offs`,
        actorOrSource: 'Reserve Bank of India (Monetary Policy & Public Debt Office)',
        evidenceClass: 'CONFIRMED DISCLOSED TRANSACTION',
        direction: 'DISCLOSED POSITION',
        metricValue:
          rbi.policyRepoRate !== null
            ? `Repo ${rbi.policyRepoRate.toFixed(2)}% · 364D ${rbi.tbill364Yield?.toFixed(2) ?? '—'}%`
            : 'UNAVAILABLE',
        reportDate: rbi.observationDate,
        filingLag: 'Official RBI Auction / Policy Print',
        sourceName: 'Reserve Bank of India',
        sourceUrl: RBI_HOME_URL,
        summary:
          'Primary sovereign auctions establish institutional bank SLR/HTM demand across 91D/182D/364D T-Bills and benchmark dated GOI securities.',
      },
      {
        id: 'fi-us-curve',
        title: `US Treasury Sovereign Curve Regime (${classifyCurveShape(usSpread10_2, usSpread10_3m)})`,
        actorOrSource: 'U.S. Department of the Treasury',
        evidenceClass: 'AGGREGATE MARKET FLOW',
        direction: usSpread10_2 !== null && usSpread10_2 > 0 ? 'INFLOW / ACCUMULATION' : 'NEUTRAL',
        metricValue:
          us10 !== null && usSpread10_2 !== null
            ? `10Y ${us10.toFixed(2)}% (2s10s ${usSpread10_2 > 0 ? '+' : ''}${usSpread10_2} bps)`
            : 'UNAVAILABLE',
        reportDate: usLatest?.date ?? null,
        filingLag: 'Daily Treasury Close',
        sourceName: 'home.treasury.gov',
        sourceUrl: 'https://home.treasury.gov/',
        summary:
          'Tracks sovereign curve steepening vs inversion shifts guiding global fixed-income duration positioning and FPI debt flows into India.',
      },
    ];

    return {
      retrievedAt,
      indiaCurve: {
        title: 'India Sovereign Policy & Observed Curve Anchors',
        benchmarkDate: rbi.observationDate,
        sourceName: 'Reserve Bank of India Official Market Watch & Primary Auctions',
        points: indiaPoints,
        spread10YMinus2YBps: null,
        spread10YMinus3MBps: indiaSpreadLongShort,
        curveShape: classifyCurveShape(null, indiaSpreadLongShort),
        coverageNote:
          'Displays strictly verified RBI Policy Repo, 91D/182D/364D T-Bill cut-off yields, and RBI long-benchmark G-Sec without fabricating intermediate FBIL par tenors.',
      },
      usTreasuryCurve: {
        title: 'US Treasury Daily Par Yield Curve (1M – 30Y)',
        benchmarkDate: usLatest?.date ?? null,
        sourceName: 'U.S. Department of the Treasury Official XML Feed',
        sourceUrl: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/',
        points: usPoints,
        spread10YMinus2YBps: usSpread10_2,
        spread10YMinus3MBps: usSpread10_3m,
        curveShape: classifyCurveShape(usSpread10_2, usSpread10_3m),
      },
      macroIndicators,
      debtMarketHighlights: counts,
      sharkLens: {
        assetClass: 'debt',
        instrumentLabel: 'Sovereign & Fixed Income Macro Regime',
        retrievedAt,
        availabilityNote:
          'Surfaces official RBI auction cut-offs, policy corridor settings, and US Treasury par curve signals without inventing FPI OTC bond flows.',
        items: sharkItems,
      },
    };
  }
}

export const fixedIncomeService = new FixedIncomeService();
