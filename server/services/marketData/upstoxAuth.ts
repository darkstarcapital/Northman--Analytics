/**
 * Official Upstox Market Data Feed V3 Analytics Token Authentication.
 *
 * Security rules:
 * - Token is read exclusively from server-side `process.env.UPSTOX_ANALYTICS_TOKEN`.
 * - Never returned in API responses, never sent to the browser, never logged.
 * - All error messages pass through `redactSecret()` before storing or returning.
 * - Authorized WebSocket redirect URI is strictly validated to `wss://*.upstox.com`.
 */

export const UPSTOX_V3_AUTHORIZE_URL =
  'https://api.upstox.com/v3/feed/market-data-feed/authorize';

export const UPSTOX_V3_WS_REDIRECT_ENTRYPOINT =
  'wss://api.upstox.com/v3/feed/market-data-feed';

export interface UpstoxTokenConfigStatus {
  configured: boolean;
  envVarName: 'UPSTOX_ANALYTICS_TOKEN';
  message: string;
}

export interface UpstoxAuthorizationResult {
  authorizedRedirectUri: string;
  authorizedHost: string;
  obtainedAt: string;
}

/**
 * Strips any occurrence of the secret Analytics Token or Bearer credentials from error text.
 */
export function redactSecret(input: string, secret?: string | null): string {
  let out = input || '';
  const activeSecret = secret ?? readAnalyticsToken();
  if (activeSecret && activeSecret.length >= 6) {
    out = out.split(activeSecret).join('[REDACTED]');
  }
  out = out.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  out = out.replace(/([?&]code=)[^&\s]+/gi, '$1[REDACTED]');
  out = out.replace(/([?&]requestId=)[^&\s]+/gi, '$1[REDACTED]');
  return out;
}

export function readAnalyticsToken(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.UPSTOX_ANALYTICS_TOKEN;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getAnalyticsTokenStatus(env: NodeJS.ProcessEnv = process.env): UpstoxTokenConfigStatus {
  const token = readAnalyticsToken(env);
  if (!token) {
    return {
      configured: false,
      envVarName: 'UPSTOX_ANALYTICS_TOKEN',
      message:
        'UPSTOX_ANALYTICS_TOKEN is not set on the backend. Configure it in Railway / server environment variables to enable private Market Data Feed V3 streaming.',
    };
  }
  return {
    configured: true,
    envVarName: 'UPSTOX_ANALYTICS_TOKEN',
    message: 'UPSTOX_ANALYTICS_TOKEN is configured on the backend (value hidden).',
  };
}

/**
 * Validates that a WebSocket URL uses secure `wss:` (or `ws:` only when explicitly permitted
 * for localhost unit tests) and belongs to an allowed Upstox host.
 */
export function validateAuthorizedWebSocketUrl(
  rawUrl: string,
  options?: { allowInsecureLocalTest?: boolean }
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Upstox authorization returned an invalid WebSocket URI.');
  }

  const host = parsed.hostname.toLowerCase();
  const isUpstoxHost = host === 'upstox.com' || host.endsWith('.upstox.com');
  const isLocalTestHost =
    Boolean(options?.allowInsecureLocalTest) &&
    (host === '127.0.0.1' || host === 'localhost');

  if (parsed.protocol === 'wss:' && isUpstoxHost) {
    return parsed;
  }

  if ((parsed.protocol === 'ws:' || parsed.protocol === 'wss:') && isLocalTestHost) {
    return parsed;
  }

  throw new Error(
    `Upstox authorization returned a disallowed WebSocket endpoint (protocol=${parsed.protocol}, host=${host}).`
  );
}

export interface AuthorizeUpstoxOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  authorizeUrl?: string;
  timeoutMs?: number;
  allowInsecureLocalTest?: boolean;
}

/**
 * Executes the official Upstox Market Data Feed V3 authorization HTTP flow.
 * Handles both `authorized_redirect_uri` (snake_case) and `authorizedRedirectUri` (camelCase).
 */
export async function authorizeUpstoxMarketDataV3(
  options: AuthorizeUpstoxOptions = {}
): Promise<UpstoxAuthorizationResult> {
  const env = options.env ?? process.env;
  const token = readAnalyticsToken(env);
  if (!token) {
    const err = new Error(
      'Missing UPSTOX_ANALYTICS_TOKEN environment variable. Cannot authorize Upstox Market Data Feed V3.'
    );
    (err as Error & { code?: string }).code = 'TOKEN_MISSING';
    throw err;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const authorizeUrl = options.authorizeUrl ?? UPSTOX_V3_AUTHORIZE_URL;
  const timeoutMs = options.timeoutMs ?? 10_000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(authorizeUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    if (res.status === 401 || res.status === 403) {
      const err = new Error(
        `Upstox authorization rejected credentials (HTTP ${res.status}). Verify your Analytics Token is active and permitted for Market Data Feed V3.`
      );
      (err as Error & { code?: string }).code = 'AUTH_FAILED';
      throw err;
    }

    if (!res.ok) {
      const err = new Error(`Upstox authorization endpoint returned HTTP ${res.status}.`);
      (err as Error & { code?: string }).code = 'AUTH_HTTP_ERROR';
      throw err;
    }

    const body = (await res.json()) as {
      status?: string;
      data?: {
        authorized_redirect_uri?: string;
        authorizedRedirectUri?: string;
      };
      errors?: Array<{ message?: string; errorCode?: string }>;
    };

    const rawUri =
      body?.data?.authorized_redirect_uri ?? body?.data?.authorizedRedirectUri ?? '';
    if (typeof rawUri !== 'string' || !rawUri.trim()) {
      const safeDetail = body?.errors?.[0]?.errorCode
        ? ` (errorCode=${String(body.errors[0].errorCode).slice(0, 40)})`
        : '';
      const err = new Error(
        `Upstox authorization response did not contain authorized_redirect_uri${safeDetail}.`
      );
      (err as Error & { code?: string }).code = 'AUTH_MALFORMED_RESPONSE';
      throw err;
    }

    const validated = validateAuthorizedWebSocketUrl(rawUri.trim(), {
      allowInsecureLocalTest: options.allowInsecureLocalTest,
    });

    return {
      authorizedRedirectUri: validated.toString(),
      authorizedHost: validated.hostname,
      obtainedAt: new Date().toISOString(),
    };
  } catch (rawErr) {
    const err = rawErr as Error & { code?: string };
    const safeErr = new Error(redactSecret(err.message || 'Upstox authorization failed.', token)) as Error & {
      code?: string;
    };
    safeErr.code = err.code ?? (err.name === 'AbortError' ? 'AUTH_TIMEOUT' : 'AUTH_ERROR');
    throw safeErr;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Builds headers for direct WebSocket redirect flow (`wss://api.upstox.com/v3/feed/market-data-feed`)
 * when not using the pre-authorized one-time redirect URI.
 */
export function buildDirectWebSocketAuthHeaders(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const token = readAnalyticsToken(env);
  if (!token) {
    throw new Error('Missing UPSTOX_ANALYTICS_TOKEN environment variable.');
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}
