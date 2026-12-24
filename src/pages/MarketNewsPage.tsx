import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import { useTerminalData } from '../hooks/useTerminalData';
import type { NewsArticle, NewsCategory } from '../types/terminal';
import { formatRelativeTime, formatTimestampIST } from '../utils/formatters';
import { filterNewsArticles } from '../utils/marketMath';
import { buildNewsArticleSlug } from '../utils/newsSlug';
import { cn } from '../utils/cn';
import { NewsArticleVisual } from '../components/news/NewsArticleVisual';
import {
  EmptyStatePanel,
  SkeletonBlock,
  UnavailableStatePanel,
} from '../components/ui/StateViews';

const NEWS_CATEGORIES: NewsCategory[] = [
  'All',
  'Indian Markets',
  'Global Markets',
  'Company News',
  'Sector News',
  'Economy',
  'Policy & Regulation',
  'Defense & Banking',
];

export function MarketNewsPage() {
  const [searchParams] = useSearchParams();
  const { news, newsStatus, newsError, newsFetchedAt, referenceNowMs, refreshNews } = useTerminalData();
  const [category, setCategory] = useState<NewsCategory>('All');
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [sortBy, setSortBy] = useState<'latest' | 'source'>('latest');

  useEffect(() => {
    const paramQ = searchParams.get('q');
    if (paramQ !== null) setQuery(paramQ);
  }, [searchParams]);

  const filtered = useMemo(
    () => filterNewsArticles(news, category, query, sortBy),
    [news, category, query, sortBy]
  );

  const featured: NewsArticle | undefined = filtered[0];
  const restArticles = filtered.slice(1);

  return (
    <div className="space-y-4 md:space-y-6">
      <section className="flex flex-col gap-2.5 border-b border-nm-border-subtle pb-3 md:pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-lg md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            Market News
          </h1>
          <p className="mt-0.5 text-xs md:text-sm text-nm-text-secondary">
            <span className="sm:hidden">Equities, macro policy &amp; global markets.</span>
            <span className="hidden sm:inline">Curated financial intelligence across Indian equities, macro policy, defence, banking, and global markets.</span>
          </p>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-3 text-xs text-nm-text-muted shrink-0">
          {newsFetchedAt && (
            <span className="font-mono tabular-nums whitespace-nowrap">
              Synced {formatTimestampIST(newsFetchedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={() => void refreshNews()}
            className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 min-h-[44px] md:min-h-0 md:py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-blue transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={cn('h-3.5 w-3.5 shrink-0', newsStatus === 'loading' && 'animate-spin')} />
            <span>Refresh Wire</span>
          </button>
        </div>
      </section>

      {/* Filters & Search Bar */}
      <section className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div
          className="flex md:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-1"
          role="tablist"
          aria-label="News categories"
        >
          {NEWS_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat)}
                className={cn(
                  'px-2.5 md:px-2 min-h-[38px] md:min-h-0 md:py-1 text-xs md:text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                  active
                    ? 'bg-nm-bg-elevated text-nm-green border border-nm-border'
                    : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                )}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto shrink-0">
          <div className="relative flex-1 md:flex-initial">
            <Search
              className="pointer-events-none absolute left-3 md:left-2.5 top-1/2 h-4 w-4 md:h-3.5 md:w-3.5 -translate-y-1/2 text-nm-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search headlines, sources..."
              aria-label="Search market news"
              className="h-11 md:h-8 w-full md:w-52 rounded-md border border-nm-border bg-nm-bg-secondary pl-9 md:pl-8 pr-3 text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'latest' | 'source')}
            aria-label="Sort news articles"
            className="h-11 md:h-8 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-2.5 text-base md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none cursor-pointer shrink-0"
          >
            <option value="latest">Sort: Latest First</option>
            <option value="source">Sort: By Source</option>
          </select>
        </div>
      </section>

      {/* Main Content */}
      {newsStatus === 'loading' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5">
              <SkeletonBlock className="aspect-[16/9] w-full" />
              <SkeletonBlock className="h-3 w-32" />
              <SkeletonBlock className="h-5 w-full" />
              <SkeletonBlock className="h-12 w-full" />
            </div>
          ))}
        </div>
      ) : newsStatus === 'unavailable' ? (
        <UnavailableStatePanel
          title="Financial News Feeds Unavailable"
          message={newsError ?? 'Unable to connect to live financial news feeds.'}
          onRetry={() => void refreshNews()}
        />
      ) : filtered.length === 0 ? (
        <EmptyStatePanel
          title="No matching articles"
          description="Try broadening your keyword search or switching to All categories."
          action={
            <button
              type="button"
              onClick={() => {
                setCategory('All');
                setQuery('');
              }}
              className="rounded-md border border-nm-border bg-nm-bg-elevated px-3.5 min-h-[44px] md:min-h-0 md:py-1.5 text-xs font-medium text-nm-text-primary hover:border-nm-green cursor-pointer"
            >
              Reset Filters
            </button>
          }
        />
      ) : (
        <div className="space-y-4 md:space-y-6">
          {/* Featured Story — Image strictly above headline & body */}
          {featured && (
            <article
              data-testid="news-featured-card"
              className="group flex flex-col gap-4 rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 transition-colors hover:border-nm-border"
            >
              <Link
                to={`/news/${encodeURIComponent(buildNewsArticleSlug(featured))}`}
                className="flex flex-col gap-4"
              >
                <NewsArticleVisual
                  src={featured.imageUrl}
                  alt={featured.title}
                  source={featured.source}
                  category={featured.category}
                  tags={featured.tags}
                  className="max-h-[300px]"
                />
                <div className="flex flex-col justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-nm-text-muted">
                    <span className="font-semibold text-nm-green">Featured Dispatch</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-nm-blue">{featured.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featured.source}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {formatRelativeTime(featured.timestampMs, referenceNowMs)}
                    </span>
                  </div>
                  <h2 className="text-lg md:text-xl font-semibold leading-snug text-nm-text-primary group-hover:text-nm-green transition-colors text-balance">
                    {featured.title}
                  </h2>
                  {featured.summary && (
                    <p className="text-xs md:text-sm leading-relaxed text-nm-text-secondary line-clamp-3">
                      {featured.summary}
                    </p>
                  )}
                </div>
              </Link>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-nm-border-subtle pt-3 text-xs">
                <span className="text-nm-text-muted truncate">
                  Topics: {featured.tags.join(' · ')}
                </span>
                <div className="flex items-center gap-4 shrink-0">
                  <Link
                    to={`/news/${encodeURIComponent(buildNewsArticleSlug(featured))}`}
                    className="font-medium text-nm-green hover:underline"
                  >
                    Read Dispatch
                  </Link>
                  <a
                    href={featured.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-nm-text-secondary hover:text-nm-text-primary"
                  >
                    <span>Source</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </article>
          )}

          {/* Newsroom Grid — Image strictly above headline & body on every article */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {restArticles.map((article) => (
              <article
                key={article.id}
                data-testid="news-article-card"
                className="group flex flex-col justify-between rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 transition-colors hover:border-nm-border hover:bg-nm-bg-hover/60"
              >
                <Link
                  to={`/news/${encodeURIComponent(buildNewsArticleSlug(article))}`}
                  className="space-y-3 block"
                >
                  <NewsArticleVisual
                    src={article.imageUrl}
                    alt={article.title}
                    source={article.source}
                    category={article.category}
                    tags={article.tags}
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-nm-text-muted">
                      <span className="font-medium text-nm-blue">{article.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{article.source}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatRelativeTime(article.timestampMs, referenceNowMs)}</span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold leading-snug text-nm-text-primary group-hover:text-nm-green transition-colors line-clamp-3">
                      {article.title}
                    </h3>
                    {article.summary && (
                      <p className="mt-2 text-xs leading-relaxed text-nm-text-secondary line-clamp-2">
                        {article.summary}
                      </p>
                    )}
                  </div>
                </Link>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-nm-border-subtle pt-2.5 text-[11px] text-nm-text-muted">
                  <span className="truncate">{article.tags.join(' · ')}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    <Link
                      to={`/news/${encodeURIComponent(buildNewsArticleSlug(article))}`}
                      className="font-medium text-nm-green hover:underline"
                    >
                      Details
                    </Link>
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-nm-text-secondary hover:text-nm-text-primary"
                    >
                      <span>Source</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
