export type AiProviderId = 'gemini' | 'groq' | 'data_assist';

export type AiFailureCategory =
  | 'hybrid_unsupported'
  | 'transient_demand'
  | 'rate_limit'
  | 'quota_exhausted'
  | 'timeout'
  | 'fatal_auth'
  | 'invalid_request'
  | 'malformed_response'
  | 'unavailable'
  | 'unknown';

export type AiPublicProviderStatus =
  | 'ai_available'
  | 'fallback_provider'
  | 'capacity_limited'
  | 'personal_limit_reached'
  | 'provider_quota_exhausted'
  | 'data_assist'
  | 'all_providers_unavailable';

export interface AiLimitsConfig {
  dailyLimit: number;
  minuteLimit: number;
  ipDailyLimit: number;
  ipMinuteLimit: number;
  maxPromptChars: number;
  maxOutputTokens: number;
  timeoutMs: number;
  conceptualCacheTtlMs: number;
  marketCacheTtlMs: number;
  providerOrder: Array<'gemini' | 'groq'>;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

export function parseProviderOrder(raw: string | undefined): Array<'gemini' | 'groq'> {
  const defaults: Array<'gemini' | 'groq'> = ['gemini', 'groq'];
  if (!raw || !raw.trim()) return defaults;
  const parsed = raw
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter((p): p is 'gemini' | 'groq' => p === 'gemini' || p === 'groq');
  const unique = Array.from(new Set(parsed));
  return unique.length > 0 ? unique : defaults;
}

export function getAiLimitsConfig(): AiLimitsConfig {
  const dailyLimit = parsePositiveInt(process.env.NORTHMAN_AI_DAILY_LIMIT, 10, 1, 500);
  const minuteLimit = parsePositiveInt(process.env.NORTHMAN_AI_MINUTE_LIMIT, 2, 1, 60);
  // Higher shared-network IP thresholds so schools, offices, or carrier NAT networks aren't blocked by one visitor
  const ipDailyLimit = parsePositiveInt(
    process.env.NORTHMAN_AI_IP_DAILY_LIMIT,
    Math.max(60, dailyLimit * 6),
    dailyLimit,
    2000
  );
  const ipMinuteLimit = parsePositiveInt(
    process.env.NORTHMAN_AI_IP_MINUTE_LIMIT,
    Math.max(12, minuteLimit * 6),
    minuteLimit,
    300
  );
  return {
    dailyLimit,
    minuteLimit,
    ipDailyLimit,
    ipMinuteLimit,
    maxPromptChars: parsePositiveInt(process.env.NORTHMAN_AI_MAX_PROMPT_CHARS, 4000, 200, 12000),
    maxOutputTokens: parsePositiveInt(process.env.NORTHMAN_AI_MAX_OUTPUT_TOKENS, 800, 128, 4096),
    timeoutMs: parsePositiveInt(process.env.NORTHMAN_AI_TIMEOUT_MS, 20_000, 1_500, 45_000),
    conceptualCacheTtlMs: parsePositiveInt(process.env.NORTHMAN_AI_CONCEPT_CACHE_TTL_MS, 24 * 60 * 60 * 1000, 10_000, 7 * 24 * 60 * 60 * 1000),
    marketCacheTtlMs: parsePositiveInt(process.env.NORTHMAN_AI_MARKET_CACHE_TTL_MS, 90 * 1000, 10_000, 15 * 60 * 1000),
    providerOrder: parseProviderOrder(process.env.NORTHMAN_AI_PROVIDER_ORDER),
  };
}

export class AiProviderError extends Error {
  readonly providerId: AiProviderId;
  readonly category: AiFailureCategory;
  readonly statusCode?: number;
  readonly retryAfterMs?: number;

  constructor(
    providerId: AiProviderId,
    category: AiFailureCategory,
    message: string,
    opts?: { statusCode?: number; retryAfterMs?: number }
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.providerId = providerId;
    this.category = category;
    this.statusCode = opts?.statusCode;
    this.retryAfterMs = opts?.retryAfterMs;
  }
}

export interface SimpleTextMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderGenerateResult {
  providerId: AiProviderId;
  modelUsed: string;
  text: string;
  finishReason?: string;
}

export interface AiProviderStatusSummary {
  id: 'gemini' | 'groq';
  configured: boolean;
  available: boolean;
  modelLabel: string;
  cooldownRemainingSec: number;
}

export interface HealthEntry {
  cooldownUntilMs: number;
  consecutiveFailures: number;
  lastCategory?: AiFailureCategory;
}

export class ProviderHealthTracker {
  private entries = new Map<string, HealthEntry>();

  reset(): void {
    this.entries.clear();
  }

  getCooldownMs(key: string, nowMs = Date.now()): number {
    const entry = this.entries.get(key);
    if (!entry) return 0;
    return Math.max(0, entry.cooldownUntilMs - nowMs);
  }

  recordSuccess(key: string): void {
    this.entries.delete(key);
  }

  recordFailure(
    key: string,
    category: AiFailureCategory,
    nowMs = Date.now(),
    retryAfterMs?: number
  ): number {
    const prev = this.entries.get(key);
    const consecutiveFailures = (prev?.consecutiveFailures ?? 0) + 1;
    let durationMs: number;
    if (category === 'fatal_auth') {
      // Avoid hammering an invalid key repeatedly; short enough to recover after env fix/restart
      durationMs = 5 * 60 * 1000;
    } else if (category === 'quota_exhausted') {
      durationMs = Math.min(10 * 60 * 1000, 30_000 * Math.pow(2, Math.min(3, consecutiveFailures - 1)));
    } else {
      const baseMs = Math.min(45_000, 8_000 * Math.pow(2, Math.min(3, consecutiveFailures - 1)));
      durationMs =
        retryAfterMs && retryAfterMs > 0
          ? Math.max(retryAfterMs, Math.min(30_000, baseMs))
          : baseMs;
    }
    this.entries.set(key, {
      cooldownUntilMs: nowMs + durationMs,
      consecutiveFailures,
      lastCategory: category,
    });
    return durationMs;
  }

  getLastCategory(key: string): AiFailureCategory | undefined {
    return this.entries.get(key)?.lastCategory;
  }
}

export function extractRetryAfterMsGeneric(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as {
    retryAfterMs?: number;
    headers?: Record<string, string | undefined>;
    message?: string;
  };
  if (typeof anyErr.retryAfterMs === 'number' && Number.isFinite(anyErr.retryAfterMs)) {
    return Math.min(4500, Math.max(500, Math.round(anyErr.retryAfterMs)));
  }
  const headerVal = anyErr.headers?.['retry-after'] ?? anyErr.headers?.['Retry-After'];
  if (headerVal) {
    const secs = Number(headerVal);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(4500, Math.max(500, Math.round(secs * 1000)));
    }
  }
  const msg = String(anyErr.message ?? '');
  const secMatch = /\bretry(?:\s+after|\s+in)?\s+(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)\b/i.exec(msg);
  if (secMatch) {
    const secs = Number(secMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(4500, Math.max(500, Math.round(secs * 1000)));
    }
  }
  return undefined;
}

export function parseRetryAfterHeader(value: string | null): number | undefined {
  if (!value) return undefined;
  const secs = Number(value.trim());
  if (Number.isFinite(secs) && secs > 0) {
    return Math.min(4500, Math.max(500, Math.round(secs * 1000)));
  }
  const dateMs = Date.parse(value);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) return Math.min(4500, Math.max(500, Math.round(delta)));
  }
  return undefined;
}

export function isRetryableProviderCategory(category: AiFailureCategory): boolean {
  return (
    category === 'transient_demand' ||
    category === 'rate_limit' ||
    category === 'quota_exhausted' ||
    category === 'timeout'
  );
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, providerId: AiProviderId): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new AiProviderError(
          providerId,
          'timeout',
          `${providerId} request timed out after ${timeoutMs}ms`
        )
      );
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export interface TextGenerationProviderAdapter {
  readonly id: 'gemini' | 'groq';
  readonly displayName: string;
  isConfigured(): boolean;
  getModelLabel(): string;
  generateText(req: {
    systemInstruction: string;
    messages: SimpleTextMessage[];
    maxOutputTokens: number;
    timeoutMs: number;
  }): Promise<ProviderGenerateResult>;
}
