import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NewsArticle } from '../../types/terminal';
import { formatRelativeTime } from '../../utils/formatters';
import { getRollingNewsWindow } from '../../utils/marketMath';
import { cn } from '../../utils/cn';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface AutoScrollingNewsProps {
  articles: NewsArticle[];
  visibleCount?: number;
  intervalMs?: number;
  compact?: boolean;
  referenceNowMs?: number;
}

export function AutoScrollingNews({
  articles,
  visibleCount = 3,
  intervalMs = 4500,
  compact = false,
  referenceNowMs,
}: AutoScrollingNewsProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [translateY, setTranslateY] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [focusPaused, setFocusPaused] = useState(false);
  const [touchPaused, setTouchPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const slotRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const stepTimerRef = useRef<number | null>(null);
  const touchResumeTimerRef = useRef<number | null>(null);

  const feed = useMemo(() => articles.slice(0, 12), [articles]);
  const canScroll = feed.length > visibleCount;
  const isPaused = hoverPaused || focusPaused || touchPaused || reducedMotion || !canScroll;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    setActiveIndex(0);
    setTranslateY(0);
    setIsTransitioning(false);
  }, [feed.length]);

  const windowArticles = useMemo(() => {
    const count = canScroll ? visibleCount + 1 : visibleCount;
    return getRollingNewsWindow(feed, activeIndex, count);
  }, [feed, activeIndex, visibleCount, canScroll]);

  const measureViewportHeight = useCallback(() => {
    const visibleEls = slotRefs.current.slice(0, Math.min(visibleCount, windowArticles.length));
    let sum = 0;
    let measured = 0;
    for (const el of visibleEls) {
      if (el) {
        sum += el.getBoundingClientRect().height;
        measured += 1;
      }
    }
    if (measured > 0) {
      setViewportHeight(Math.ceil(sum));
    }
  }, [visibleCount, windowArticles.length]);

  useIsomorphicLayoutEffect(() => {
    measureViewportHeight();
  }, [measureViewportHeight, windowArticles]);

  useEffect(() => {
    const firstEl = slotRefs.current[0];
    if (!firstEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!isTransitioning) measureViewportHeight();
    });
    observer.observe(firstEl);
    return () => observer.disconnect();
  }, [isTransitioning, measureViewportHeight]);

  const triggerStep = useCallback(() => {
    if (isPaused || isTransitioning) return;
    const firstCard = slotRefs.current[0];
    if (!firstCard) return;
    const shiftHeight = firstCard.getBoundingClientRect().height;
    if (shiftHeight <= 0) return;

    setIsTransitioning(true);
    setTranslateY(-shiftHeight);

    if (stepTimerRef.current !== null) {
      window.clearTimeout(stepTimerRef.current);
    }
    stepTimerRef.current = window.setTimeout(() => {
      setIsTransitioning(false);
      setTranslateY(0);
      setActiveIndex((prev) => (feed.length > 0 ? (prev + 1) % feed.length : 0));
      stepTimerRef.current = null;
    }, 660);
  }, [feed.length, isPaused, isTransitioning]);

  useEffect(() => {
    if (isPaused) return;
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      triggerStep();
    }, intervalMs);

    return () => window.clearInterval(interval);
  }, [intervalMs, isPaused, triggerStep]);

  useEffect(() => {
    return () => {
      if (stepTimerRef.current !== null) window.clearTimeout(stepTimerRef.current);
      if (touchResumeTimerRef.current !== null) window.clearTimeout(touchResumeTimerRef.current);
    };
  }, []);

  const handleTouchStart = () => {
    setTouchPaused(true);
    if (touchResumeTimerRef.current !== null) {
      window.clearTimeout(touchResumeTimerRef.current);
    }
  };

  const handleTouchEnd = () => {
    if (touchResumeTimerRef.current !== null) {
      window.clearTimeout(touchResumeTimerRef.current);
    }
    touchResumeTimerRef.current = window.setTimeout(() => {
      setTouchPaused(false);
    }, 4000);
  };

  if (feed.length === 0) return null;

  return (
    <div
      className="relative overflow-hidden touch-pan-y"
      style={viewportHeight ? { height: `${viewportHeight}px`, transition: 'height 280ms cubic-bezier(0.22, 1, 0.36, 1)' } : undefined}
      onMouseEnter={() => setHoverPaused(true)}
      onMouseLeave={() => setHoverPaused(false)}
      onFocusCapture={() => setFocusPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocusPaused(false);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      data-testid="auto-scrolling-news"
      data-paused={isPaused ? 'true' : 'false'}
    >
      <div
        style={{
          transform: `translate3d(0, ${translateY}px, 0)`,
          transition: isTransitioning
            ? 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none',
          willChange: canScroll ? 'transform' : undefined,
        }}
      >
        {windowArticles.map((item, idx) => {
          const catLower = item.category.toLowerCase();
          const sourceLower = item.source.toLowerCase();
          const cleanTags = item.tags
            .filter((t) => {
              const tl = t.trim().toLowerCase();
              if (!tl) return false;
              if (tl === catLower || tl === sourceLower) return false;
              if (catLower.includes(tl) || sourceLower.includes(tl)) return false;
              return true;
            })
            .slice(0, 2);

          return (
            <a
              key={item.id}
              ref={(el) => {
                slotRefs.current[idx] = el;
              }}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                'block border-b border-nm-border-subtle group focus-visible:outline-none focus-visible:bg-nm-bg-elevated transition-colors',
                compact ? 'py-3 px-0.5 active:bg-nm-bg-elevated' : 'py-4 hover:bg-nm-bg-elevated/40 px-1 -mx-1 rounded-xs'
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-nm-text-muted dark:text-slate-400">
                <span className="font-medium text-nm-blue">{item.category}</span>
                <span aria-hidden="true">·</span>
                <span>{item.source}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatRelativeTime(item.timestampMs, referenceNowMs)}
                </span>
                {cleanTags.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-nm-text-secondary dark:text-slate-300 truncate max-w-[140px]">
                      {cleanTags.join(' · ')}
                    </span>
                  </>
                )}
              </div>
              <h3
                className={cn(
                  'mt-1.5 font-medium leading-snug text-nm-text-primary group-hover:text-nm-green transition-colors line-clamp-2',
                  compact ? 'text-sm' : 'text-[13px]'
                )}
              >
                {item.title}
              </h3>
            </a>
          );
        })}
      </div>
    </div>
  );
}
