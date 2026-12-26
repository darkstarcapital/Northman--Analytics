import { classifyEconomiaIndicator } from '../economiaCategories.ts';
import { economiaFetch } from '../httpClient.ts';
import type {
  DiscoveredDataset,
  DiscoveredIndicator,
  EconomiaProviderAdapter,
  EconomiaProviderMeta,
} from './types.ts';

const UN_SDG_BASE = 'https://unstats.un.org/sdgapi/v1/sdg';

export const UN_STATS_META: EconomiaProviderMeta = {
  id: 'un_sdg',
  name: 'UN Statistics Division (SDG Global Database)',
  shortName: 'UN Stats',
  description:
    'United Nations Sustainable Development Goals API providing internationally harmonised series metadata across poverty, health, education, labour, infrastructure, and environment.',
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
  rateLimitNote: 'Public REST API; metadata discovery verified.',
  capabilities: {
    healthCheck: true,
    datasetDiscovery: true,
    indicatorDiscovery: true,
    countryDiscovery: false,
    observationFetch: false,
    incrementalRefresh: false,
  },
};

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
        limitations: 'Catalogue metadata indexed; observation retrieval staged per-series.',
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
};
