import { isNoIndexPath } from '../../src/utils/seo.ts';

const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const INDEXNOW_KEY_RE = /^[a-fA-F0-9]{32,64}$/;
const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_BATCH_URLS = 10000;
const MAX_LOG_ENTRIES = 25;

export interface IndexNowSubmissionLog {
  timestamp: string;
  host: string;
  submittedCount: number;
  skippedCount: number;
  status: 'submitted' | 'dry_run' | 'skipped_cooldown' | 'not_configured' | 'error';
  httpStatus?: number;
  message: string;
}

const lastSubmittedAtByUrl = new Map<string, number>();
const submissionHistory: IndexNowSubmissionLog[] = [];

export function getConfiguredIndexNowKey(): string | null {
  const raw = process.env.INDEXNOW_KEY?.trim() ?? '';
  if (!raw || !INDEXNOW_KEY_RE.test(raw)) return null;
  return raw;
}

export function isValidIndexNowKeyFileRequest(pathname: string): string | null {
  const key = getConfiguredIndexNowKey();
  if (!key) return null;
  if (pathname === `/${key}.txt`) {
    return key;
  }
  return null;
}

export function filterCanonicalIndexNowUrls(
  rawUrls: string[],
  canonicalOrigin: string,
  options?: { nowMs?: number; cooldownMs?: number; bypassCooldown?: boolean }
): { accepted: string[]; skipped: Array<{ url: string; reason: string }> } {
  const originUrl = new URL(canonicalOrigin);
  const nowMs = options?.nowMs ?? Date.now();
  const cooldownMs = options?.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  const seen = new Set<string>();
  const accepted: string[] = [];
  const skipped: Array<{ url: string; reason: string }> = [];

  for (const input of rawUrls) {
    const trimmed = String(input ?? '').trim();
    if (!trimmed) continue;

    let parsed: URL;
    try {
      parsed = trimmed.startsWith('/') ? new URL(trimmed, originUrl.origin) : new URL(trimmed);
    } catch {
      skipped.push({ url: trimmed, reason: 'invalid_url' });
      continue;
    }

    if (parsed.protocol !== 'https:') {
      skipped.push({ url: trimmed, reason: 'non_https' });
      continue;
    }

    if (parsed.host !== originUrl.host) {
      skipped.push({ url: trimmed, reason: 'wrong_host' });
      continue;
    }

    if (parsed.search || parsed.hash) {
      skipped.push({ url: trimmed, reason: 'query_or_hash' });
      continue;
    }

    const normalizedPath = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/+$/, '');
    if (normalizedPath.startsWith('/api/') || isNoIndexPath(normalizedPath)) {
      skipped.push({ url: trimmed, reason: 'private_or_noindex' });
      continue;
    }

    const canonical = `${originUrl.origin}${normalizedPath}`;
    if (seen.has(canonical)) {
      skipped.push({ url: canonical, reason: 'duplicate_in_batch' });
      continue;
    }
    seen.add(canonical);

    const lastSent = lastSubmittedAtByUrl.get(canonical);
    if (!options?.bypassCooldown && lastSent !== undefined && nowMs - lastSent < cooldownMs) {
      skipped.push({ url: canonical, reason: 'cooldown_active' });
      continue;
    }

    accepted.push(canonical);
    if (accepted.length >= MAX_BATCH_URLS) break;
  }

  return { accepted, skipped };
}

export function buildIndexNowPayload(
  canonicalOrigin: string,
  key: string,
  urlList: string[]
): { host: string; key: string; keyLocation: string; urlList: string[] } {
  const originUrl = new URL(canonicalOrigin);
  return {
    host: originUrl.host,
    key,
    keyLocation: `${originUrl.origin}/${key}.txt`,
    urlList,
  };
}

function recordLog(entry: IndexNowSubmissionLog): IndexNowSubmissionLog {
  submissionHistory.unshift(entry);
  if (submissionHistory.length > MAX_LOG_ENTRIES) {
    submissionHistory.length = MAX_LOG_ENTRIES;
  }
  return entry;
}

export function getIndexNowStatus() {
  const configured = getConfiguredIndexNowKey() !== null;
  return {
    configured,
    endpoint: INDEXNOW_ENDPOINT,
    cooldownMinutes: DEFAULT_COOLDOWN_MS / 60000,
    trackedUrlsCount: lastSubmittedAtByUrl.size,
    recentSubmissions: submissionHistory.slice(0, 10),
  };
}

export function resetIndexNowStateForTests(): void {
  lastSubmittedAtByUrl.clear();
  submissionHistory.length = 0;
}

export async function submitUrlsToIndexNow(
  rawUrls: string[],
  canonicalOrigin: string,
  options?: {
    dryRun?: boolean;
    bypassCooldown?: boolean;
    fetchImpl?: typeof fetch;
    nowMs?: number;
  }
): Promise<IndexNowSubmissionLog & { acceptedUrls: string[]; skippedCount: number }> {
  const nowMs = options?.nowMs ?? Date.now();
  const host = new URL(canonicalOrigin).host;
  const key = getConfiguredIndexNowKey();

  const { accepted, skipped } = filterCanonicalIndexNowUrls(rawUrls, canonicalOrigin, {
    nowMs,
    bypassCooldown: options?.bypassCooldown,
  });

  if (!key) {
    const entry = recordLog({
      timestamp: new Date(nowMs).toISOString(),
      host,
      submittedCount: 0,
      skippedCount: skipped.length,
      status: 'not_configured',
      message: 'INDEXNOW_KEY is not configured with a valid 32-64 hex character key.',
    });
    return { ...entry, acceptedUrls: [], skippedCount: skipped.length };
  }

  if (accepted.length === 0) {
    const entry = recordLog({
      timestamp: new Date(nowMs).toISOString(),
      host,
      submittedCount: 0,
      skippedCount: skipped.length,
      status: 'skipped_cooldown',
      message: 'No eligible canonical public URLs remained after filtering and cooldown checks.',
    });
    return { ...entry, acceptedUrls: [], skippedCount: skipped.length };
  }

  if (options?.dryRun) {
    const entry = recordLog({
      timestamp: new Date(nowMs).toISOString(),
      host,
      submittedCount: accepted.length,
      skippedCount: skipped.length,
      status: 'dry_run',
      message: `Validated ${accepted.length} canonical public URL(s) without sending network request.`,
    });
    return { ...entry, acceptedUrls: accepted, skippedCount: skipped.length };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const payload = buildIndexNowPayload(canonicalOrigin, key, accepted);

  try {
    const response = await fetchFn(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });

    if (response.ok || response.status === 202) {
      for (const u of accepted) {
        lastSubmittedAtByUrl.set(u, nowMs);
      }
      const entry = recordLog({
        timestamp: new Date(nowMs).toISOString(),
        host,
        submittedCount: accepted.length,
        skippedCount: skipped.length,
        status: 'submitted',
        httpStatus: response.status,
        message: `Submitted ${accepted.length} canonical public URL(s) to IndexNow.`,
      });
      return { ...entry, acceptedUrls: accepted, skippedCount: skipped.length };
    }

    const entry = recordLog({
      timestamp: new Date(nowMs).toISOString(),
      host,
      submittedCount: 0,
      skippedCount: skipped.length,
      status: 'error',
      httpStatus: response.status,
      message: `IndexNow rejected batch with HTTP ${response.status}.`,
    });
    return { ...entry, acceptedUrls: [], skippedCount: skipped.length };
  } catch (err) {
    const entry = recordLog({
      timestamp: new Date(nowMs).toISOString(),
      host,
      submittedCount: 0,
      skippedCount: skipped.length,
      status: 'error',
      message: `IndexNow network error: ${err instanceof Error ? err.message : 'unknown error'}`,
    });
    return { ...entry, acceptedUrls: [], skippedCount: skipped.length };
  }
}
