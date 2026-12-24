import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Layers,
  PlayCircle,
  Search,
  X,
} from 'lucide-react';
import type { DifficultyLevel, LearningCategoryId } from '../types/learning';
import {
  getAllLearningCategories,
  getAllLearningPaths,
  getCategoryMeta,
  getCompletedConceptBySlug,
  getCompletedConceptsCountByCategory,
  getLearningCoverageManifest,
  searchLearningConcepts,
} from '../utils/learningEngine';
import { readLearningProgress } from '../utils/learningProgress';
import { cn } from '../utils/cn';

const DIFFICULTIES: Array<DifficultyLevel | 'all'> = ['all', 'Beginner', 'Intermediate', 'Advanced'];
type ProgressFilter = 'all' | 'saved' | 'completed' | 'todo';

const QUICK_SEARCH_CHIPS = [
  'P/B Ratio',
  'ROCE',
  'Free Cash Flow',
  'YTM',
  'Modified Duration',
  'RiskRay',
  'RSI',
  '13F',
];

export const LearningHomePage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<LearningCategoryId | 'all'>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyLevel | 'all'>('all');
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('all');
  const [progress] = useState(() => readLearningProgress());

  const manifest = useMemo(() => getLearningCoverageManifest(), []);
  const categories = useMemo(() => getAllLearningCategories(), []);
  const learningPaths = useMemo(() => getAllLearningPaths(), []);
  const categoryCounts = useMemo(() => getCompletedConceptsCountByCategory(), []);

  // Show only categories that actually have published lessons (avoids empty dead-end tabs)
  const populatedCategories = useMemo(
    () => categories.filter((c) => (categoryCounts[c.id] ?? 0) > 0),
    [categories, categoryCounts]
  );

  const completedSet = useMemo(() => new Set(progress.completedSlugs), [progress.completedSlugs]);
  const bookmarkedSet = useMemo(() => new Set(progress.bookmarkedSlugs), [progress.bookmarkedSlugs]);

  const recentConcept = useMemo(() => {
    for (const r of progress.recentlyViewed) {
      const found = getCompletedConceptBySlug(r.slug);
      if (found) return found;
    }
    return undefined;
  }, [progress.recentlyViewed]);

  const filteredConcepts = useMemo(() => {
    const base = searchLearningConcepts(query, selectedCategory, selectedDifficulty);
    if (progressFilter === 'saved') return base.filter((c) => bookmarkedSet.has(c.slug));
    if (progressFilter === 'completed') return base.filter((c) => completedSet.has(c.slug));
    if (progressFilter === 'todo') return base.filter((c) => !completedSet.has(c.slug));
    return base;
  }, [query, selectedCategory, selectedDifficulty, progressFilter, bookmarkedSet, completedSet]);

  const hasActiveFilter =
    query.trim().length > 0 ||
    selectedCategory !== 'all' ||
    selectedDifficulty !== 'all' ||
    progressFilter !== 'all';

  const resetFilters = () => {
    setQuery('');
    setSelectedCategory('all');
    setSelectedDifficulty('all');
    setProgressFilter('all');
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Compact Institutional Header */}
      <section className="flex flex-col gap-3 border-b border-nm-border-subtle pb-3 sm:pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-nm-green">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Learning Academy</span>
          </div>
          <h1 className="sm:mt-1 text-lg md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            <span className="sm:hidden">Learning Academy</span>
            <span className="hidden sm:inline">Financial Concepts &amp; Glossary</span>
          </h1>
          <p className="mt-0.5 text-xs text-nm-text-secondary">
            <span className="sm:hidden">Guides &amp; glossary for ratios, valuation &amp; markets.</span>
            <span className="hidden sm:inline">Plain-English guides and short visual explainers for ratios, valuation, fixed income, and terminal tools.</span>
          </p>
        </div>

        {/* Local Progress + Coverage Summary */}
        <div
          data-testid="learning-coverage-manifest"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0"
        >
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 py-2">
            <div className="text-[10px] font-mono uppercase text-nm-text-muted">Lessons</div>
            <div className="text-sm font-mono font-semibold text-nm-text-primary tabular-nums mt-0.5">
              {manifest.completedLessonsCount}
            </div>
          </div>
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 py-2">
            <div className="text-[10px] font-mono uppercase text-nm-text-muted">Completed</div>
            <div className="text-sm font-mono font-semibold text-nm-green tabular-nums mt-0.5">
              {completedSet.size} / {manifest.completedLessonsCount}
            </div>
          </div>
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 py-2">
            <div className="text-[10px] font-mono uppercase text-nm-text-muted">Saved</div>
            <div className="text-sm font-mono font-semibold text-nm-blue tabular-nums mt-0.5">
              {bookmarkedSet.size}
            </div>
          </div>
          <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 py-2">
            <div className="text-[10px] font-mono uppercase text-nm-text-muted">Explainers</div>
            <div className="text-sm font-mono font-semibold text-nm-text-primary tabular-nums mt-0.5">
              {manifest.completedVideosCount}
            </div>
          </div>
        </div>
      </section>

      {/* Continue Learning Card (appears when user has recently viewed a lesson) */}
      {recentConcept && !hasActiveFilter && (
        <section className="rounded-md border border-nm-green/35 bg-nm-green/5 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-nm-green">
              <Clock className="h-3.5 w-3.5" />
              <span>Continue Learning</span>
            </div>
            <h2 className="text-sm sm:text-base font-semibold text-nm-text-primary truncate">
              {recentConcept.title}
            </h2>
            <p className="text-xs text-nm-text-secondary line-clamp-1">{recentConcept.shortMeaning}</p>
          </div>
          <Link
            to={`/learning/${recentConcept.slug}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-nm-green px-3.5 py-2 text-xs font-semibold text-white dark:text-nm-bg-primary hover:bg-nm-green/90 shrink-0 whitespace-nowrap"
          >
            <span>Resume Lesson</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      )}

      {/* Search & Filters */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 md:p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-nm-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search glossary, metrics, or ratios (P/B, ROCE, YTM, Duration, 13F, RSI)..."
              aria-label="Search financial concepts and metrics"
              data-testid="learning-search-input"
              className="h-10 md:h-9 w-full pl-9 pr-9 bg-nm-bg-secondary border border-nm-border rounded-md text-base md:text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:outline-none focus:border-nm-green"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter by difficulty"
            className="inline-flex border border-nm-border bg-nm-bg-secondary rounded-md overflow-x-auto no-scrollbar shrink-0"
          >
            {DIFFICULTIES.map((level) => {
              const active = selectedDifficulty === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSelectedDifficulty(level)}
                  data-testid={`difficulty-filter-${level.toLowerCase()}`}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                    active
                      ? 'bg-nm-green/15 text-nm-green font-semibold'
                      : 'text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  {level === 'all' ? 'All Levels' : level}
                </button>
              );
            })}
          </div>
        </div>

        {/* Personal Progress Filter + Quick Glossary Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
            {(
              [
                ['all', 'All'],
                ['saved', `Saved (${bookmarkedSet.size})`],
                ['completed', `Completed (${completedSet.size})`],
                ['todo', 'Not Started'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setProgressFilter(id)}
                className={cn(
                  'shrink-0 rounded border px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors',
                  progressFilter === id
                    ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue'
                    : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px]">
            <span className="text-nm-text-muted font-mono uppercase shrink-0">Quick:</span>
            {QUICK_SEARCH_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setQuery(chip)}
                className="px-2 py-0.5 border border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:border-nm-green/50 hover:text-nm-green font-mono cursor-pointer transition-colors rounded shrink-0 whitespace-nowrap"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        {/* Populated Categories Only */}
        <div className="space-y-2 border-t border-nm-border-subtle pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-nm-text-secondary flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-nm-blue" />
              Categories ({populatedCategories.length} active)
            </span>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                data-testid="learning-reset-filters"
                className="text-[11px] font-mono text-nm-green hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 md:flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              data-testid="category-filter-all"
              className={cn(
                'px-2.5 py-1.5 border text-xs cursor-pointer transition-colors rounded shrink-0 whitespace-nowrap',
                selectedCategory === 'all'
                  ? 'border-nm-green bg-nm-green/15 text-nm-green font-semibold'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              All ({manifest.completedLessonsCount})
            </button>
            {populatedCategories.map((cat) => {
              const count = categoryCounts[cat.id] ?? 0;
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  data-testid={`category-filter-${cat.id}`}
                  className={cn(
                    'px-2.5 py-1.5 border text-xs cursor-pointer transition-colors rounded shrink-0 whitespace-nowrap',
                    active
                      ? 'border-nm-green bg-nm-green/15 text-nm-green font-semibold'
                      : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                  )}
                >
                  <span>{cat.title}</span>{' '}
                  <span className="text-[10px] font-mono text-nm-text-muted">({count})</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Structured Learning Paths */}
      {!hasActiveFilter && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5 text-nm-green" />
              Guided Learning Paths
            </h2>
            <span className="text-[11px] font-mono text-nm-text-muted">
              {learningPaths.length} Curated Tracks
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {learningPaths.map((path) => {
              const pathDone = path.conceptSlugs.filter((s) => completedSet.has(s)).length;
              return (
                <div
                  key={path.id}
                  data-testid={`learning-path-${path.id}`}
                  className="border border-nm-border-subtle bg-nm-bg-card p-4 flex flex-col justify-between gap-3 rounded-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase">
                      <span className="text-nm-blue">{path.difficulty}</span>
                      <span className="text-nm-text-muted tabular-nums">
                        {pathDone}/{path.conceptSlugs.length} Done
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-nm-text-primary mt-1">{path.title}</h3>
                    <p className="text-xs text-nm-text-secondary mt-1 leading-relaxed">{path.description}</p>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-nm-border-subtle">
                    {path.conceptSlugs.map((slug, idx) => {
                      const concept = getCompletedConceptBySlug(slug);
                      if (!concept) return null;
                      const done = completedSet.has(slug);
                      return (
                        <Link
                          key={slug}
                          to={`/learning/${concept.slug}`}
                          className="flex items-center justify-between gap-2 text-xs text-nm-text-secondary hover:text-nm-green py-0.5 transition-colors"
                        >
                          <span className="truncate flex items-center gap-1.5">
                            {done ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-nm-green shrink-0" />
                            ) : (
                              <span className="font-mono text-nm-text-muted text-[11px] w-4 shrink-0">
                                0{idx + 1}
                              </span>
                            )}
                            <span className={cn('truncate', done && 'text-nm-text-primary')}>{concept.title}</span>
                          </span>
                          <span className="text-[10px] font-mono text-nm-text-muted shrink-0 tabular-nums">
                            {concept.videoDurationSeconds}s
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Published Lessons Directory */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-text-secondary flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-nm-green" />
            <span>{hasActiveFilter ? 'Matching Lessons' : 'Published Lessons'}</span>
          </h2>
          <span
            data-testid="learning-results-count"
            className="text-xs font-mono text-nm-text-muted tabular-nums"
          >
            {filteredConcepts.length} of {manifest.completedLessonsCount} lessons
          </span>
        </div>

        {filteredConcepts.length === 0 ? (
          <div
            data-testid="learning-empty-state"
            className="border border-nm-border-subtle bg-nm-bg-card p-8 text-center space-y-3 rounded-md"
          >
            <p className="text-sm text-nm-text-secondary">
              {progressFilter === 'saved'
                ? 'No saved lessons yet. Open any lesson and tap Bookmark to save it here.'
                : progressFilter === 'completed'
                  ? 'No lessons marked complete yet.'
                  : `No published lesson matched "${query}" with the active filters.`}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-3.5 py-1.5 bg-nm-green text-white dark:text-nm-bg-primary text-xs font-semibold cursor-pointer rounded"
            >
              Show All {manifest.completedLessonsCount} Lessons
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredConcepts.map((concept) => {
              const cat = getCategoryMeta(concept.categoryId);
              const done = completedSet.has(concept.slug);
              const saved = bookmarkedSet.has(concept.slug);
              return (
                <Link
                  key={concept.slug}
                  to={`/learning/${concept.slug}`}
                  data-testid={`learning-card-${concept.slug}`}
                  className="group border border-nm-border-subtle bg-nm-bg-card hover:border-nm-green/55 p-4 flex flex-col justify-between gap-3 transition-colors rounded-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase">
                      <span className="truncate text-nm-green">{cat?.title ?? concept.categoryId}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {saved && <Bookmark className="h-3 w-3 text-nm-blue fill-nm-blue" aria-label="Saved" />}
                        {done && <CheckCircle2 className="h-3 w-3 text-nm-green" aria-label="Completed" />}
                        <span className="text-nm-text-muted">{concept.difficulty}</span>
                      </div>
                    </div>

                    <h3 className="text-sm font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors mt-1.5">
                      {concept.title}
                    </h3>

                    <p className="text-xs text-nm-text-secondary mt-1 leading-relaxed line-clamp-2">
                      {concept.shortMeaning}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-nm-border-subtle text-[11px] font-mono">
                    <span className="inline-flex items-center gap-1.5 text-nm-blue tabular-nums">
                      <PlayCircle className="h-3.5 w-3.5" />
                      {concept.videoDurationSeconds}s Explainer
                    </span>
                    <span className="inline-flex items-center gap-1 text-nm-text-secondary group-hover:text-nm-text-primary">
                      {done ? 'Review' : 'Open'}
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <p className="text-[11px] text-nm-text-muted">
        Progress and bookmarks are saved locally in your browser (no sign-in required).{' '}
        <span className="font-mono tabular-nums">
          {manifest.remainingReviewCount.toLocaleString('en-IN')}
        </span>{' '}
        additional audited concepts remain in editorial review and are excluded until verified.
      </p>
    </div>
  );
};
