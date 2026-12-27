/**
 * Resilient HTTP client for official Economia data providers.
 * Enforces strict host allowlisting, timeouts, retries with exponential backoff + jitter,
 * Retry-After handling, and per-provider circuit breaker state.
 */

const ALLOWED_PROVIDER_HOSTS = new Set([
  'api.worldbank.org',
  'www.imf.org',
  'api.imf.org',
  'dataservices.imf.org',
  'rplumber.ilo.org',
  'www.ilo.org',
  'sdmx.ilo.org',
  'sdmx.oecd.org',
  'unstats.un.org',
  'ec.europa.eu',
  'stats.bis.org',
  'ghoapi.azureedge.net',
  'comtradeapi.un.org',
  'api.wto.org',
  'faostatservices.fao.org',
]);

export class EconomiaHttpError extends Error {
  status: number;
  providerId: string;
  retryAfterMs?: number;
  isPermanent: boolean;

  constructor(providerId: string, status: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'EconomiaHttpError';
    this.providerId = providerId;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.isPermanent = status === 400 || status === 401 || status === 403 || status === 404;
  }
}

interface BreakerState {
  failures: number;
  openUntilMs: number;
}

const breakers = new Map<string, BreakerState>();
const BREAKER_THRESHOLD = 4;
const BREAKER_COOLDOWN_MS = 30_000;

export function assertAllowedProviderUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error(`Refused non-HTTPS provider URL: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_PROVIDER_HOSTS.has(host)) {
    throw new Error(`Refused unapproved provider host: ${host}`);
  }
  return parsed;
}

export async function economiaFetch(
  providerId: string,
  rawUrl: string,
  options: {
    method?: 'GET' | 'POST';
    body?: string;
    timeoutMs?: number;
    maxRetries?: number;
    headers?: Record<string, string>;
    expectJson?: boolean;
  } = {}
): Promise<Response> {
  const parsed = assertAllowedProviderUrl(rawUrl);
  const timeoutMs = options.timeoutMs ?? 12_000;
  const maxRetries = options.maxRetries ?? 2;
  const method = options.method ?? 'GET';

  const breaker = breakers.get(providerId);
  if (breaker && Date.now() < breaker.openUntilMs) {
    throw new EconomiaHttpError(
      providerId,
      503,
      `Circuit open for provider '${providerId}' after repeated failures.`
    );
  }

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(parsed.toString(), {
        method,
        body: options.body,
        signal: controller.signal,
        headers: {
          'User-Agent': 'NorthManEconomia/1.0 (+https://northmananalytics.in)',
          Accept: options.expectJson !== false ? 'application/json, */*;q=0.8' : '*/*',
          ...(options.headers ?? {}),
        },
      });

      if (res.ok) {
        breakers.delete(providerId);
        return res;
      }

      const retryAfterHeader = res.headers.get('retry-after');
      let retryAfterMs: number | undefined;
      if (retryAfterHeader) {
        const secs = Number(retryAfterHeader);
        if (Number.isFinite(secs) && secs >= 0) {
          retryAfterMs = Math.min(secs * 1000, 10_000);
        } else {
          const retryDate = Date.parse(retryAfterHeader);
          if (Number.isFinite(retryDate)) {
            retryAfterMs = Math.min(Math.max(retryDate - Date.now(), 0), 10_000);
          }
        }
      }

      const shouldRetry =
        attempt < maxRetries &&
        (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504);

      if (shouldRetry) {
        const backoff = retryAfterMs ?? Math.min(400 * 2 ** attempt + Math.random() * 250, 4000);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }

      const err = new EconomiaHttpError(
        providerId,
        res.status,
        `Provider '${providerId}' responded HTTP ${res.status}`,
        retryAfterMs
      );
      if (res.status >= 500) {
        const nextFailures = (breakers.get(providerId)?.failures ?? 0) + 1;
        breakers.set(providerId, {
          failures: nextFailures,
          openUntilMs: nextFailures >= BREAKER_THRESHOLD ? Date.now() + BREAKER_COOLDOWN_MS : 0,
        });
      }
      throw err;
    } catch (err) {
      if (err instanceof EconomiaHttpError) {
        throw err;
      }
      const message =
        (err as Error)?.name === 'AbortError'
          ? `Provider '${providerId}' timed out after ${timeoutMs}ms`
          : `Provider '${providerId}' request failed: ${(err as Error)?.message ?? 'network error'}`;
      lastError = new EconomiaHttpError(providerId, 0, message);
      if (attempt < maxRetries) {
        const backoff = Math.min(350 * 2 ** attempt + Math.random() * 200, 3000);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  const nextFailures = (breakers.get(providerId)?.failures ?? 0) + 1;
  breakers.set(providerId, {
    failures: nextFailures,
    openUntilMs: nextFailures >= BREAKER_THRESHOLD ? Date.now() + BREAKER_COOLDOWN_MS : 0,
  });
  throw lastError ?? new EconomiaHttpError(providerId, 0, `Provider '${providerId}' unavailable`);
}

/**
 * Per-provider request throttler + optional daily quota counter + in-memory TTL cache.
 * Keeps free-tier API integrations within documented rate and daily call limits.
 */
export class ProviderQuotaGuard {
  private readonly providerId: string;
  private readonly minIntervalMs: number;
  private readonly maxDailyCalls?: number;
  private readonly maxCacheEntries: number;
  private lastCallMs = 0;
  private chain: Promise<void> = Promise.resolve();
  private cache = new Map<string, { value: unknown; expiresAtMs: number }>();
  private quotaDay = '';
  private quotaCount = 0;

  constructor(
    providerId: string,
    minIntervalMs: number,
    maxDailyCalls?: number,
    maxCacheEntries = 200
  ) {
    this.providerId = providerId;
    this.minIntervalMs = minIntervalMs;
    this.maxDailyCalls = maxDailyCalls;
    this.maxCacheEntries = maxCacheEntries;
  }

  private currentDayUtc(): string {
    return new Date().toISOString().slice(0, 10);
  }

  getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAtMs) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  setCached<T>(key: string, value: T, ttlMs: number): void {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(key, { value, expiresAtMs: Date.now() + ttlMs });
  }

  getQuotaSnapshot(): { day: string; used: number; limit: number | null } {
    const day = this.currentDayUtc();
    if (this.quotaDay !== day) {
      return { day, used: 0, limit: this.maxDailyCalls ?? null };
    }
    return { day, used: this.quotaCount, limit: this.maxDailyCalls ?? null };
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const day = this.currentDayUtc();
    if (this.quotaDay !== day) {
      this.quotaDay = day;
      this.quotaCount = 0;
    }
    if (this.maxDailyCalls !== undefined && this.quotaCount >= this.maxDailyCalls) {
      throw new EconomiaHttpError(
        this.providerId,
        429,
        `Daily free-tier safety quota (${this.maxDailyCalls} calls/day) reached for '${this.providerId}'.`
      );
    }

    let release!: () => void;
    const prev = this.chain;
    this.chain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;

    try {
      const waitMs = Math.max(0, this.lastCallMs + this.minIntervalMs - Date.now());
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
      this.lastCallMs = Date.now();
      this.quotaCount += 1;
      return await fn();
    } finally {
      release();
    }
  }
}
