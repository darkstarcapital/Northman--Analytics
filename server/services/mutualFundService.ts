import { fetchYahooChart } from './yahooSession.ts';
import { multiAssetStore } from './multiAssetStore.ts';
import type {
  DirectRegularCounterpart,
  MutualFundComparisonResponse,
  MutualFundDetailResponse,
  MutualFundOption,
  MutualFundPlan,
  MutualFundSummary,
  MutualFundTopPerformer,
  MultiAssetSharkLensItem,
  NavPoint,
  TopPerformerBucketId,
} from '../../src/types/multiAsset.ts';
import {
  computeCagrPct,
  computeCalendarYearReturns,
  computeCorrelationBetweenSeries,
  computeFundRiskMetrics,
  computeHorizonReturnPct,
  computePeriodicReturnsTable,
  computeRollingReturnsStats,
  diffDaysUTC,
  findNearestPointOnOrBefore,
} from '../../src/utils/multiAssetCalculations.ts';
import {
  buildSchemeBaseKey,
  estimateSipFutureValueGap,
  formatSchemeName,
  hasBenchmarkVariance,
  isEtfScheme,
} from '../../src/utils/mutualFundHelpers.ts';
import { evaluateMutualFundRiskRay } from '../../src/utils/multiAssetRiskRay.ts';

const AMFI_NAV_URL = 'https://portal.amfiindia.com/spages/NAVAll.txt';
const MFAPI_BASE_URL = 'https://api.mfapi.in/mf';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function normalizeAmfiDateToIso(raw: string | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim();
  // DD-MMM-YYYY e.g. 10-Dec-2026
  const m1 = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(clean);
  if (m1) {
    const mon = MONTHS[m1[2].toLowerCase()];
    if (mon) return `${m1[3]}-${mon}-${m1[1]}`;
  }
  // DD-MM-YYYY e.g. 10-12-2026
  const m2 = /^(\d{2})-(\d{2})-(\d{4})$/.exec(clean);
  if (m2) return `${m2[3]}-${m2[2]}-${m2[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  return null;
}

function classifyBroadCategory(sebiCategory: string, schemeName: string): MutualFundSummary['broadCategory'] {
  const txt = `${sebiCategory} ${schemeName}`.toLowerCase();
  if (
    txt.includes('index fund') ||
    txt.includes('fof') ||
    txt.includes('fund of funds') ||
    isEtfScheme(schemeName, sebiCategory)
  ) {
    return 'Index / FoF';
  }
  if (txt.includes('solution oriented') || txt.includes('children') || txt.includes('retirement')) {
    return 'Solution Oriented';
  }
  if (
    txt.includes('debt scheme') ||
    txt.includes('debt') ||
    txt.includes('liquid') ||
    txt.includes('overnight') ||
    txt.includes('gilt') ||
    txt.includes('g-sec') ||
    txt.includes('money market') ||
    txt.includes('corporate bond') ||
    txt.includes('dynamic bond') ||
    txt.includes('dynamic term') ||
    txt.includes('term fund') ||
    txt.includes('income fund') ||
    txt.includes('bond fund') ||
    txt.includes('credit risk') ||
    txt.includes('floater') ||
    txt.includes('floating rate') ||
    txt.includes('low duration') ||
    txt.includes('short duration') ||
    txt.includes('medium duration') ||
    txt.includes('medium to long') ||
    txt.includes('long duration') ||
    txt.includes('ultra short') ||
    txt.includes('constant maturity') ||
    txt.includes('target maturity') ||
    txt.includes('fixed maturity') ||
    txt.includes('banking and psu') ||
    txt.includes('banking & psu') ||
    txt.includes('psu debt') ||
    txt.includes('bharat bond') ||
    txt.includes('sdl')
  ) {
    return 'Debt';
  }
  if (txt.includes('hybrid') || txt.includes('balanced') || txt.includes('arbitrage') || txt.includes('multi asset')) {
    return 'Hybrid';
  }
  if (
    txt.includes('equity') ||
    txt.includes('elss') ||
    txt.includes('flexi cap') ||
    txt.includes('large cap') ||
    txt.includes('mid cap') ||
    txt.includes('small cap') ||
    txt.includes('multi cap') ||
    txt.includes('focused') ||
    txt.includes('contra') ||
    txt.includes('value fund') ||
    txt.includes('dividend yield') ||
    txt.includes('sectoral') ||
    txt.includes('thematic')
  ) {
    return 'Equity';
  }
  return 'Other';
}

function normalizePlan(rawPlan: string, schemeName: string): MutualFundPlan {
  const combined = `${rawPlan} ${schemeName}`.toLowerCase();
  if (combined.includes('direct')) return 'Direct';
  if (combined.includes('regular')) return 'Regular';
  return 'Other';
}

function normalizeOption(rawOption: string, schemeName: string): MutualFundOption {
  const combined = `${rawOption} ${schemeName}`.toLowerCase();
  if (combined.includes('growth')) return 'Growth';
  if (combined.includes('idcw') || combined.includes('dividend')) return 'IDCW';
  if (combined.includes('bonus')) return 'Bonus';
  return 'Other';
}

function pickBenchmarkForScheme(
  sebiCategory: string,
  schemeName: string,
  broadCategory?: MutualFundSummary['broadCategory']
): { symbol: string; name: string } {
  const txt = `${sebiCategory} ${schemeName}`.toLowerCase();
  if (txt.includes('gold')) {
    return { symbol: 'GOLDBEES.NS', name: 'Nippon India Gold ETF Proxy' };
  }
  if (txt.includes('silver')) {
    return { symbol: 'SILVERBEES.NS', name: 'Nippon India Silver ETF Proxy' };
  }
  if (
    txt.includes('gilt') ||
    txt.includes('g-sec') ||
    txt.includes('long duration') ||
    txt.includes('dynamic bond') ||
    txt.includes('dynamic term') ||
    txt.includes('medium to long') ||
    txt.includes('constant maturity') ||
    txt.includes('income fund') ||
    txt.includes('target maturity') ||
    txt.includes('bharat bond') ||
    txt.includes('sdl')
  ) {
    return { symbol: 'LTGILTBEES.NS', name: 'Nippon India Nifty 8-13 Yr G-Sec Proxy' };
  }
  if (
    broadCategory === 'Debt' ||
    txt.includes('debt scheme') ||
    txt.includes('liquid') ||
    txt.includes('overnight') ||
    txt.includes('money market') ||
    txt.includes('short duration') ||
    txt.includes('ultra short') ||
    txt.includes('low duration') ||
    txt.includes('medium duration') ||
    txt.includes('corporate bond') ||
    txt.includes('banking and psu') ||
    txt.includes('banking & psu') ||
    txt.includes('psu debt') ||
    txt.includes('credit risk') ||
    txt.includes('floater') ||
    txt.includes('floating rate') ||
    txt.includes('bond fund') ||
    txt.includes('term fund') ||
    txt.includes('fixed maturity')
  ) {
    return { symbol: 'LIQUIDBEES.NS', name: 'Nippon India Liquid Benchmark Proxy' };
  }
  if (/\bnasdaq\b|\bus equity\b|\bs&p\b/.test(txt)) {
    return { symbol: '^GSPC', name: 'S&P 500' };
  }
  if (/\bbank\b|\bbanking\b|\bfinancial services\b|\bbfsi\b/.test(txt)) {
    return { symbol: '^NSEBANK', name: 'NIFTY Bank' };
  }
  if (/\bit\b|information tech|\btechnology\b|\bdigital\b/.test(txt)) {
    return { symbol: '^CNXIT', name: 'NIFTY IT' };
  }
  if (txt.includes('mid cap') || txt.includes('midcap')) {
    return { symbol: '^CRSLDX', name: 'NIFTY 500 / Mid-Large Blend' };
  }
  if (txt.includes('small cap') || txt.includes('smallcap')) {
    return { symbol: '^CRSLDX', name: 'NIFTY 500 Proxy' };
  }
  return { symbol: '^NSEI', name: 'NIFTY 50' };
}

class MutualFundService {
  private schemes: MutualFundSummary[] = [];
  private byCode = new Map<string, MutualFundSummary>();
  private byIsin = new Map<string, MutualFundSummary>();
  private byBaseKey = new Map<string, MutualFundSummary[]>();
  private returnsCache = new Map<string, { return1YPct: number | null; return3YPct: number | null; computedAt: number }>();
  private syncedAtMs = 0;
  private initPromise: Promise<void> | null = null;
  private benchmarkCache = new Map<string, { fetchedAt: number; points: NavPoint[] }>();

  async ensureInitialized(): Promise<void> {
    if (this.schemes.length > 0 && Date.now() - this.syncedAtMs < 6 * 60 * 60 * 1000) {
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.loadCatalog().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async loadCatalog(): Promise<void> {
    const cached = multiAssetStore.getCachedSnapshot<MutualFundSummary[]>('amfi_mf_catalog_v1');
    if (cached && cached.length > 0) {
      this.setCatalog(cached);
      return;
    }

    const retrievedAt = new Date().toISOString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      const res = await fetch(AMFI_NAV_URL, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`AMFI HTTP ${res.status}`);
      const text = await res.text();
      const lines = text.split(/\r?\n/);

      let currentSchemeType = 'Open Ended Schemes';
      let currentSebiCategory = 'Uncategorized';
      let currentAmc = 'SEBI Registered AMC';
      const parsed: MutualFundSummary[] = [];

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (!line.includes(';')) {
          const catMatch = /^([A-Za-z\s-]+Schemes)\((.+)\)$/i.exec(line);
          if (catMatch) {
            currentSchemeType = catMatch[1].trim();
            currentSebiCategory = catMatch[2].trim();
          } else if (
            line.toLowerCase().includes('mutual fund') ||
            line.toLowerCase().includes('asset management') ||
            line.toLowerCase().includes('amc')
          ) {
            currentAmc = line;
          }
          continue;
        }

        const parts = line.split(';');
        if (parts.length < 6) continue;
        const schemeCode = parts[0].trim();
        if (!/^\d+$/.test(schemeCode)) continue;

        const isin1 = parts[1]?.trim();
        const isin2 = parts[2]?.trim();
        const schemeName = parts[3]?.trim() || `Scheme ${schemeCode}`;
        const rawPlan = parts.length >= 8 ? parts[4]?.trim() ?? '' : '';
        const rawOption = parts.length >= 8 ? parts[5]?.trim() ?? '' : '';
        const navRaw = (parts.length >= 8 ? parts[6] : parts[4])?.trim();
        const rawDate = (parts.length >= 8 ? parts[7] : parts[5])?.trim();
        const navNum = Number(navRaw);
        const nav = Number.isFinite(navNum) && navNum > 0 ? Number(navNum.toFixed(4)) : null;
        const navDate = normalizeAmfiDateToIso(rawDate);

        const isinGrowth = isin1 && isin1 !== '-' && isin1.startsWith('INF') ? isin1 : null;
        const isinReinvestment = isin2 && isin2 !== '-' && isin2.startsWith('INF') ? isin2 : null;

        parsed.push({
          schemeCode,
          schemeName: formatSchemeName(schemeName),
          amcName: currentAmc,
          schemeType: currentSchemeType,
          sebiCategory: currentSebiCategory,
          broadCategory: classifyBroadCategory(currentSebiCategory, schemeName),
          plan: normalizePlan(rawPlan, schemeName),
          option: normalizeOption(rawOption, schemeName),
          isinGrowth,
          isinReinvestment,
          nav,
          navDate,
          isEtf: isEtfScheme(schemeName, currentSebiCategory),
          navProvenance: {
            sourceName: 'AMFI India Official Daily NAV Registry',
            sourceUrl: AMFI_NAV_URL,
            observationDate: navDate,
            retrievedAt,
            frequency: 'Daily',
            status: nav !== null ? 'LIVE' : 'UNAVAILABLE',
            unit: 'INR per unit',
          },
        });
      }

      if (parsed.length > 0) {
        this.setCatalog(parsed);
        multiAssetStore.setCachedSnapshot('amfi_mf_catalog_v1', parsed, 6 * 60 * 60 * 1000);
      }
    } catch {
      // Retain empty or stale cache cleanly
    } finally {
      clearTimeout(timer);
    }
  }

  private setCatalog(list: MutualFundSummary[]) {
    // Re-normalize names, categories, and ETF flags even when reading an older cached snapshot
    const normalized = list.map((s) => ({
      ...s,
      schemeName: formatSchemeName(s.schemeName),
      broadCategory: classifyBroadCategory(s.sebiCategory, s.schemeName),
      isEtf: s.isEtf ?? isEtfScheme(s.schemeName, s.sebiCategory),
    }));
    this.schemes = normalized;
    this.byCode = new Map(normalized.map((s) => [s.schemeCode, s]));
    this.byIsin.clear();
    this.byBaseKey.clear();
    for (const s of normalized) {
      if (s.isinGrowth) this.byIsin.set(s.isinGrowth.toUpperCase(), s);
      if (s.isinReinvestment) this.byIsin.set(s.isinReinvestment.toUpperCase(), s);
      if (s.plan === 'Direct' || s.plan === 'Regular') {
        const key = buildSchemeBaseKey(s.amcName, s.schemeName, s.option);
        const bucket = this.byBaseKey.get(key) ?? [];
        bucket.push(s);
        this.byBaseKey.set(key, bucket);
      }
    }
    this.syncedAtMs = Date.now();
  }

  findByIsinSync(isin: string): MutualFundSummary | undefined {
    return this.byIsin.get(isin.trim().toUpperCase());
  }

  findByCodeSync(schemeCode: string): MutualFundSummary | undefined {
    return this.byCode.get(schemeCode.trim());
  }

  private getCachedReturnsSync(schemeCode: string): { return1YPct: number | null; return3YPct: number | null } | null {
    const inMem = this.returnsCache.get(schemeCode);
    if (inMem && Date.now() - inMem.computedAt < 12 * 60 * 60 * 1000) {
      return { return1YPct: inMem.return1YPct, return3YPct: inMem.return3YPct };
    }
    const cached = multiAssetStore.getCachedMfHistory<Record<string, string>, NavPoint[]>(schemeCode);
    if (!cached || cached.series.length < 2) return null;
    const r1 = computeHorizonReturnPct(cached.series, 365).value;
    const r3 = computeHorizonReturnPct(cached.series, 365 * 3).value;
    this.returnsCache.set(schemeCode, { return1YPct: r1, return3YPct: r3, computedAt: Date.now() });
    return { return1YPct: r1, return3YPct: r3 };
  }

  async getBatchReturns(
    schemeCodes: string[]
  ): Promise<Record<string, { return1YPct: number | null; return3YPct: number | null }>> {
    const codes = Array.from(new Set(schemeCodes.map((c) => c.trim()).filter((c) => /^\d+$/.test(c)))).slice(0, 30);
    const out: Record<string, { return1YPct: number | null; return3YPct: number | null }> = {};
    const toFetch: string[] = [];

    for (const code of codes) {
      const cached = this.getCachedReturnsSync(code);
      if (cached) {
        out[code] = cached;
      } else {
        toFetch.push(code);
      }
    }

    // Small bounded concurrency so AMFI/MFAPI stays responsive
    const concurrency = 5;
    for (let i = 0; i < toFetch.length; i += concurrency) {
      const chunk = toFetch.slice(i, i + concurrency);
      await Promise.all(
        chunk.map(async (code) => {
          const { series } = await this.getNavHistory(code, false, 4500);
          if (series.length < 2) {
            out[code] = { return1YPct: null, return3YPct: null };
            return;
          }
          const r1 = computeHorizonReturnPct(series, 365).value;
          const r3 = computeHorizonReturnPct(series, 365 * 3).value;
          this.returnsCache.set(code, { return1YPct: r1, return3YPct: r3, computedAt: Date.now() });
          out[code] = { return1YPct: r1, return3YPct: r3 };
        })
      );
    }

    return out;
  }

  private downsampleSparkline(series: NavPoint[], maxPoints = 24): number[] {
    if (series.length === 0) return [];
    // Use trailing ~3Y window when available so the sparkline matches 3Y CAGR
    const last = series[series.length - 1];
    const cutoffIso = new Date(Date.parse(last.date) - 3 * 365 * 86_400_000).toISOString().slice(0, 10);
    let windowed = series.filter((p) => p.date >= cutoffIso);
    if (windowed.length < 6) windowed = series;
    if (windowed.length <= maxPoints) {
      return windowed.map((p) => Number(p.value.toFixed(4)));
    }
    const out: number[] = [];
    const step = (windowed.length - 1) / (maxPoints - 1);
    for (let i = 0; i < maxPoints; i += 1) {
      const idx = Math.round(i * step);
      out.push(Number(windowed[Math.min(windowed.length - 1, idx)].value.toFixed(4)));
    }
    return out;
  }

  async getTopPerformersShelf(): Promise<MutualFundTopPerformer[]> {
    await this.ensureInitialized();
    const cacheKey = 'mf_top_performers_v1';
    const cached = multiAssetStore.getCachedSnapshot<MutualFundTopPerformer[]>(cacheKey);
    if (cached && cached.length > 0) {
      // Warm in-memory return cache for consistent default directory sort
      for (const item of cached) {
        if (!this.returnsCache.has(item.schemeCode)) {
          this.returnsCache.set(item.schemeCode, {
            return1YPct: item.return1YPct,
            return3YPct: item.return3YPct,
            computedAt: Date.now(),
          });
        }
      }
      return cached;
    }

    const majorAmcPattern = /(parag parikh|ppfas|hdfc|icici|sbi|axis|kotak|nippon|mirae|quant|motilal|uti|dsp|tata|canara|bandhan|edelweiss|franklin|invesco|aditya birla|360 one)/i;
    const basePool = this.schemes.filter(
      (s) => !s.isEtf && s.plan === 'Direct' && s.option === 'Growth' && s.nav !== null && s.nav > 0
    );

    const pickCandidates = (
      predicate: (s: MutualFundSummary, hay: string) => boolean,
      limit = 6
    ): MutualFundSummary[] => {
      const matched = basePool.filter((s) => predicate(s, `${s.sebiCategory} ${s.schemeName}`.toLowerCase()));
      // Prioritize schemes with already-cached returns, then major AMCs
      matched.sort((a, b) => {
        const ac = this.returnsCache.has(a.schemeCode) ? 2 : 0;
        const bc = this.returnsCache.has(b.schemeCode) ? 2 : 0;
        if (ac !== bc) return bc - ac;
        const am = majorAmcPattern.test(a.amcName) ? 1 : 0;
        const bm = majorAmcPattern.test(b.amcName) ? 1 : 0;
        if (am !== bm) return bm - am;
        return a.schemeName.localeCompare(b.schemeName);
      });
      // Diversify by AMC so one AMC doesn't monopolize candidate slots
      const picked: MutualFundSummary[] = [];
      const seenAmcs = new Set<string>();
      for (const s of matched) {
        if (picked.length >= limit) break;
        if (!seenAmcs.has(s.amcName)) {
          seenAmcs.add(s.amcName);
          picked.push(s);
        }
      }
      for (const s of matched) {
        if (picked.length >= limit) break;
        if (!picked.some((p) => p.schemeCode === s.schemeCode)) picked.push(s);
      }
      return picked;
    };

    const equityCandidates = pickCandidates(
      (s, hay) =>
        s.broadCategory === 'Equity' &&
        (hay.includes('flexi cap') || hay.includes('mid cap') || hay.includes('small cap') || hay.includes('large') || hay.includes('multi cap')) &&
        !hay.includes('elss'),
      8
    );
    const elssCandidates = pickCandidates(
      (_s, hay) => hay.includes('elss') || hay.includes('tax saver'),
      6
    );
    const debtCandidates = pickCandidates(
      (s, hay) =>
        s.broadCategory === 'Debt' &&
        (hay.includes('corporate bond') || hay.includes('gilt') || hay.includes('dynamic') || hay.includes('banking and psu') || hay.includes('short duration')),
      6
    );
    const lowVolCandidates = pickCandidates(
      (s, hay) =>
        hay.includes('arbitrage') ||
        hay.includes('liquid') ||
        hay.includes('ultra short') ||
        hay.includes('money market') ||
        (s.broadCategory === 'Debt' && hay.includes('low duration')),
      6
    );

    const uniqueCodes = Array.from(
      new Set([
        ...equityCandidates.map((s) => s.schemeCode),
        ...elssCandidates.map((s) => s.schemeCode),
        ...debtCandidates.map((s) => s.schemeCode),
        ...lowVolCandidates.map((s) => s.schemeCode),
      ])
    );

    interface EvaluatedCandidate {
      scheme: MutualFundSummary;
      return3YPct: number | null;
      return1YPct: number | null;
      volatilityPct: number | null;
      sparkline: number[];
    }

    const evaluatedMap = new Map<string, EvaluatedCandidate>();
    const concurrency = 6;
    for (let i = 0; i < uniqueCodes.length; i += concurrency) {
      const chunk = uniqueCodes.slice(i, i + concurrency);
      await Promise.all(
        chunk.map(async (code) => {
          const scheme = this.byCode.get(code);
          if (!scheme) return;
          const { series } = await this.getNavHistory(code, false, 4500);
          if (series.length < 30) return;
          const r1 = computeHorizonReturnPct(series, 365).value;
          const r3 = computeHorizonReturnPct(series, 365 * 3).value;
          const risk = computeFundRiskMetrics(series, [], 6.25);
          if (r3 === null && r1 === null) return;
          evaluatedMap.set(code, {
            scheme,
            return3YPct: r3,
            return1YPct: r1,
            volatilityPct: risk.volatilityPct,
            sparkline: this.downsampleSparkline(series, 24),
          });
        })
      );
    }

    const toPerformer = (
      bucketId: TopPerformerBucketId,
      bucketLabel: string,
      winner: EvaluatedCandidate | undefined
    ): MutualFundTopPerformer | null => {
      if (!winner) return null;
      return {
        bucketId,
        bucketLabel,
        schemeCode: winner.scheme.schemeCode,
        schemeName: winner.scheme.schemeName,
        amcName: winner.scheme.amcName,
        broadCategory: winner.scheme.broadCategory,
        plan: winner.scheme.plan,
        option: winner.scheme.option,
        return3YPct: winner.return3YPct,
        return1YPct: winner.return1YPct,
        volatilityPct: winner.volatilityPct,
        sparkline: winner.sparkline,
      };
    };

    const usedCodes = new Set<string>();
    const pickBest = (
      pool: MutualFundSummary[],
      sorter: (a: EvaluatedCandidate, b: EvaluatedCandidate) => number,
      require3Y = true
    ): EvaluatedCandidate | undefined => {
      const items = pool
        .map((s) => evaluatedMap.get(s.schemeCode))
        .filter((x): x is EvaluatedCandidate => Boolean(x))
        .filter((x) => !usedCodes.has(x.scheme.schemeCode))
        .filter((x) => (!require3Y || (x.return3YPct !== null && Number.isFinite(x.return3YPct))));
      items.sort(sorter);
      const top = items[0];
      if (top) usedCodes.add(top.scheme.schemeCode);
      return top;
    };

    const bestEquity = pickBest(
      equityCandidates,
      (a, b) => (b.return3YPct ?? -999) - (a.return3YPct ?? -999),
      true
    );
    const bestElss = pickBest(
      elssCandidates,
      (a, b) => (b.return3YPct ?? -999) - (a.return3YPct ?? -999),
      true
    );
    const bestDebt = pickBest(
      debtCandidates,
      (a, b) => (b.return3YPct ?? -999) - (a.return3YPct ?? -999),
      true
    );
    const lowestVol = pickBest(
      lowVolCandidates,
      (a, b) => {
        const va = a.volatilityPct ?? 999;
        const vb = b.volatilityPct ?? 999;
        if (va !== vb) return va - vb;
        return (b.return3YPct ?? -999) - (a.return3YPct ?? -999);
      },
      true
    );

    const results = [
      toPerformer('best_equity_3y', 'Best 3Y Equity', bestEquity),
      toPerformer('top_elss', 'Top Tax Savers (ELSS)', bestElss),
      toPerformer('top_debt', 'Top Debt Funds', bestDebt),
      toPerformer('lowest_volatility', 'Lowest Volatility', lowestVol),
    ].filter((x): x is MutualFundTopPerformer => x !== null);

    if (results.length > 0) {
      multiAssetStore.setCachedSnapshot(cacheKey, results, 4 * 60 * 60 * 1000);
    }
    return results;
  }

  async queryDirectory(params: {
    q?: string;
    broadCategory?: string;
    sebiCategory?: string;
    amc?: string;
    plan?: string;
    option?: string;
    etfFilter?: string;
    quickFilter?: string;
    codes?: string[];
    sortBy?: string;
    page?: number;
    pageSize?: number;
  }) {
    await this.ensureInitialized();
    const q = (params.q ?? '').trim().toLowerCase();
    const broad = params.broadCategory && params.broadCategory !== 'All' ? params.broadCategory : null;
    const sebi = params.sebiCategory && params.sebiCategory !== 'All' ? params.sebiCategory : null;
    const amc = params.amc && params.amc !== 'All' ? params.amc : null;
    const plan = params.plan && params.plan !== 'All' ? params.plan : null;
    const option = params.option && params.option !== 'All' ? params.option : null;
    const etfFilter = params.etfFilter === 'only' || params.etfFilter === 'exclude' ? params.etfFilter : 'all';
    const quickFilter = (params.quickFilter ?? '').trim().toLowerCase();
    const codesSet =
      params.codes && params.codes.length > 0
        ? new Set(params.codes.map((c) => c.trim()).filter(Boolean))
        : null;
    const sortBy = (params.sortBy ?? 'return_3y').trim();

    const broadSet = new Set<string>();
    const sebiSet = new Set<string>();
    const amcSet = new Set<string>();

    const filtered: MutualFundSummary[] = [];
    for (const s of this.schemes) {
      broadSet.add(s.broadCategory);
      sebiSet.add(s.sebiCategory);
      amcSet.add(s.amcName);

      if (codesSet && !codesSet.has(s.schemeCode)) continue;
      if (etfFilter === 'exclude' && s.isEtf) continue;
      if (etfFilter === 'only' && !s.isEtf) continue;
      if (broad && s.broadCategory !== broad) continue;
      if (sebi && s.sebiCategory !== sebi) continue;
      if (amc && s.amcName !== amc) continue;
      if (plan && s.plan !== plan) continue;
      if (option && s.option !== option) continue;

      if (quickFilter === 'elss') {
        const hay = `${s.sebiCategory} ${s.schemeName}`.toLowerCase();
        if (!hay.includes('elss')) continue;
      } else if (quickFilter === 'balanced_hybrid') {
        const hay = `${s.sebiCategory} ${s.schemeName}`.toLowerCase();
        if (!hay.includes('balanced') && !hay.includes('aggressive hybrid')) continue;
      } else if (quickFilter === 'beat_fd') {
        const hay = `${s.sebiCategory} ${s.schemeName}`.toLowerCase();
        const isBeatFd =
          s.broadCategory === 'Debt' ||
          hay.includes('arbitrage') ||
          hay.includes('equity savings') ||
          hay.includes('dynamic bond') ||
          hay.includes('balanced hybrid');
        if (!isBeatFd) continue;
      } else if (quickFilter === 'wealth_5y') {
        const hay = `${s.sebiCategory} ${s.schemeName}`.toLowerCase();
        const isWealth =
          s.broadCategory === 'Equity' &&
          (hay.includes('flexi cap') ||
            hay.includes('multi cap') ||
            hay.includes('large cap') ||
            hay.includes('large & mid') ||
            hay.includes('mid cap') ||
            hay.includes('small cap'));
        if (!isWealth) continue;
      }

      if (q) {
        const hay = `${s.schemeCode} ${s.schemeName} ${s.amcName} ${s.isinGrowth ?? ''} ${s.isinReinvestment ?? ''} ${s.sebiCategory}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filtered.push(s);
    }

    // For compact filtered sets (e.g., Saved watchlist), ensure SQLite-cached returns are hydrated before sorting
    if ((sortBy === 'return_3y' || sortBy === 'return_1y') && filtered.length <= 60) {
      for (const s of filtered) {
        if (!this.returnsCache.has(s.schemeCode)) {
          this.getCachedReturnsSync(s.schemeCode);
        }
      }
    }

    // Default sort by 3Y Return (High -> Low), keeping Direct + Growth prioritized as tie-breaker
    filtered.sort((a, b) => {
      if (sortBy === 'name_asc') return a.schemeName.localeCompare(b.schemeName);
      if (sortBy === 'return_1y') {
        const ra = this.returnsCache.get(a.schemeCode)?.return1YPct;
        const rb = this.returnsCache.get(b.schemeCode)?.return1YPct;
        const aVal = typeof ra === 'number' && Number.isFinite(ra) ? ra : -9999;
        const bVal = typeof rb === 'number' && Number.isFinite(rb) ? rb : -9999;
        if (aVal !== bVal) return bVal - aVal;
      } else if (sortBy === 'return_3y') {
        const ra = this.returnsCache.get(a.schemeCode)?.return3YPct;
        const rb = this.returnsCache.get(b.schemeCode)?.return3YPct;
        const aVal = typeof ra === 'number' && Number.isFinite(ra) ? ra : -9999;
        const bVal = typeof rb === 'number' && Number.isFinite(rb) ? rb : -9999;
        if (aVal !== bVal) return bVal - aVal;
      }

      if (q) {
        const aExact = a.schemeCode === q || a.isinGrowth?.toLowerCase() === q ? 1 : 0;
        const bExact = b.schemeCode === q || b.isinGrowth?.toLowerCase() === q ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
      }
      const aScore = (a.plan === 'Direct' ? 2 : 0) + (a.option === 'Growth' ? 1 : 0);
      const bScore = (b.plan === 'Direct' ? 2 : 0) + (b.option === 'Growth' ? 1 : 0);
      if (aScore !== bScore) return bScore - aScore;
      return a.schemeName.localeCompare(b.schemeName);
    });

    const pageSize = Math.min(80, Math.max(10, Number(params.pageSize) || 30));
    const totalMatching = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
    const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
    const start = (page - 1) * pageSize;

    const pageItems = filtered.slice(start, start + pageSize).map((s) => {
      const ret = this.getCachedReturnsSync(s.schemeCode);
      return {
        ...s,
        return1YPct: ret ? ret.return1YPct : undefined,
        return3YPct: ret ? ret.return3YPct : undefined,
      };
    });

    return {
      totalSchemes: this.schemes.length,
      totalAmcs: amcSet.size,
      totalMatching,
      page,
      pageSize,
      totalPages,
      items: pageItems,
      facets: {
        broadCategories: Array.from(broadSet).sort(),
        sebiCategories: Array.from(sebiSet).sort(),
        amcs: Array.from(amcSet).sort(),
      },
      latestNavDate: this.schemes.reduce<string | null>((max, s) => {
        if (!s.navDate) return max;
        return !max || s.navDate > max ? s.navDate : max;
      }, null),
    };
  }

  async getNavHistory(
    schemeCode: string,
    forceRefresh = false,
    timeoutMs = 9000
  ): Promise<{
    series: NavPoint[];
    meta: Record<string, string> | null;
  }> {
    const cleanCode = schemeCode.trim();
    if (!forceRefresh) {
      const cached = multiAssetStore.getCachedMfHistory<Record<string, string>, NavPoint[]>(cleanCode);
      if (cached && cached.series.length > 0) {
        return cached;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${MFAPI_BASE_URL}/${encodeURIComponent(cleanCode)}`, {
        headers: { 'User-Agent': BROWSER_UA },
        signal: controller.signal,
      });
      if (!res.ok) return { series: [], meta: null };
      const json = (await res.json()) as {
        meta?: Record<string, string>;
        data?: Array<{ date?: string; nav?: string }>;
      };

      const series: NavPoint[] = [];
      for (const row of json.data ?? []) {
        const iso = normalizeAmfiDateToIso(row.date);
        const val = Number(row.nav);
        if (iso && Number.isFinite(val) && val > 0) {
          series.push({ date: iso, value: Number(val.toFixed(4)) });
        }
      }
      series.sort((a, b) => a.date.localeCompare(b.date));
      const meta = json.meta ?? null;
      if (series.length > 0) {
        multiAssetStore.setCachedMfHistory(cleanCode, meta ?? {}, series);
        const r1 = computeHorizonReturnPct(series, 365).value;
        const r3 = computeHorizonReturnPct(series, 365 * 3).value;
        this.returnsCache.set(cleanCode, { return1YPct: r1, return3YPct: r3, computedAt: Date.now() });
      }
      return { series, meta };
    } catch {
      return { series: [], meta: null };
    } finally {
      clearTimeout(timer);
    }
  }

  private async getBenchmarkSeries(symbol: string): Promise<{ points: NavPoint[]; isUnavailable: boolean; unavailableNote?: string }> {
    const existing = this.benchmarkCache.get(symbol);
    if (existing && Date.now() - existing.fetchedAt < 60 * 60 * 1000) {
      const valid = hasBenchmarkVariance(existing.points);
      return valid
        ? { points: existing.points, isUnavailable: false }
        : { points: [], isUnavailable: true, unavailableNote: 'Benchmark history unavailable' };
    }
    const chart = await fetchYahooChart(symbol, '10y', '1d');
    const ts = chart?.timestamp ?? [];
    // Prefer adjusted close so dividend-reinvesting ETFs (e.g. LIQUIDBEES.NS) reflect true total return
    const adjCloses = chart?.indicators?.adjclose?.[0]?.adjclose ?? [];
    const rawCloses = chart?.indicators?.quote?.[0]?.close ?? [];
    const priceArr = adjCloses.length === ts.length && adjCloses.some((v) => typeof v === 'number' && v > 0)
      ? adjCloses
      : rawCloses;

    const points: NavPoint[] = [];
    for (let i = 0; i < ts.length; i += 1) {
      const c = priceArr[i];
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        const dt = new Date(ts[i] * 1000).toISOString().slice(0, 10);
        points.push({ date: dt, value: Number(c.toFixed(4)) });
      }
    }

    if (points.length === 0 || !hasBenchmarkVariance(points)) {
      this.benchmarkCache.set(symbol, { fetchedAt: Date.now(), points: [] });
      return {
        points: [],
        isUnavailable: true,
        unavailableNote: 'Benchmark history unavailable',
      };
    }

    this.benchmarkCache.set(symbol, { fetchedAt: Date.now(), points });
    return { points, isUnavailable: false };
  }

  private async computeCounterpart(
    scheme: MutualFundSummary,
    navSeries: NavPoint[]
  ): Promise<DirectRegularCounterpart | null> {
    if ((scheme.plan !== 'Direct' && scheme.plan !== 'Regular') || navSeries.length < 30) {
      return null;
    }
    const key = buildSchemeBaseKey(scheme.amcName, scheme.schemeName, scheme.option);
    const candidates = this.byBaseKey.get(key) ?? [];
    const oppositePlan = scheme.plan === 'Direct' ? 'Regular' : 'Direct';
    const match = candidates.find(
      (c) => c.schemeCode !== scheme.schemeCode && c.plan === oppositePlan
    );
    if (!match) return null;

    const { series: otherSeries } = await this.getNavHistory(match.schemeCode, false, 4500);
    if (otherSeries.length < 30) return null;

    const directScheme = scheme.plan === 'Direct' ? scheme : match;
    const regularScheme = scheme.plan === 'Regular' ? scheme : match;
    const directSeries = scheme.plan === 'Direct' ? navSeries : otherSeries;
    const regularSeries = scheme.plan === 'Regular' ? navSeries : otherSeries;

    const directEnd = directSeries[directSeries.length - 1];
    const regularEnd = regularSeries[regularSeries.length - 1];
    const commonEndDate = directEnd.date <= regularEnd.date ? directEnd.date : regularEnd.date;

    const directStartDate = directSeries[0].date;
    const regularStartDate = regularSeries[0].date;
    const commonStartDate = directStartDate >= regularStartDate ? directStartDate : regularStartDate;
    const availableDays = diffDaysUTC(commonStartDate, commonEndDate) ?? 0;
    if (availableDays < 365) return null;

    // Choose cleanest overlapping horizon: 5Y -> 3Y -> 1Y
    const horizonYearsUsed = availableDays >= 365 * 5 ? 5 : availableDays >= 365 * 3 ? 3 : 1;
    const targetDays = Math.round(horizonYearsUsed * 365.25);
    const endDateMs = Date.parse(commonEndDate);
    const startTargetIso = new Date(endDateMs - targetDays * 86_400_000).toISOString().slice(0, 10);

    const dEndPt = findNearestPointOnOrBefore(directSeries, commonEndDate, 10);
    const rEndPt = findNearestPointOnOrBefore(regularSeries, commonEndDate, 10);
    const dStartPt = findNearestPointOnOrBefore(directSeries, startTargetIso, 15);
    const rStartPt = findNearestPointOnOrBefore(regularSeries, startTargetIso, 15);
    if (!dEndPt || !rEndPt || !dStartPt || !rStartPt) return null;

    const dDays = diffDaysUTC(dStartPt.date, dEndPt.date) ?? 0;
    const rDays = diffDaysUTC(rStartPt.date, rEndPt.date) ?? 0;
    const directCagrPct = computeCagrPct(dStartPt.value, dEndPt.value, dDays);
    const regularCagrPct = computeCagrPct(rStartPt.value, rEndPt.value, rDays);
    if (directCagrPct === null || regularCagrPct === null) return null;

    const annualGapPct = Number((directCagrPct - regularCagrPct).toFixed(2));
    // Only show when Direct >= Regular or meaningful real spread exists
    const estimated10YSipImpactInr = estimateSipFutureValueGap(10000, directCagrPct, regularCagrPct, 10);

    return {
      directSchemeCode: directScheme.schemeCode,
      directSchemeName: directScheme.schemeName,
      regularSchemeCode: regularScheme.schemeCode,
      regularSchemeName: regularScheme.schemeName,
      horizonYearsUsed,
      directCagrPct,
      regularCagrPct,
      annualGapPct,
      estimated10YSipImpactInr,
      overlapStartDate: dStartPt.date >= rStartPt.date ? dStartPt.date : rStartPt.date,
      overlapEndDate: commonEndDate,
    };
  }

  async getSchemeDetail(schemeCode: string, forceRefresh = false): Promise<MutualFundDetailResponse | null> {
    await this.ensureInitialized();
    const retrievedAt = new Date().toISOString();
    const { series: navSeries, meta } = await this.getNavHistory(schemeCode, forceRefresh);
    let scheme = this.byCode.get(schemeCode.trim());

    if (!scheme && meta?.scheme_code) {
      const latestPt = navSeries[navSeries.length - 1];
      const cat = meta.scheme_category || 'Uncategorized';
      const name = meta.scheme_name || `Scheme ${schemeCode}`;
      scheme = {
        schemeCode: String(meta.scheme_code),
        schemeName: formatSchemeName(name),
        amcName: meta.fund_house || 'SEBI Registered AMC',
        schemeType: meta.scheme_type || 'Open Ended Schemes',
        sebiCategory: cat,
        broadCategory: classifyBroadCategory(cat, name),
        plan: normalizePlan('', name),
        option: normalizeOption('', name),
        isinGrowth: meta.isin_growth || null,
        isinReinvestment: meta.isin_div_reinvestment || null,
        nav: latestPt?.value ?? null,
        navDate: latestPt?.date ?? null,
        isEtf: isEtfScheme(name, cat),
        navProvenance: {
          sourceName: 'MFAPI / AMFI India NAV Archive',
          sourceUrl: `${MFAPI_BASE_URL}/${schemeCode}`,
          observationDate: latestPt?.date ?? null,
          retrievedAt,
          frequency: 'Daily',
          status: latestPt ? 'HISTORICAL' : 'UNAVAILABLE',
        },
      };
    }

    if (!scheme) return null;

    const benchmarkSpec = pickBenchmarkForScheme(
      scheme.sebiCategory,
      scheme.schemeName,
      scheme.broadCategory
    );
    const [benchmarkResult, directRegularCounterpart] = await Promise.all([
      this.getBenchmarkSeries(benchmarkSpec.symbol),
      this.computeCounterpart(scheme, navSeries),
    ]);
    const benchmarkSeries = benchmarkResult.points;

    const periodicReturns = computePeriodicReturnsTable(navSeries, benchmarkSeries);
    const calendarYearReturns = computeCalendarYearReturns(navSeries, benchmarkSeries);
    const rollingReturns = computeRollingReturnsStats(navSeries, benchmarkSeries);
    const riskMetrics = computeFundRiskMetrics(navSeries, benchmarkSeries, 6.25);

    const categoryPeers = this.schemes
      .filter(
        (s) =>
          s.schemeCode !== scheme!.schemeCode &&
          s.sebiCategory === scheme!.sebiCategory &&
          s.plan === scheme!.plan &&
          s.option === scheme!.option
      )
      .slice(0, 8)
      .map((p) => ({
        schemeCode: p.schemeCode,
        schemeName: p.schemeName,
        amcName: p.amcName,
        plan: p.plan,
        option: p.option,
        nav: p.nav,
        navDate: p.navDate,
      }));

    const riskRay = evaluateMutualFundRiskRay({
      schemeCode: scheme.schemeCode,
      broadCategory: scheme.broadCategory,
      volatilityPct: riskMetrics.volatilityPct,
      maxDrawdownPct: riskMetrics.maxDrawdownPct,
      downsideCapturePct: riskMetrics.downsideCapturePct,
      sharpeRatio: riskMetrics.sharpeRatio,
      expenseRatioPct: null,
      topHoldingsWeightPct: null,
      navAsOfDate: scheme.navDate,
      disclosureAsOfDate: null,
    });

    const amcSchemesCount = this.schemes.filter((s) => s.amcName === scheme!.amcName).length;
    const sharkItems: MultiAssetSharkLensItem[] = [
      {
        id: `mf-amc-${scheme.schemeCode}`,
        title: `${scheme.amcName} Registered Scheme Footprint`,
        actorOrSource: scheme.amcName,
        evidenceClass: 'AGGREGATE MARKET FLOW',
        direction: 'DISCLOSED POSITION',
        metricValue: `${amcSchemesCount} AMFI Plans`,
        reportDate: scheme.navDate,
        filingLag: 'Daily NAV · Monthly T+10 Portfolio',
        sourceName: 'AMFI India Official Registry',
        sourceUrl: 'https://www.amfiindia.com/',
        summary: `${scheme.amcName} operates ${amcSchemesCount} registered schemes/plans in the live AMFI NAV feed under SEBI Mutual Fund regulations.`,
      },
      {
        id: `mf-cat-${scheme.schemeCode}`,
        title: `SEBI Category Flow & Risk Capture Profile (${scheme.sebiCategory})`,
        actorOrSource: 'NorthMan Institutional Flow Classifier',
        evidenceClass: 'DERIVED INSTITUTIONAL SIGNAL',
        direction:
          riskMetrics.upsideCapturePct !== null &&
          riskMetrics.downsideCapturePct !== null &&
          riskMetrics.upsideCapturePct > riskMetrics.downsideCapturePct
            ? 'INFLOW / ACCUMULATION'
            : 'NEUTRAL',
        metricValue:
          riskMetrics.upsideCapturePct !== null && riskMetrics.downsideCapturePct !== null
            ? `Up ${riskMetrics.upsideCapturePct}% / Dn ${riskMetrics.downsideCapturePct}%`
            : 'Insufficient series',
        reportDate: scheme.navDate,
        filingLag: 'Calculated daily from AMFI NAV',
        sourceName: 'NorthMan Quant Engine',
        summary:
          'Institutional allocators evaluate upside/downside capture and trailing Sharpe ratios to track style consistency across market regimes.',
      },
    ];

    return {
      scheme,
      benchmark: {
        symbol: benchmarkSpec.symbol,
        name: benchmarkSpec.name,
        isUnavailable: benchmarkResult.isUnavailable,
        unavailableNote: benchmarkResult.unavailableNote,
        provenance: {
          sourceName: 'Yahoo Finance Benchmark Index Series',
          observationDate: benchmarkSeries[benchmarkSeries.length - 1]?.date ?? null,
          retrievedAt,
          frequency: 'Daily',
          status: !benchmarkResult.isUnavailable && benchmarkSeries.length > 0 ? 'DELAYED' : 'UNAVAILABLE',
          note: benchmarkResult.unavailableNote,
        },
      },
      directRegularCounterpart,
      navSeries,
      benchmarkSeries,
      periodicReturns,
      calendarYearReturns,
      rollingReturns,
      riskMetrics,
      schemeDetails: {
        expenseRatioPct: null,
        expenseRatioStatus: 'UNAVAILABLE',
        aumCr: null,
        aumStatus: 'UNAVAILABLE',
        exitLoad: null,
        fundManager: null,
        disclosedAsOf: null,
        sourceNote:
          'AMFI daily feeds verify NAV, ISIN, Plan (Direct/Regular), Option (Growth/IDCW), and SEBI category. Expense ratio, AUM, and fund manager names require monthly AMC factsheet parsing and are marked UNAVAILABLE rather than estimated.',
      },
      portfolioDisclosure: {
        status: 'UNAVAILABLE',
        asOfDate: null,
        sourceName: 'AMC / SEBI T+10 Monthly Portfolio Disclosure',
        equityPct: null,
        debtPct: null,
        cashPct: null,
        topHoldings: [],
        sectorWeights: [],
        marketCapWeights: [],
        creditWeights: [],
        unavailableReason:
          'Scheme-level monthly equity/debt holding Excel sheets are published individually by each AMC under SEBI T+10 regulations and are not fabricated.',
      },
      categoryPeers,
      riskRay,
      sharkLens: {
        assetClass: 'mutual_fund',
        instrumentLabel: scheme.schemeName,
        retrievedAt,
        availabilityNote:
          'AMC-level monthly equity portfolio buying/selling is published under SEBI T+10 guidelines; aggregate scheme metadata and AMFI flows are live.',
        items: sharkItems,
      },
    };
  }

  async compareSchemes(schemeCodes: string[]): Promise<MutualFundComparisonResponse> {
    const cleanCodes = Array.from(new Set(schemeCodes.map((c) => c.trim()).filter(Boolean))).slice(0, 5);
    const details = (await Promise.all(cleanCodes.map((c) => this.getSchemeDetail(c)))).filter(
      (d): d is MutualFundDetailResponse => d !== null
    );

    const categories = new Set(details.map((d) => d.scheme.sebiCategory));
    const plans = new Set(details.map((d) => d.scheme.plan));

    const categoryMismatchWarning =
      categories.size > 1
        ? `Comparing across ${categories.size} distinct SEBI categories (${Array.from(categories).join(', ')}). Risk-return rankings are not apples-to-apples across categories.`
        : null;

    const planMismatchWarning =
      plans.size > 1
        ? 'Selection mixes Direct and Regular plans. Regular plans carry distributor trail commissions and naturally display lower NAV returns.'
        : null;

    const correlationMatrix: MutualFundComparisonResponse['correlationMatrix'] = [];
    const overlapAnalysis: MutualFundComparisonResponse['overlapAnalysis'] = [];
    for (let i = 0; i < details.length; i += 1) {
      for (let j = i + 1; j < details.length; j += 1) {
        const a = details[i];
        const b = details[j];
        const corr = computeCorrelationBetweenSeries(a.navSeries, b.navSeries);
        correlationMatrix.push({
          schemeA: a.scheme.schemeCode,
          schemeB: b.scheme.schemeCode,
          correlation: corr,
        });
        overlapAnalysis.push({
          schemeA: a.scheme.schemeCode,
          schemeB: b.scheme.schemeCode,
          overlapPct: null,
          note:
            corr !== null
              ? `Exact constituent holdings disclosure unavailable; daily NAV return correlation is ${corr.toFixed(2)}.`
              : 'Insufficient disclosed holdings and overlapping NAV series.',
        });
      }
    }

    return {
      schemes: details,
      categoryMismatchWarning,
      planMismatchWarning,
      correlationMatrix,
      overlapAnalysis,
    };
  }
}

export const mutualFundService = new MutualFundService();
