export const DEFAULT_PRODUCTION_BACKEND_ORIGIN =
  'https://northman-analytics-production.up.railway.app';

export interface HttpApiUrlOptions {
  isNative?: boolean;
  apiBaseUrl?: string;
}

export interface PaperWebSocketUrlOptions {
  isNative?: boolean;
  apiBaseUrl?: string;
  locationProtocol?: string;
  locationHost?: string;
  locationHostname?: string;
}

export function normalizeBackendOrigin(rawOrigin?: string | null): string | null {
  if (!rawOrigin || typeof rawOrigin !== 'string') return null;
  const trimmed = rawOrigin.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'wss:' &&
      parsed.protocol !== 'ws:'
    ) {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function resolveHttpApiUrl(path: string, options: HttpApiUrlOptions = {}): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  // Normal web app keeps same-origin relative /api/... paths so Vercel proxies to Railway.
  if (!options.isNative) {
    return normalizedPath;
  }

  const base =
    normalizeBackendOrigin(options.apiBaseUrl) ?? DEFAULT_PRODUCTION_BACKEND_ORIGIN;
  return `${base.replace(/\/+$/, '')}${normalizedPath}`;
}

export function resolvePaperWebSocketUrl(
  token: string,
  options: PaperWebSocketUrlOptions = {}
): string {
  const encodedToken = encodeURIComponent(token);
  const configuredOrigin = normalizeBackendOrigin(options.apiBaseUrl);

  let wsBase: string | null = null;
  if (configuredOrigin) {
    const parsed = new URL(configuredOrigin);
    const wsProto =
      parsed.protocol === 'wss:' || parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${wsProto}//${parsed.host}`;
  } else if (
    options.isNative ||
    (options.locationHostname &&
      /(^|\.)northmananalytics\.in$/i.test(options.locationHostname))
  ) {
    const parsed = new URL(DEFAULT_PRODUCTION_BACKEND_ORIGIN);
    wsBase = `wss://${parsed.host}`;
  } else if (options.locationHost) {
    const wsProto = options.locationProtocol === 'https:' ? 'wss:' : 'ws:';
    wsBase = `${wsProto}//${options.locationHost}`;
  } else {
    const parsed = new URL(DEFAULT_PRODUCTION_BACKEND_ORIGIN);
    wsBase = `wss://${parsed.host}`;
  }

  return `${wsBase}/ws/paper?token=${encodedToken}`;
}
