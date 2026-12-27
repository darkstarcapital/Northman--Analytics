import { EconomiaHttpError, ProviderQuotaGuard, economiaFetch } from '../httpClient.ts';
import type { EconomiaProviderAdapter, ProviderHealthResult } from './types.ts';

/**
 * WTO Timeseries API v1 — Free Developer Portal Tier.
 *
 * Official endpoints (Azure API Management):
 * - https://api.wto.org/timeseries/v1/indicator_categories?lang=1 (general limit: 10 req/s)
 * - https://api.wto.org/timeseries/v1/indicators?lang=1
 * - https://api.wto.org/timeseries/v1/data?i=<code>&r=<reporter>&p=000&fmt=json&lang=1 (strictly 1 req/s)
 *
 * Hourly free-tier quota: 10,000 calls/hour.
 */
const WTO_API_BASE_URL = 'https://api.wto.org/timeseries/v1';
const CACHE_TTL_MS = 30 * 60_000;
// Enforces >= 1.1s between calls to respect WTO's 1 call/sec limit on /data and /data_count.
const MIN_REQUEST_INTERVAL_MS = 1_100;

const quotaGuard = new ProviderQuotaGuard('wto', MIN_REQUEST_INTERVAL_MS);

export function getWtoQuotaStatus() {
  return quotaGuard.getQuotaSnapshot();
}

function readWtoApiKey(): string | null {
  const key = process.env.WTO_API_KEY?.trim() ?? '';
  return key || null;
}

export async function fetchWtoTimeseriesJson<T>(
  endpointPath: string,
  params: Record<string, string> = {},
  cacheKey?: string
): Promise<T> {
  const apiKey = readWtoApiKey();
  if (!apiKey) {
    throw new EconomiaHttpError('wto', 401, 'WTO_API_KEY is not configured.');
  }

  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const query = new URLSearchParams({ lang: '1', ...params });
  const url = `${WTO_API_BASE_URL}${cleanPath}?${query.toString()}`;

  if (cacheKey) {
    const cached = quotaGuard.getCached<T>(cacheKey);
    if (cached !== null) return cached;
  }

  const data = await quotaGuard.run(async () => {
    const res = await economiaFetch('wto', url, {
      timeoutMs: 12_000,
      maxRetries: 2,
      headers: {
        // Subscription key passed exclusively via Azure API Management header, never in URL query string.
        'Ocp-Apim-Subscription-Key': apiKey,
        'Cache-Control': 'no-cache',
      },
    });
    return (await res.json()) as T;
  });

  if (cacheKey) {
    quotaGuard.setCached(cacheKey, data, CACHE_TTL_MS);
  }
  return data;
}

export const wtoAdapter: EconomiaProviderAdapter = {
  meta: {
    id: 'wto',
    name: 'World Trade Organization (WTO Stats API)',
    shortName: 'WTO',
    description:
      'Merchandise & commercial services trade flows, tariffs, and market access indicators via the official WTO Timeseries API v1 (api.wto.org/timeseries/v1).',
    officialUrl: 'https://stats.wto.org/',
    docsUrl: 'https://apiportal.wto.org/',
    termsUrl: 'https://www.wto.org/english/info_e/leg_e.htm',
    authRequirement: 'required_free_key',
    envVarName: 'WTO_API_KEY',
    defaultStatus: 'requires_credentials',
    rightsClassification: 'restricted_conditions',
    canPublicDisplay: false,
    canExport: false,
    licenseLabel: 'WTO API Portal Free Tier Terms',
    attributionText: 'Source: World Trade Organization (WTO Stats).',
    rateLimitNote:
      'Free Developer Portal key (WTO_API_KEY via Ocp-Apim-Subscription-Key header). Throttled at >=1.1s interval (free tier: 1 call/sec on /data, 10,000 calls/hr total). Cached 30m. No automatic bulk ingestion.',
    capabilities: {
      healthCheck: true,
      datasetDiscovery: false,
      indicatorDiscovery: false,
      countryDiscovery: false,
      observationFetch: false,
      incrementalRefresh: false,
    },
  },

  async checkHealth(): Promise<ProviderHealthResult> {
    if (!readWtoApiKey()) {
      return {
        ok: false,
        status: 'requires_credentials',
        latencyMs: 0,
        message: 'WTO_API_KEY is not configured. Register a free key at apiportal.wto.org.',
      };
    }

    const start = Date.now();
    try {
      const categories = await fetchWtoTimeseriesJson<unknown[]>(
        '/indicator_categories',
        {},
        'indicator_categories'
      );
      const count = Array.isArray(categories) ? categories.length : 0;
      return {
        ok: true,
        status: 'verified_live_with_limits',
        latencyMs: Date.now() - start,
        message: `WTO Timeseries API v1 free-tier key verified (${count} indicator categories). No automatic bulk ingestion triggered.`,
      };
    } catch (err) {
      const status = err instanceof EconomiaHttpError ? err.status : 0;
      if (status === 401) {
        return {
          ok: false,
          status: 'requires_credentials',
          latencyMs: Date.now() - start,
          message: 'WTO API rejected subscription key (HTTP 401). Verify WTO_API_KEY.',
        };
      }
      if (status === 403) {
        return {
          ok: false,
          status: 'temporarily_unavailable',
          latencyMs: Date.now() - start,
          message:
            'WTO API returned HTTP 403 (hourly quota exhausted or subscription key lacks access to Timeseries API v1).',
        };
      }
      if (status === 429) {
        return {
          ok: false,
          status: 'temporarily_unavailable',
          latencyMs: Date.now() - start,
          message: 'WTO API rate limit exceeded (HTTP 429). Retry after cooldown.',
        };
      }
      return {
        ok: false,
        status: 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: (err as Error).message,
      };
    }
  },
};
