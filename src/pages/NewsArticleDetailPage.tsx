import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, ExternalLink, Newspaper, RefreshCw, Tag } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import { SeoHead } from '../components/seo/SeoHead';
import { NewsArticleVisual } from '../components/news/NewsArticleVisual';
import { buildNewsArticleSlug, findNewsArticleBySlug } from '../utils/newsSlug';
import { formatRelativeTime, formatTimestampIST } from '../utils/formatters';
import { isSafeHttpUrl } from '../utils/northmanAiMath';
import { SkeletonBlock, UnavailableStatePanel } from '../components/ui/StateViews';

export function NewsArticleDetailPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { news, newsStatus, newsError, referenceNowMs, refreshNews } = useTerminalData();

  const article = useMemo(() => findNewsArticleBySlug(news, slug), [news, slug]);

  const related = useMemo(() => {
    if (!article) return [];
    return news
      .filter((n) => n.id !== article.id && (n.category === article.category || n.source === article.source))
      .slice(0, 6);
  }, [news, article]);

  if (newsStatus === 'loading' && !article) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 pb-10">
        <SkeletonBlock className="h-4 w-36" />
        <SkeletonBlock className="h-64 w-full rounded-xl" />
        <SkeletonBlock className="h-8 w-3/4" />
        <SkeletonBlock className="h-24 w-full" />
      </div>
    );
  }

  if (newsStatus === 'unavailable' && !article) {
    return (
      <div className="mx-auto max-w-4xl pb-10">
        <UnavailableStatePanel
          title="News Dispatch Temporarily Unavailable"
          message={newsError ?? 'Unable to retrieve financial RSS feeds right now.'}
          onRetry={() => void refreshNews()}
        />
      </div>
    );
  }

  if (!article) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border border-nm-border bg-nm-bg-card p-8 text-center space-y-4">
        <Newspaper className="h-8 w-8 text-nm-text-muted mx-auto" aria-hidden="true" />
        <h1 className="text-xl font-semibold text-nm-text-primary">News Article Not Found</h1>
        <p className="text-xs sm:text-sm text-nm-text-secondary max-w-lg mx-auto">
          This dispatch has rotated out of the active RSS window or the URL is invalid. Browse current financial headlines in the Market News hub.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/news"
            className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-4 py-2 text-xs font-semibold text-nm-bg-primary hover:opacity-90"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Market News</span>
          </Link>
          <button
            type="button"
            onClick={() => void refreshNews()}
            className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-elevated px-4 py-2 text-xs font-medium text-nm-text-primary hover:border-nm-blue cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh Wire</span>
          </button>
        </div>
      </div>
    );
  }

  const externalHref = isSafeHttpUrl(article.url) ? article.url : null;

  return (
    <article className="mx-auto max-w-4xl space-y-6 pb-12">
      <SeoHead
        title={`${article.title} — ${article.source} | NorthMan Market News`}
        description={
          article.summary ||
          `${article.title} — ${article.category} dispatch published by ${article.source} on NorthMan Analytics.`
        }
      />

      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-mono text-nm-text-muted">
        <Link to="/" className="hover:text-nm-text-primary transition-colors">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <Link to="/news" className="hover:text-nm-text-primary transition-colors">
          Market News
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-nm-text-secondary truncate">{article.category}</span>
      </nav>

      <div className="rounded-xl border border-nm-border bg-nm-bg-card p-5 sm:p-7 space-y-5">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="rounded border border-nm-blue/30 bg-nm-blue/10 px-2 py-0.5 font-semibold text-nm-blue">
              {article.category}
            </span>
            <span className="text-nm-green font-semibold">{article.source}</span>
            <span aria-hidden="true" className="text-nm-text-muted">·</span>
            <span className="inline-flex items-center gap-1 text-nm-text-muted">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <time dateTime={article.publishedAt}>
                {formatTimestampIST(article.publishedAt)} ({formatRelativeTime(article.timestampMs, referenceNowMs)})
              </time>
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl md:text-[26px] font-semibold leading-snug tracking-tight text-nm-text-primary text-balance">
            {article.title}
          </h1>
        </header>

        <NewsArticleVisual
          src={article.imageUrl}
          alt={article.title}
          source={article.source}
          category={article.category}
          tags={article.tags}
          className="max-h-[380px]"
        />

        <div className="space-y-4 text-sm sm:text-[15px] leading-relaxed text-nm-text-secondary">
          <p className="text-nm-text-primary font-medium">
            {article.summary || `${article.title} — reported by ${article.source} under ${article.category}.`}
          </p>

          <p className="text-xs text-nm-text-muted border-t border-nm-border-subtle pt-4">
            Source Attribution: Published by <strong className="text-nm-text-secondary">{article.source}</strong> on{' '}
            <span className="font-mono">{article.publishedAt}</span>. NorthMan Analytics indexes public RSS dispatches strictly for informational market monitoring.
          </p>
        </div>

        <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-nm-border-subtle pt-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
            <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{article.tags.join(' · ')}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/news"
              className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-elevated px-3.5 py-2 text-xs font-medium text-nm-text-primary hover:border-nm-blue transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>All Market News</span>
            </Link>
            {externalHref && (
              <a
                href={externalHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-3.5 py-2 text-xs font-semibold text-nm-bg-primary hover:opacity-90 transition-opacity"
              >
                <span>Read Original Source ({article.source})</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        </footer>
      </div>

      {related.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-nm-text-muted font-mono">
            Related Dispatches
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {related.map((item) => (
              <Link
                key={item.id}
                to={`/news/${encodeURIComponent(buildNewsArticleSlug(item))}`}
                className="rounded-lg border border-nm-border-subtle bg-nm-bg-card p-4 hover:border-nm-border transition-colors space-y-1.5"
              >
                <div className="text-[11px] font-mono text-nm-blue">
                  {item.source} · {formatRelativeTime(item.timestampMs, referenceNowMs)}
                </div>
                <div className="text-sm font-medium text-nm-text-primary line-clamp-2">
                  {item.title}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
