import crypto from 'crypto';
import { XMLParser } from 'fast-xml-parser';
import { fetchLiveRssNews } from './newsService.ts';
import type { IpoAnnouncementItem } from '../../src/types/ipo.ts';
import { containsProhibitedGreyMarketTerms } from '../../src/utils/ipoCalculations.ts';

const SEBI_RSS_URL = 'https://www.sebi.gov.in/sebirss.xml';
const MAX_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 5500;
const ALLOWED_PDF_MAX_BYTES = 50 * 1024 * 1024; // 50 MB

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  trimValues: true,
  processEntities: false,
});

function sanitizePlainText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
}

export function isSafePublicHttpsUrl(urlStr: unknown, allowedHosts?: string[]): string | null {
  if (typeof urlStr !== 'string' || !urlStr.trim()) return null;
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    // Block loopback, link-local, and private network ranges
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    if (allowedHosts && !allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function validateSafePdfMeta(input: {
  filename: string;
  sizeBytes: number;
  mimeType: string;
  sourceUrl?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const name = (input.filename ?? '').trim();

  if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) {
    errors.push('Invalid filename: path traversal characters are not permitted.');
  } else if (!/\.pdf$/i.test(name)) {
    errors.push('Only .pdf offer documents are accepted.');
  }

  if (input.mimeType !== 'application/pdf') {
    errors.push('MIME type must strictly be application/pdf.');
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > ALLOWED_PDF_MAX_BYTES) {
    errors.push('PDF size must be between 1 byte and 50 MB.');
  }

  if (input.sourceUrl) {
    const safeUrl = isSafePublicHttpsUrl(input.sourceUrl);
    if (!safeUrl) {
      errors.push('Source URL must be a valid public http/https link.');
    }
  }

  return { valid: errors.length === 0, errors };
}

function stableAnnouncementId(sourceId: string, url: string, title: string): string {
  return `${sourceId}-${crypto.createHash('sha256').update(`${url}|${title}`).digest('hex').slice(0, 16)}`;
}

async function fetchWithRetry(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'NorthManAnalytics-RSSReader/1.0 (+https://www.sebi.gov.in/)',
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9',
        },
      });
      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('RSS fetch failed');
}

export async function fetchSebiIpoAnnouncements(): Promise<{
  items: IpoAnnouncementItem[];
  status: 'ok' | 'error';
  message: string;
}> {
  const retrievedAt = new Date().toISOString();
  try {
    const res = await fetchWithRetry(SEBI_RSS_URL);
    if (!res.ok) {
      return { items: [], status: 'error', message: `SEBI RSS returned HTTP ${res.status}` };
    }
    const xmlText = await res.text();
    const parsed = xmlParser.parse(xmlText) as {
      rss?: { channel?: { item?: Array<Record<string, unknown>> | Record<string, unknown> } };
    };
    const rawItems = parsed?.rss?.channel?.item;
    const list = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

    const ipoPattern =
      /\b(ipo|public\s+issue|draft\s+red\s+herring|drhp|rhp|prospectus|icdr|issue\s+of\s+capital|listing|sme\s+exchange|offer\s+for\s+sale|anchor\s+investor|registrar\s+to\s+an\s+issue|merchant\s+banker)\b/i;

    const results: IpoAnnouncementItem[] = [];
    for (const raw of list) {
      const title = sanitizePlainText(raw.title);
      const summary = sanitizePlainText(raw.description);
      const url = isSafePublicHttpsUrl(raw.link, ['sebi.gov.in']);
      if (!title || !url) continue;
      if (containsProhibitedGreyMarketTerms(`${title} ${summary}`)) continue;
      if (!ipoPattern.test(`${title} ${summary}`)) continue;

      const pubMs = typeof raw.pubDate === 'string' ? Date.parse(raw.pubDate) : NaN;
      results.push({
        id: stableAnnouncementId('sebi-rss', url, title),
        sourceId: 'sebi-rss',
        sourceName: 'SEBI Official RSS',
        title,
        summary: summary || 'Official regulatory update published on SEBI.',
        url,
        publishedAt: Number.isFinite(pubMs) ? new Date(pubMs).toISOString() : null,
        category: 'SEBI Regulatory',
        dataStatus: 'verified',
        retrievedAt,
      });
    }

    return {
      items: results.slice(0, 20),
      status: 'ok',
      message: `Parsed ${list.length} SEBI RSS entries; matched ${results.length} public-issue items.`,
    };
  } catch (err) {
    return {
      items: [],
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to reach SEBI RSS feed',
    };
  }
}

export async function fetchPublicIpoNewsAnnouncements(): Promise<{
  items: IpoAnnouncementItem[];
  status: 'ok' | 'error';
  message: string;
}> {
  const retrievedAt = new Date().toISOString();
  try {
    const cache = await fetchLiveRssNews();
    const articles = Array.isArray(cache.articles) ? cache.articles : [];
    const ipoPattern = /\b(ipo|drhp|rhp|initial public offering|public issue|sme ipo|listing debut|offer for sale|sebi nod|sebi approval)\b/i;
    const seen = new Set<string>();
    const results: IpoAnnouncementItem[] = [];

    for (const article of articles) {
      const combined = `${article.title} ${article.summary}`;
      if (!ipoPattern.test(combined)) continue;
      // Strictly strip any GMP / grey-market / Kostak / sauda articles
      if (containsProhibitedGreyMarketTerms(combined)) continue;
      const safeUrl = isSafePublicHttpsUrl(article.url);
      if (!safeUrl || seen.has(safeUrl)) continue;
      seen.add(safeUrl);

      results.push({
        id: stableAnnouncementId('northman-news-rss', safeUrl, article.title),
        sourceId: 'northman-news-rss',
        sourceName: article.source || 'Financial News RSS',
        title: sanitizePlainText(article.title),
        summary: sanitizePlainText(article.summary),
        url: safeUrl,
        publishedAt: article.publishedAt || null,
        category: /\blisting\b/i.test(combined) ? 'Listing Update' : 'IPO Filing / News',
        dataStatus: 'awaiting_verification',
        retrievedAt,
      });
    }

    return {
      items: results.slice(0, 25),
      status: 'ok',
      message: `Matched ${results.length} GMP-free IPO news headlines.`,
    };
  } catch (err) {
    return {
      items: [],
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to fetch IPO RSS headlines',
    };
  }
}
