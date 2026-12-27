import { classifyEconomiaIndicator, computePeriodSortKey } from '../economiaCategories.ts';
import { ProviderQuotaGuard, economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  DiscoveredObservationBatch,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const UN_SDG_BASE = 'https://unstats.un.org/sdgapi/v1/sdg';
const sdgQuota = new ProviderQuotaGuard('un_sdg', 800, undefined, 20);

export const CURATED_UN_SDG_SERIES: Array<{
  code: string;
  title: string;
  unit: string;
  goal: string;
  categoryHint: string;
}> = [
  {
    code: 'SI_POV_DAY1',
    title: 'Proportion of population below international poverty line (%)',
    unit: '%',
    goal: '1',
    categoryHint: 'poverty social development',
  },
  {
    code: 'EG_ACS_ELEC',
    title: 'Proportion of population with access to electricity (%)',
    unit: '%',
    goal: '7',
    categoryHint: 'electricity energy infrastructure',
  },
  {
    code: 'SH_H2O_SAFE',
    title: 'Proportion of population using safely managed drinking water services (%)',
    unit: '%',
    goal: '6',
    categoryHint: 'drinking water sanitation development',
  },
];

export const UN_STATS_META: EconomiaProviderMeta = {
  id: 'un_sdg',
  name: 'UN Statistics Division (SDG Global Database)',
  shortName: 'UN Stats',
  description:
    'United Nations Sustainable Development Goals API providing internationally harmonised series across poverty, health, education, labour, infrastructure, and environment.',
  officialUrl: 'https://unstats.un.org/sdgs/',
  docsUrl: 'https://unstats.un.org/sdgapi/swagger/',
  termsUrl: 'https://www.un.org/en/about-us/terms-of-use',
  authRequirement: 'none',
  envVarName: null,
  defaultStatus: 'verified_live',
  rightsClassification: 'redistributable_with_attribution',
  canPublicDisplay: true,
  canExport: true,
  licenseLabel: 'UN Open Data (Attribution)',
  attributionText: 'Source: UN Statistics Division, Global SDG Indicators Database.',
  rateLimitNote: 'Public REST API; metadata discovery and bounded total-slice series retrieval verified.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: true,
    dataflowDiscovery: false,
    indicatorDiscovery: true,
    countryDiscovery: false,
    seriesDiscovery: false,
    observationFetch: true,
    pagination: true,
    historicalSelection: true,
    incrementalRefresh: true,
    provenanceMetadata: true,
  },
};

let sdgSeriesCache: Map<string, DiscoveredIndicator> | null = null;

export function normalizeUnSdgObservationRows(
  rows: Array<Record<string, unknown>>,
  sourceIndicatorId: string,
  options: { startYear?: number; endYear?: number } = {}
): DiscoveredObservationBatch[] {
  const startYear = options.startYear ?? 2000;
  const endYear = options.endYear ?? new Date().getFullYear();
  const grouped = new Map<string, DiscoveredObservationBatch>();
  const seenPeriodBySeries = new Map<string, Set<string>>();

  for (const r of rows) {
    const dims = (r.dimensions as Record<string, string> | undefined) ?? {};
    // Keep national/headline totals only when disaggregated dimensions are present
    if (dims.Age && !/^(ALLAGE|_T|TOTAL)$/i.test(dims.Age)) continue;
    if (dims.Sex && !/^(BOTHSEX|_T|TOTAL)$/i.test(dims.Sex)) continue;
    if (dims.Location && !/^(ALLAREA|_T|TOTAL)$/i.test(dims.Location)) continue;

    const geoAreaCode = String(r.geoAreaCode ?? '').trim();
    const geoAreaName = String(r.geoAreaName ?? geoAreaCode).trim();
    if (!geoAreaCode || !/^\d{1,3}$/.test(geoAreaCode)) continue;

    const yr = Number(r.timePeriodStart);
    if (!Number.isFinite(yr) || yr < startYear || yr > endYear) continue;
    const period = String(yr);

    const rawVal = r.value;
    let valueNum: number | null = null;
    if (rawVal === null || rawVal === undefined || rawVal === '') {
      valueNum = null;
    } else {
      const parsed = Number(rawVal);
      valueNum = Number.isFinite(parsed) ? parsed : Number.NaN;
    }

    const paddedM49 = geoAreaCode.padStart(3, '0');
    const seriesId = `un_sdg:${sourceIndicatorId}:${paddedM49}`;
    let seenPeriods = seenPeriodBySeries.get(seriesId);
    if (!seenPeriods) {
      seenPeriods = new Set();
      seenPeriodBySeries.set(seriesId, seenPeriods);
    }
    if (seenPeriods.has(period)) continue;
    seenPeriods.add(period);

    const attrs = (r.attributes as Record<string, string> | undefined) ?? {};
    const rawUnit = attrs.Units ? String(attrs.Units).trim() : null;
    const unit = rawUnit === 'PERCENT' ? '%' : rawUnit;
    const title = String(r.seriesDescription ?? sourceIndicatorId).trim();

    let batch = grouped.get(seriesId);
    if (!batch) {
      batch = {
        series: {
          id: seriesId,
          indicatorId: `un_sdg:${sourceIndicatorId}`,
          entityId: paddedM49, // resolved via iso_numeric / m49_code in economiaStore
          providerId: UN_STATS_META.id,
          sourceSeriesId: `${sourceIndicatorId}.${paddedM49}`,
          title: `${title} — ${geoAreaName}`,
          frequency: 'Annual',
          unit,
          currency: null,
          seasonalAdjustment: null,
          methodology: r.source ? String(r.source).trim() : 'UN SDG Global Database',
          dimensions: dims,
          rightsClassification: UN_STATS_META.rightsClassification,
          canExport: true,
          attributionText: UN_STATS_META.attributionText,
        },
        observations: [],
      };
      grouped.set(seriesId, batch);
    }

    const nature = typeof attrs.Nature === 'string' ? attrs.Nature.trim().toUpperCase() : '';
    const statusFlag: DiscoveredObservationBatch['observations'][number]['statusFlag'] =
      nature === 'E' || nature === 'M'
        ? 'estimate'
        : nature === 'P'
          ? 'provisional'
          : nature === 'F'
            ? 'forecast'
            : nature === 'C' || nature === 'CA' || nature === 'G'
              ? 'official'
              : 'unknown';

    batch.observations.push({
      period,
      periodSort: computePeriodSortKey(period),
      valueNum,
      valueText: null,
      unit,
      currency: null,
      statusFlag,
      obsFlags: nature ? `UN SDG Nature=${nature}` : null,
      publicationDate: null,
      vintageId: 'latest',
    });
  }

  return [...grouped.values()];
}

export const unStatsAdapter: EconomiaProviderAdapter = {
  meta: UN_STATS_META,

  async checkHealth() {
    const start = Date.now();
    try {
      const res = await economiaFetch(UN_STATS_META.id, `${UN_SDG_BASE}/GeoArea/List`, {
        timeoutMs: 10_000,
        maxRetries: 1,
      });
      const json = (await res.json()) as unknown[];
      const ok = Array.isArray(json) && json.length > 0;
      return {
        ok,
        status: ok ? 'verified_live' : 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: ok ? `UN SDG API operational (${json.length} geo areas)` : 'Unexpected payload',
      };
    } catch (err) {
      return {
        ok: false,
        status: 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: (err as Error).message,
      };
    }
  },

  async discoverDatasets(): Promise<DiscoveredDataset[]> {
    return [
      {
        id: 'un_sdg:global_sdg',
        providerId: UN_STATS_META.id,
        sourceDatasetId: 'SDG_GLOBAL',
        title: 'UN Global SDG Indicators Database',
        description: 'Official UN Statistics Division series across the 17 Sustainable Development Goals.',
        updateFrequency: 'Annual',
        sourceUpdatedAt: null,
        rightsClassification: UN_STATS_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: UN_STATS_META.licenseLabel,
        attributionText: UN_STATS_META.attributionText,
        sourceUrl: 'https://unstats.un.org/sdgs/dataportal',
      },
    ];
  },

  async fetchIndicatorMetadata(sourceIndicatorId: string): Promise<DiscoveredIndicator | null> {
    const clean = sourceIndicatorId.trim();
    const curated = CURATED_UN_SDG_SERIES.find((s) => s.code === clean);
    if (curated) {
      return {
        id: `un_sdg:${curated.code}`,
        providerId: UN_STATS_META.id,
        datasetId: 'un_sdg:global_sdg',
        sourceIndicatorId: curated.code,
        title: curated.title,
        description: `UN SDG Goal ${curated.goal} official indicator (${curated.code}).`,
        unit: curated.unit,
        unitConcept: curated.unit,
        categoryId: classifyEconomiaIndicator(curated.title, curated.categoryHint, `SDG ${curated.goal}`, curated.code),
        subcategory: `SDG Goal ${curated.goal}`,
        frequency: 'Annual',
        comparabilityGroup: curated.code.toLowerCase(),
        methodology: 'UN Statistics Division SDG Global Database',
        limitations: 'Filtered to headline totals (ALLAGE/BOTHSEX/ALLAREA) where applicable.',
        isModelledEstimate: false,
        sourceUrl: 'https://unstats.un.org/sdgs/dataportal',
        rightsClassification: UN_STATS_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: UN_STATS_META.licenseLabel,
        attributionText: UN_STATS_META.attributionText,
        aliases: ['un', 'sdg', curated.code],
        dimensionsAvailable: [],
      };
    }
    if (!sdgSeriesCache) {
      try {
        const res = await this.discoverIndicators!();
        sdgSeriesCache = new Map(res.indicators.map((i) => [i.sourceIndicatorId, i]));
      } catch {
        return null;
      }
    }
    return sdgSeriesCache.get(clean) ?? null;
  },

  async discoverIndicators() {
    const res = await economiaFetch(UN_STATS_META.id, `${UN_SDG_BASE}/Series/List`, {
      timeoutMs: 18_000,
    });
    const raw = (await res.json()) as Array<{
      code?: string;
      description?: string;
      goal?: string[];
      indicator?: string[];
      release?: string;
    }>;
    const seen = new Set<string>();
    const indicators: DiscoveredIndicator[] = [];

    for (const item of Array.isArray(raw) ? raw : []) {
      const code = item.code?.trim();
      const desc = item.description?.trim();
      if (!code || !desc || seen.has(code)) continue;
      seen.add(code);
      const goals = Array.isArray(item.goal) ? item.goal.join(', ') : '';
      indicators.push({
        id: `un_sdg:${code}`,
        providerId: UN_STATS_META.id,
        datasetId: 'un_sdg:global_sdg',
        sourceIndicatorId: code,
        title: desc,
        description: item.release ? `UN SDG release ${item.release}. Goals: ${goals || 'N/A'}.` : null,
        unit: /proportion|percent|%/i.test(desc) ? '%' : null,
        unitConcept: /proportion|percent|%/i.test(desc) ? 'Percentage' : null,
        categoryId: classifyEconomiaIndicator(desc, `sdg ${goals}`, null, code),
        subcategory: goals ? `SDG Goal ${goals}` : 'SDG',
        frequency: 'Annual',
        comparabilityGroup: code.toLowerCase(),
        methodology: 'UN Statistics Division SDG Global Database',
        limitations: 'Observation retrieval staged to headline totals to protect storage headroom.',
        isModelledEstimate: false,
        sourceUrl: 'https://unstats.un.org/sdgs/dataportal',
        rightsClassification: UN_STATS_META.rightsClassification,
        canPublicDisplay: true,
        canExport: true,
        licenseLabel: UN_STATS_META.licenseLabel,
        attributionText: UN_STATS_META.attributionText,
        aliases: ['un', 'sdg', code],
        dimensionsAvailable: [],
      });
    }

    return {
      indicators,
      totalAvailable: indicators.length,
      pagesFetched: 1,
      truncated: false,
    };
  },

  async fetchObservations({ sourceIndicatorId, entityIds, startYear = 2000, endYear = new Date().getFullYear(), maxPages = 8 }) {
    const areaParams =
      entityIds && entityIds.length > 0 && entityIds.length <= 25
        ? entityIds.filter((e) => /^\d{1,3}$/.test(e.trim())).map((e) => `&areaCode=${encodeURIComponent(String(Number(e.trim())))}`).join('')
        : '';

    const rows: Array<Record<string, unknown>> = [];
    const safeMaxPages = Math.min(Math.max(1, maxPages), 10);
    const pageSize = 1000;

    for (let page = 1; page <= safeMaxPages; page += 1) {
      const url = `${UN_SDG_BASE}/Series/Data?seriesCode=${encodeURIComponent(sourceIndicatorId)}&pageSize=${pageSize}&page=${page}${areaParams}`;
      const json = await sdgQuota.run(async () => {
        const res = await economiaFetch(UN_STATS_META.id, url, { timeoutMs: 20_000, maxRetries: 2 });
        return (await res.json()) as {
          totalPages?: number;
          data?: Array<Record<string, unknown>>;
        };
      });
      if (Array.isArray(json.data) && json.data.length > 0) {
        rows.push(...json.data);
      } else {
        break;
      }
      if (page >= Number(json.totalPages ?? 1)) break;
    }

    return normalizeUnSdgObservationRows(rows, sourceIndicatorId, { startYear, endYear });
  },
};
