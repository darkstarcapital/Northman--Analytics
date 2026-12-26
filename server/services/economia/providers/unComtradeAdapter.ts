import { EconomiaHttpError, ProviderQuotaGuard, economiaFetch } from '../httpClient.ts';
import type { EconomiaProviderAdapter, ProviderHealthResult } from './types.ts';

/**
 * UN Comtrade API v1 — Free Registered Subscription Tier ONLY.
 *
 * Strictly uses synchronous free-tier endpoints:
 * - https://comtradeapi.un.org/data/v1/get/{type}/{freq}/{clCode} (free key: 500 calls/day, up to 100k rows/call)
 * - https://comtradeapi.un.org/files/v1/app/reference/Reporters.json (lightweight reference metadata)
 *
 * NEVER calls premium-only /bulk/ or /async/ endpoints.
 */
const COMTRADE_REFERENCE_REPORTERS_URL =
  'https://comtradeapi.un.org/files/v1/app/reference/Reporters.json';
const COMTRADE_DATA_BASE_URL = 'https://comtradeapi.un.org/data/v1/get';

const CACHE_TTL_MS = 30 * 60_000;
const MIN_REQUEST_INTERVAL_MS = 1_500;
// Conservative cap below the documented 500 calls/day free subscription quota.
const FREE_TIER_DAILY_SAFETY_CAP = 450;

const quotaGuard = new ProviderQuotaGuard(
  'un_comtrade',
  MIN_REQUEST_INTERVAL_MS,
  FREE_TIER_DAILY_SAFETY_CAP
);

function readComtradeApiKey(): string | null {
  const key = process.env.UN_COMTRADE_API_KEY?.trim() ?? '';
  return key || null;
}

export function getUnComtradeQuotaStatus() {
  return quotaGuard.getQuotaSnapshot();
}

export function assertFreeTierComtradeUrl(url: string): void {
  const lowered = url.toLowerCase();
  if (lowered.includes('/bulk/') || lowered.includes('/async/')) {
    throw new Error('Blocked premium-only UN Comtrade endpoint (/bulk/ or /async/).');
  }
}

export async function fetchUnComtradeFreeTierJson<T>(url: string, cacheKey?: string): Promise<T> {
  assertFreeTierComtradeUrl(url);
  const apiKey = readComtradeApiKey();
  if (!apiKey) {
    throw new EconomiaHttpError(
      'un_comtrade',
      401,
      'UN_COMTRADE_API_KEY is not configured.'
    );
  }

  if (cacheKey) {
    const cached = quotaGuard.getCached<T>(cacheKey);
    if (cached !== null) return cached;
  }

  const data = await quotaGuard.run(async () => {
    const res = await economiaFetch('un_comtrade', url, {
      timeoutMs: 15_000,
      maxRetries: 2,
      headers: {
        // Subscription key passed exclusively via Azure API Management header, never in URL query string.
        'Ocp-Apim-Subscription-Key': apiKey,
      },
    });
    return (await res.json()) as T;
  });

  if (cacheKey) {
    quotaGuard.setCached(cacheKey, data, CACHE_TTL_MS);
  }
  return data;
}

/**
 * Fetches a single bounded synchronous trade series on the free registered tier (no bulk/async).
 */
export async function fetchUnComtradeSampleTradeData(params: {
  reporterCode: string;
  period: string;
  partnerCode?: string;
  cmdCode?: string;
  flowCode?: string;
  maxRecords?: number;
}) {
  const query = new URLSearchParams({
    reporterCode: params.reporterCode,
    period: params.period,
    partnerCode: params.partnerCode ?? '0',
    cmdCode: params.cmdCode ?? 'TOTAL',
    flowCode: params.flowCode ?? 'X',
    maxRecords: String(Math.min(Math.max(1, params.maxRecords ?? 50), 500)),
  });
  const url = `${COMTRADE_DATA_BASE_URL}/C/A/HS?${query.toString()}`;
  return fetchUnComtradeFreeTierJson<{ data?: Array<Record<string, unknown>> }>(
    url,
    `data:${query.toString()}`
  );
}

export const unComtradeAdapter: EconomiaProviderAdapter = {
  meta: {
    id: 'un_comtrade',
    name: 'UN Comtrade (International Merchandise Trade)',
    shortName: 'UN Comtrade',
    description:
      'Detailed bilateral goods trade by HS product code using the UN Comtrade free registered API tier (synchronous /data/v1/get and reference endpoints only; bulk/async disabled).',
    officialUrl: 'https://comtradeplus.un.org/',
    docsUrl: 'https://unstats.un.org/wiki/display/comtrade/',
    termsUrl: 'https://comtradeplus.un.org/TermsOfUse',
    authRequirement: 'required_free_key',
    envVarName: 'UN_COMTRADE_API_KEY',
    defaultStatus: 'requires_credentials',
    rightsClassification: 'restricted_conditions',
    canPublicDisplay: false,
    canExport: false,
    licenseLabel: 'UN Comtrade Free Subscription Terms',
    attributionText: 'Source: UN Comtrade Database, United Nations.',
    rateLimitNote:
      'Free registered key (UN_COMTRADE_API_KEY via Ocp-Apim-Subscription-Key header). Throttled (1.5s interval), cached (30m), capped at 450 calls/day safety limit (free tier: 500/day). No bulk/async calls.',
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
    if (!readComtradeApiKey()) {
      return {
        ok: false,
        status: 'requires_credentials',
        latencyMs: 0,
        message: 'UN_COMTRADE_API_KEY is not configured. Register a free key at comtradeplus.un.org.',
      };
    }

    const start = Date.now();
    try {
      // Lightweight authenticated single-record free-tier check (never bulk/async).
      const result = await fetchUnComtradeSampleTradeData({
        reporterCode: '36',
        period: '2023',
        partnerCode: '0',
        cmdCode: 'TOTAL',
        flowCode: 'X',
        maxRecords: 1,
      });
      const rows = Array.isArray(result.data) ? result.data.length : 0;
      const quota = quotaGuard.getQuotaSnapshot();
      return {
        ok: true,
        status: 'verified_live_with_limits',
        latencyMs: Date.now() - start,
        message: `UN Comtrade free-tier key verified (${rows} sample record; daily calls ${quota.used}/${quota.limit}). No bulk/async endpoints used.`,
      };
    } catch (err) {
      const status = err instanceof EconomiaHttpError ? err.status : 0;
      if (status === 401 || status === 403) {
        return {
          ok: false,
          status: 'requires_credentials',
          latencyMs: Date.now() - start,
          message: `UN Comtrade rejected subscription key (HTTP ${status}). Verify UN_COMTRADE_API_KEY.`,
        };
      }
      if (status === 429) {
        return {
          ok: false,
          status: 'temporarily_unavailable',
          latencyMs: Date.now() - start,
          message: 'UN Comtrade free-tier rate limit or daily quota reached (HTTP 429).',
        };
      }
      // Fallback reference URL check isn't authenticated, so don't mask key failure as live.
      return {
        ok: false,
        status: 'temporarily_unavailable',
        latencyMs: Date.now() - start,
        message: `${(err as Error).message} (ref: ${COMTRADE_REFERENCE_REPORTERS_URL})`,
      };
    }
  },
};
