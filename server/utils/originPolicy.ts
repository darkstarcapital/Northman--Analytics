const DEFAULT_TRUSTED_ORIGINS = new Set<string>([
  'https://www.northmananalytics.in',
  'https://northmananalytics.in',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);

function normalizeOriginUrl(raw?: string): URL | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null') return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'capacitor:'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function buildConfiguredOrigins(env: Record<string, string | undefined>): Set<string> {
  const allowed = new Set<string>(DEFAULT_TRUSTED_ORIGINS);
  const candidates = [env.VITE_SITE_URL, env.APP_URL];
  for (const raw of candidates) {
    const parsed = normalizeOriginUrl(raw);
    if (!parsed) continue;
    const base = `${parsed.protocol}//${parsed.host}`;
    allowed.add(base);
    if (parsed.hostname === 'www.northmananalytics.in') {
      allowed.add(`${parsed.protocol}//northmananalytics.in`);
    } else if (parsed.hostname === 'northmananalytics.in') {
      allowed.add(`${parsed.protocol}//www.northmananalytics.in`);
    }
  }
  return allowed;
}

function extractPrimaryHost(hostHeader?: string): string | null {
  if (!hostHeader || typeof hostHeader !== 'string') return null;
  const first = hostHeader.split(',')[0]?.trim().toLowerCase();
  return first || null;
}

export function isAllowedOrigin(
  originHeader: string | undefined,
  reqHostHeader?: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  const parsed = normalizeOriginUrl(originHeader);
  if (!parsed) return false;

  const normalizedOrigin = `${parsed.protocol}//${parsed.host}`.toLowerCase();
  const allowed = buildConfiguredOrigins(env);
  if (allowed.has(normalizedOrigin)) {
    return true;
  }

  // Allow localhost / loopback development ports
  if (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  ) {
    return true;
  }

  // Allow same-host connections (Railway direct, AI Studio preview, local server)
  const primaryReqHost = extractPrimaryHost(reqHostHeader);
  if (primaryReqHost && parsed.host.toLowerCase() === primaryReqHost) {
    return true;
  }

  return false;
}

export function isAllowedWebSocketOrigin(
  originHeader: string | undefined,
  reqHostHeader?: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  // Non-browser WebSocket clients (native/CLI) may omit Origin; browser connections always send Origin.
  if (originHeader === undefined || originHeader === '') {
    return true;
  }
  return isAllowedOrigin(originHeader, reqHostHeader, env);
}
