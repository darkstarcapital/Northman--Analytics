import crypto from 'crypto';
import { XMLParser } from 'fast-xml-parser';
import type { NewsArticle, NewsCategory } from '../../src/types/terminal.ts';
import { isSafeHttpUrl, sanitizeUntrustedText } from '../../src/utils/northmanAiMath.ts';

export interface NewsCache {
  fetchedAt: number;
  status: 'ok' | 'unavailable';
  articles: NewsArticle[];
  error?: string;
}

let newsCache: NewsCache | null = null;
const NEWS_TTL_MS = 5 * 60 * 1000;

const RSS_FEEDS: { url: string; source: string; defaultCategory: Exclude<NewsCategory, 'All'> }[] = [
  { url: 'https://www.livemint.com/rss/markets', source: 'LiveMint', defaultCategory: 'Indian Markets' },
  { url: 'https://www.livemint.com/rss/companies', source: 'LiveMint', defaultCategory: 'Company News' },
  { url: 'https://www.livemint.com/rss/economy', source: 'LiveMint', defaultCategory: 'Economy' },
  { url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms', source: 'Economic Times', defaultCategory: 'Indian Markets' },
];

function stripHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

const BROKERAGE_MENTION_RE =
  /\b(?:motilal\s+oswal|goldman\s+sachs|morgan\s+stanley|j\.?p\.?\s*morgan|jefferies|nomura|kotak\s+(?:securities|institutional)|icici\s+(?:direct|securities)|hdfc\s+securities|axis\s+(?:capital|securities)|sbi\s+(?:caps|securities)|clsa|ubs|citigroup|citi|hsbc\s+research|macquarie|bernstein|nirmal\s+bang|emkay|jm\s+financial|prabhudas\s+lilladher|antique\s+stock|elara\s+capital|nuvama)\b/gi;

export function classifyArticle(
  title: string,
  summary: string,
  fallback: Exclude<NewsCategory, 'All'>
): { category: Exclude<NewsCategory, 'All'>; tags: string[] } {
  const rawCombined = `${title} ${summary}`;
  const strippedCombined = rawCombined.replace(BROKERAGE_MENTION_RE, ' ');
  const text = strippedCombined.toLowerCase();
  const tags: string[] = [];

  const hasDefenseAcronym = /\b(?:HAL|BEL|BDL|BEML|GRSE)\b/.test(strippedCombined);
  const hasDefensePhrase =
    /\b(?:hindustan aeronautics|bharat electronics|bharat dynamics|mazagon dock|cochin shipyard|defence|defense|fighter jet|missile|radar|aerospace|shipbuilding|ordnance|tejas|brahmos|artillery|armoured)\b/.test(
      text
    );
  const hasDefense = hasDefenseAcronym || hasDefensePhrase;

  const hasBanking =
    /\b(?:hdfc bank|icici bank|state bank of india|sbi|kotak mahindra|axis bank|indusind bank|bank of baroda|pnb|canara bank|federal bank|idfc first|au small finance|nbfc|banking|bank stocks|private banks|psu banks|lenders|net interest|loan growth|deposit growth|npa)\b/.test(
      text
    );

  if (hasDefense) {
    tags.push('Defense');
  }
  if (hasBanking) {
    tags.push('Banking');
  }
  if (/\b(?:infosys|tcs|wipro|hcltech|hcl tech|tech mahindra|it stocks|nifty it|software services)\b/.test(text)) {
    tags.push('IT');
  }
  if (/\b(?:rbi|sebi|fed|policy|repo rate|tariff|regulation|budget|ministry)\b/.test(text)) {
    tags.push('Policy');
  }
  if (/\b(?:nifty|sensex|bse|nse|ipo|fii|dii)\b/.test(text)) {
    tags.push('NSE/BSE');
  }

  let category = fallback;
  if (hasDefense || hasBanking) {
    category = 'Defense & Banking';
  } else if (/\b(?:fed|wall street|nasdaq|s&p|us market|china|europe|global|oil|brent|gold)\b/.test(text)) {
    category = 'Global Markets';
  } else if (/\b(?:rbi|sebi|policy|regulation|gst|tax|monetary)\b/.test(text)) {
    category = 'Policy & Regulation';
  } else if (/\b(?:gdp|inflation|cpi|wpi|fiscal|trade deficit|economy|macro)\b/.test(text)) {
    category = 'Economy';
  } else if (tags.includes('IT') || /\b(?:sector|auto|pharma|metal|telecom)\b/.test(text)) {
    category = 'Sector News';
  }

  const catLower = category.toLowerCase();
  const dedupedTags = tags.filter((t) => {
    const tl = t.toLowerCase();
    if (tl === catLower) return false;
    if (catLower.includes(tl)) return false;
    return true;
  });

  return {
    category,
    tags: dedupedTags.slice(0, 2),
  };
}

export function isPublicSafeHttpUrl(raw: unknown): raw is string {
  if (!isSafeHttpUrl(raw)) return false;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^0\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^(fc|fd|fe80)/i.test(host.replace(/^\[|\]$/g, ''))
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const TRACKER_IMAGE_RE = /(?:1x1|pixel|spacer|doubleclick|googlesyndication|scorecardresearch|adservice|feedburner\.com\/~ff|blank\.gif|transparent\.png)/i;

function normalizeCandidateImageUrl(raw: unknown, baseArticleUrl?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let cleaned = raw
    .trim()
    .replace(/&amp;/g, '&')
    .replace(/^['"]|['"]$/g, '');
  if (!cleaned || TRACKER_IMAGE_RE.test(cleaned)) return undefined;
  if (cleaned.startsWith('//')) {
    cleaned = `https:${cleaned}`;
  } else if (cleaned.startsWith('/') && baseArticleUrl) {
    try {
      cleaned = new URL(cleaned, baseArticleUrl).toString();
    } catch {
      return undefined;
    }
  }
  return isPublicSafeHttpUrl(cleaned) ? cleaned : undefined;
}

function readAttrUrl(node: unknown): string | undefined {
  if (!node) return undefined;
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    for (const entry of node) {
      const url = readAttrUrl(entry);
      if (url) return url;
    }
    return undefined;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const mime = typeof obj['@_type'] === 'string' ? obj['@_type'].toLowerCase() : '';
    const candidate = (obj['@_url'] ?? obj.url ?? obj['@_href']) as unknown;
    if (typeof candidate === 'string') {
      if (!mime || mime.startsWith('image/') || /\.(?:jpg|jpeg|png|webp|avif)(?:\?|$)/i.test(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

export function extractImageFromItem(
  item: Record<string, unknown>,
  baseArticleUrl?: string
): string | undefined {
  const candidates: unknown[] = [
    readAttrUrl(item['media:content']),
    readAttrUrl(item['media:thumbnail']),
  ];

  const mediaGroup = item['media:group'] as Record<string, unknown> | undefined;
  if (mediaGroup && typeof mediaGroup === 'object') {
    candidates.push(readAttrUrl(mediaGroup['media:content']));
    candidates.push(readAttrUrl(mediaGroup['media:thumbnail']));
  }

  candidates.push(readAttrUrl(item.enclosure));
  candidates.push(readAttrUrl(item.image));
  candidates.push(readAttrUrl(item.thumbnail));

  const htmlFields = [
    item['content:encoded'],
    item.description,
    item.content,
    item.summary,
  ];
  for (const field of htmlFields) {
    if (typeof field !== 'string') continue;
    const match = /<img[^>]+src=["']([^"']+)["']/i.exec(field);
    if (match?.[1]) candidates.push(match[1]);
  }

  for (const cand of candidates) {
    const valid = normalizeCandidateImageUrl(cand, baseArticleUrl);
    if (valid) return valid;
  }
  return undefined;
}

export function extractOgImageFromHtml(html: string, baseUrl: string): string | undefined {
  if (!html) return undefined;
  const metaMatches = html.match(/<meta\b[^>]{1,600}>/gi) ?? [];
  for (const tag of metaMatches.slice(0, 60)) {
    const propMatch = /(?:property|name)\s*=\s*["'](og:image(?::secure_url)?|twitter:image(?::src)?)["']/i.exec(tag);
    if (!propMatch) continue;
    const contentMatch = /content\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!contentMatch?.[1]) continue;
    const resolved = normalizeCandidateImageUrl(contentMatch[1], baseUrl);
    if (resolved) return resolved;
  }
  return undefined;
}

const ogImageCache = new Map<string, { url: string | null; cachedAt: number }>();
const OG_CACHE_TTL_MS = 30 * 60 * 1000;

async function enrichMissingNewsImages(articles: NewsArticle[]): Promise<void> {
  const missing = articles.filter((art) => {
    if (art.imageUrl) return false;
    const cached = ogImageCache.get(art.url);
    if (cached && Date.now() - cached.cachedAt < OG_CACHE_TTL_MS) {
      if (cached.url) art.imageUrl = cached.url;
      return false;
    }
    return isPublicSafeHttpUrl(art.url);
  });

  const batch = missing.slice(0, 10);
  if (batch.length === 0) return;

  await Promise.allSettled(
    batch.map(async (art) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2200);
      try {
        const res = await fetch(art.url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'NorthManAnalytics/1.0' },
        });
        if (!res.ok) {
          ogImageCache.set(art.url, { url: null, cachedAt: Date.now() });
          return;
        }
        const html = (await res.text()).slice(0, 80_000);
        const ogUrl = extractOgImageFromHtml(html, art.url);
        ogImageCache.set(art.url, { url: ogUrl ?? null, cachedAt: Date.now() });
        if (ogUrl) art.imageUrl = ogUrl;
      } catch {
        ogImageCache.set(art.url, { url: null, cachedAt: Date.now() });
      } finally {
        clearTimeout(timeout);
      }
    })
  );
}

export async function fetchLiveRssNews(): Promise<NewsCache> {
  if (newsCache && Date.now() - newsCache.fetchedAt < NEWS_TTL_MS && newsCache.articles.length > 0) {
    return newsCache;
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
  });

  const collected: NewsArticle[] = [];
  const seenTitles = new Set<string>();

  await Promise.allSettled(
    RSS_FEEDS.map(async (feed) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(feed.url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'NorthManAnalytics/1.0' },
        });
        if (!resp.ok) return;
        const xml = await resp.text();
        const parsed = parser.parse(xml);
        const rawItems = parsed?.rss?.channel?.item;
        const items: Record<string, unknown>[] = Array.isArray(rawItems)
          ? rawItems
          : rawItems
            ? [rawItems]
            : [];

        for (const item of items.slice(0, 18)) {
          const title = sanitizeUntrustedText(stripHtml(item.title), 240);
          if (!title || seenTitles.has(title.toLowerCase())) continue;
          seenTitles.add(title.toLowerCase());

          const summary = sanitizeUntrustedText(stripHtml(item.description), 260);
          const link = typeof item.link === 'string' ? item.link.trim() : '';
          if (!isPublicSafeHttpUrl(link)) continue;

          const pubRaw = typeof item.pubDate === 'string' ? item.pubDate : new Date().toISOString();
          const ts = Date.parse(pubRaw);
          const timestampMs = Number.isFinite(ts) ? ts : Date.now();
          const { category, tags } = classifyArticle(title, summary, feed.defaultCategory);

          const linkHash = crypto.createHash('sha1').update(link).digest('hex').slice(0, 14);
          collected.push({
            id: `${feed.source.toLowerCase().replace(/\s+/g, '-')}-${linkHash}`,
            title,
            summary,
            source: feed.source,
            publishedAt: new Date(timestampMs).toISOString(),
            timestampMs,
            category,
            tags,
            url: link,
            imageUrl: extractImageFromItem(item, link),
          });
        }
      } finally {
        clearTimeout(timeout);
      }
    })
  );

  collected.sort((a, b) => b.timestampMs - a.timestampMs);
  if (collected.length > 0) {
    await enrichMissingNewsImages(collected);
    collected[0].featured = true;
    newsCache = {
      fetchedAt: Date.now(),
      status: 'ok',
      articles: collected,
    };
    return newsCache;
  }

  const unavailable: NewsCache = {
    fetchedAt: Date.now(),
    status: 'unavailable',
    articles: [],
    error: 'External financial news feeds could not be reached from this environment.',
  };
  newsCache = unavailable;
  return unavailable;
}

export async function searchLiveFinancialNews(
  query: string,
  limit = 8
): Promise<{ status: 'ok' | 'unavailable'; articles: NewsArticle[]; fetchedAt: string; error?: string }> {
  const feed = await fetchLiveRssNews();
  const terms = query
    .toLowerCase()
    .split(/[\s,./-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (terms.length === 0) {
    return {
      status: feed.status,
      articles: feed.articles.slice(0, limit),
      fetchedAt: new Date(feed.fetchedAt).toISOString(),
      error: feed.error,
    };
  }

  const scored = feed.articles
    .map((art) => {
      const hay = `${art.title} ${art.summary} ${art.tags.join(' ')} ${art.category}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (hay.includes(term)) score += art.title.toLowerCase().includes(term) ? 3 : 1;
      }
      return { art, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.art.timestampMs - a.art.timestampMs);

  return {
    status: feed.status,
    articles: scored.slice(0, limit).map((s) => s.art),
    fetchedAt: new Date(feed.fetchedAt).toISOString(),
    error: feed.error,
  };
}
