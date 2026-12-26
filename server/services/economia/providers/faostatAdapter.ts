import { EconomiaHttpError, ProviderQuotaGuard, economiaFetch } from '../httpClient.ts';
import type { EconomiaProviderAdapter, ProviderHealthResult } from './types.ts';

const FAOSTAT_AUTH_LOGIN_URL = 'https://faostatservices.fao.org/api/v1/auth/login';
const FAOSTAT_AUTH_REFRESH_URL = 'https://faostatservices.fao.org/api/v1/auth/refresh';
// Lightweight metadata probe confirmed to enforce `Authorization: Bearer <token>` (returns 401 when missing).
const FAOSTAT_HEALTH_PROBE_URL = 'https://faostatservices.fao.org/api/v1/en/domains';
const EXPIRY_SAFETY_BUFFER_MS = 5 * 60_000;
const DEFAULT_TOKEN_TTL_MS = 55 * 60_000;

interface FaostatTokenState {
  accessToken: string;
  idToken: string | null;
  refreshToken: string | null;
  expiresAtMs: number;
}

const quotaGuard = new ProviderQuotaGuard('faostat', 1000);
let tokenState: FaostatTokenState | null = null;
let inFlightAuth: Promise<FaostatTokenState> | null = null;

function readFaostatApiToken(): string | null {
  const token = process.env.FAOSTAT_API_TOKEN?.trim() ?? '';
  return token || null;
}

function readFaostatCredentials(): { username: string; password: string } | null {
  const username = process.env.FAOSTAT_USERNAME?.trim() ?? '';
  const password = process.env.FAOSTAT_PASSWORD?.trim() ?? '';
  if (!username || !password) return null;
  return { username, password };
}

export function getFaostatAuthMode(): 'credentials' | 'api_token' | 'none' {
  // Prefer username/password when both are set so expiring JWTs can refresh automatically.
  if (readFaostatCredentials()) return 'credentials';
  if (readFaostatApiToken()) return 'api_token';
  return 'none';
}

export function clearFaostatTokenCache(): void {
  tokenState = null;
  inFlightAuth = null;
}

export function parseJwtExpiryMs(jwt: string): number | null {
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as { exp?: unknown };
    if (typeof decoded.exp === 'number' && Number.isFinite(decoded.exp) && decoded.exp > 0) {
      return decoded.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

function parseTokenResponse(payload: Record<string, unknown>, fallbackRefresh: string | null): FaostatTokenState {
  const accessToken =
    typeof payload.AccessToken === 'string'
      ? payload.AccessToken
      : typeof payload.access_token === 'string'
        ? payload.access_token
        : '';

  if (!accessToken) {
    throw new EconomiaHttpError('faostat', 401, 'FAOSTAT auth response did not include an access token.');
  }

  const idToken =
    typeof payload.IdToken === 'string'
      ? payload.IdToken
      : typeof payload.id_token === 'string'
        ? payload.id_token
        : null;

  const refreshToken =
    typeof payload.RefreshToken === 'string'
      ? payload.RefreshToken
      : typeof payload.refresh_token === 'string'
        ? payload.refresh_token
        : fallbackRefresh;

  const expiresInSec =
    typeof payload.ExpiresIn === 'number'
      ? payload.ExpiresIn
      : typeof payload.expires_in === 'number'
        ? payload.expires_in
        : null;

  const jwtExpiryMs = parseJwtExpiryMs(accessToken);
  const expiresAtMs =
    jwtExpiryMs ?? (expiresInSec && expiresInSec > 0 ? Date.now() + expiresInSec * 1000 : Date.now() + DEFAULT_TOKEN_TTL_MS);

  return {
    accessToken,
    idToken,
    refreshToken,
    expiresAtMs,
  };
}

async function loginWithCredentials(username: string, password: string): Promise<FaostatTokenState> {
  const formBody = new URLSearchParams({ username, password }).toString();
  const res = await quotaGuard.run(() =>
    economiaFetch('faostat', FAOSTAT_AUTH_LOGIN_URL, {
      method: 'POST',
      body: formBody,
      timeoutMs: 12_000,
      maxRetries: 1,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    })
  );
  const json = (await res.json()) as Record<string, unknown>;
  return parseTokenResponse(json, null);
}

async function refreshAccessToken(refreshToken: string): Promise<FaostatTokenState> {
  const formBody = new URLSearchParams({ refresh_token: refreshToken }).toString();
  const res = await quotaGuard.run(() =>
    economiaFetch('faostat', FAOSTAT_AUTH_REFRESH_URL, {
      method: 'POST',
      body: formBody,
      timeoutMs: 10_000,
      maxRetries: 0,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    })
  );
  const json = (await res.json()) as Record<string, unknown>;
  return parseTokenResponse(json, refreshToken);
}

/**
 * Obtains a valid Bearer token using either:
 * 1. FAOSTAT_USERNAME + FAOSTAT_PASSWORD (Cognito login + automatic token refresh), OR
 * 2. FAOSTAT_API_TOKEN (static Developer Portal token sent via `Authorization: Bearer <token>`).
 * Never logs or persists plaintext credentials or tokens.
 */
export async function getFaostatAccessToken(forceRefresh = false): Promise<string> {
  const creds = readFaostatCredentials();
  const staticToken = readFaostatApiToken();

  if (!creds) {
    if (!staticToken) {
      throw new EconomiaHttpError(
        'faostat',
        401,
        'Configure either FAOSTAT_API_TOKEN or FAOSTAT_USERNAME + FAOSTAT_PASSWORD on the server.'
      );
    }
    return staticToken;
  }

  if (!forceRefresh && tokenState && Date.now() + EXPIRY_SAFETY_BUFFER_MS < tokenState.expiresAtMs) {
    return tokenState.accessToken;
  }

  if (inFlightAuth) {
    const state = await inFlightAuth;
    return state.accessToken;
  }

  inFlightAuth = (async () => {
    try {
      if (tokenState?.refreshToken) {
        try {
          const refreshed = await refreshAccessToken(tokenState.refreshToken);
          tokenState = refreshed;
          return refreshed;
        } catch {
          // Fall back to fresh username/password authentication when refresh token is rejected or unavailable.
        }
      }
      const fresh = await loginWithCredentials(creds.username, creds.password);
      tokenState = fresh;
      return fresh;
    } finally {
      inFlightAuth = null;
    }
  })();

  const state = await inFlightAuth;
  return state.accessToken;
}

export async function faostatAuthenticatedFetch(
  url: string,
  options: { timeoutMs?: number; maxRetries?: number } = {}
): Promise<Response> {
  const token = await getFaostatAccessToken(false);
  try {
    return await quotaGuard.run(() =>
      economiaFetch('faostat', url, {
        timeoutMs: options.timeoutMs ?? 12_000,
        maxRetries: options.maxRetries ?? 1,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
    );
  } catch (err) {
    if (err instanceof EconomiaHttpError && err.status === 401 && readFaostatCredentials()) {
      const refreshedToken = await getFaostatAccessToken(true);
      return quotaGuard.run(() =>
        economiaFetch('faostat', url, {
          timeoutMs: options.timeoutMs ?? 12_000,
          maxRetries: 0,
          headers: {
            Authorization: `Bearer ${refreshedToken}`,
          },
        })
      );
    }
    throw err;
  }
}

export const faostatAdapter: EconomiaProviderAdapter = {
  meta: {
    id: 'faostat',
    name: 'FAOSTAT (UN Food & Agriculture Organization)',
    shortName: 'FAOSTAT',
    description:
      'Global crop production, livestock, food security, forestry, land use, and agricultural trade statistics. Supports FAOSTAT Developer Portal Bearer token (FAOSTAT_API_TOKEN) or server-side login/refresh (FAOSTAT_USERNAME + FAOSTAT_PASSWORD).',
    officialUrl: 'https://www.fao.org/faostat/',
    docsUrl: 'https://www.fao.org/faostat/en/#data',
    termsUrl: 'https://www.fao.org/contact-us/terms/db-terms-of-use/en/',
    authRequirement: 'token_or_portal',
    envVarName: 'FAOSTAT_API_TOKEN|FAOSTAT_USERNAME,FAOSTAT_PASSWORD',
    defaultStatus: 'requires_credentials',
    rightsClassification: 'legal_review_pending',
    canPublicDisplay: false,
    canExport: false,
    licenseLabel: 'CC BY 4.0 (Portal Terms Review Pending)',
    attributionText: 'Source: Food and Agriculture Organization of the United Nations (FAOSTAT).',
    rateLimitNote:
      'Accepts FAOSTAT_API_TOKEN (Authorization: Bearer) or FAOSTAT_USERNAME + FAOSTAT_PASSWORD (Cognito JWT login/refresh). Validated strictly via live authenticated API probe. No automatic bulk ingestion.',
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
    const mode = getFaostatAuthMode();
    if (mode === 'none') {
      return {
        ok: false,
        status: 'requires_credentials',
        latencyMs: 0,
        message: 'Configure FAOSTAT_API_TOKEN or FAOSTAT_USERNAME + FAOSTAT_PASSWORD on the server.',
      };
    }

    const start = Date.now();
    try {
      // Never assume a token is valid until a live authenticated endpoint returns HTTP 200.
      const res = await faostatAuthenticatedFetch(FAOSTAT_HEALTH_PROBE_URL, {
        timeoutMs: 12_000,
        maxRetries: 1,
      });
      const payload = (await res.json().catch(() => null)) as { data?: unknown } | unknown[] | null;
      const count = Array.isArray(payload)
        ? payload.length
        : Array.isArray((payload as { data?: unknown[] } | null)?.data)
          ? ((payload as { data: unknown[] }).data).length
          : 0;
      const authLabel = mode === 'credentials' ? 'login/refresh JWT' : 'FAOSTAT_API_TOKEN Bearer';
      return {
        ok: true,
        status: 'verified_live_with_limits',
        latencyMs: Date.now() - start,
        message: `FAOSTAT API verified via ${authLabel} (${count} domains returned). Public display/export remains gated pending portal terms verification.`,
      };
    } catch (err) {
      const status = err instanceof EconomiaHttpError ? err.status : 0;
      if (status === 401 || status === 403) {
        clearFaostatTokenCache();
        return {
          ok: false,
          status: 'requires_credentials',
          latencyMs: Date.now() - start,
          message:
            mode === 'api_token'
              ? `FAOSTAT rejected FAOSTAT_API_TOKEN (HTTP ${status}). Verify the Bearer token is valid and unexpired (Developer Portal JWT tokens typically expire after ~60 minutes; prefer FAOSTAT_USERNAME + FAOSTAT_PASSWORD for auto-refresh).`
              : `FAOSTAT authentication failed (HTTP ${status}). Verify FAOSTAT_USERNAME and FAOSTAT_PASSWORD.`,
        };
      }
      if (status === 429) {
        return {
          ok: false,
          status: 'temporarily_unavailable',
          latencyMs: Date.now() - start,
          message: 'FAOSTAT API rate-limited (HTTP 429).',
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
