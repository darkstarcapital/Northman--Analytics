import type { NewsArticle } from '../types/terminal.ts';

function slugifyTitleSegment(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/g, '');
  return base || 'market-dispatch';
}

export function buildNewsArticleSlug(article: Pick<NewsArticle, 'id' | 'title'>): string {
  const titlePart = slugifyTitleSegment(article.title);
  const idPart = article.id
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!idPart) return titlePart;
  return `${titlePart}--${idPart}`;
}

export function findNewsArticleBySlug(
  articles: NewsArticle[],
  rawSlug: string
): NewsArticle | undefined {
  if (!rawSlug || !articles.length) return undefined;
  let decoded = rawSlug;
  try {
    decoded = decodeURIComponent(rawSlug);
  } catch {
    decoded = rawSlug;
  }
  const clean = decoded.trim().toLowerCase();
  if (!clean) return undefined;

  // 1. Exact canonical slug match
  const exact = articles.find((a) => buildNewsArticleSlug(a).toLowerCase() === clean);
  if (exact) return exact;

  // 2. Trailing double-hyphen ID match (resilient to minor headline tweaks)
  const sepIdx = clean.lastIndexOf('--');
  if (sepIdx !== -1) {
    const idPart = clean.slice(sepIdx + 2);
    const byId = articles.find((a) => a.id.toLowerCase() === idPart);
    if (byId) return byId;
  }

  // 3. Direct article ID or pure title slug fallback
  return articles.find(
    (a) =>
      a.id.toLowerCase() === clean ||
      slugifyTitleSegment(a.title) === clean
  );
}
