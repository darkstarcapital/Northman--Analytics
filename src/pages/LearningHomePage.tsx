import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Search,
  PlayCircle,
  Compass,
  CheckCircle2,
  Layers,
  X,
  ArrowRight,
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

const DIFFICULTIES: Array<DifficultyLevel | 'all'> = ['all', 'Beginner', 'Intermediate', 'Advanced'];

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

  const manifest = useMemo(() => getLearningCoverageManifest(), []);
  const categories = useMemo(() => getAllLearningCategories(), []);
  const learningPaths = useMemo(() => getAllLearningPaths(), []);
  const categoryCounts = useMemo(() => getCompletedConceptsCountByCategory(), []);

  const filteredConcepts = useMemo(
    () => searchLearningConcepts(query, selectedCategory, selectedDifficulty),
    [query, selectedCategory, selectedDifficulty]
  );

  const hasActiveFilter =
    query.trim().length > 0 || selectedCategory !== 'all' || selectedDifficulty !== 'all';

  const resetFilters = () => {
    setQuery('');
    setSelectedCategory('all');
    setSelectedDifficulty('all');
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header Banner */}
      <section className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 rounded-md">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-nm-green">
              <BookOpen className="w-3.5 h-3.5" />
              <span>LEARNING</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
              Understand the language of finance.
            </h1>
            <p className="text-xs sm:text-sm text-nm-text-secondary max-w-2xl leading-relaxed">
              Video-first, plain-English explanations of every financial metric, ratio, valuation framework,
              fixed-income analytic, and NorthMan tool—built so you understand the numbers before making decisions.
            </p>
          </div>

          {/* Audit Coverage Stats */}
          <div
            data-testid="learning-coverage-manifest"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 shrink-0"
          >
            <div className="border border-nm-border bg-nm-bg-secondary px-3 py-2 rounded">
              <div className="text-[10px] font-mono uppercase text-nm-text-muted">Audited Terms</div>
              <div className="text-base sm:text-lg font-mono font-bold text-nm-text-primary tabular-nums mt-0.5">
                {manifest.discoveredConceptsCount.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="border border-nm-border bg-nm-bg-secondary px-3 py-2 rounded">
              <div className="text-[10px] font-mono uppercase text-nm-text-muted">Complete Lessons</div>
              <div className="text-base sm:text-lg font-mono font-bold text-nm-green tabular-nums mt-0.5">
                {manifest.completedLessonsCount}
              </div>
            </div>
            <div className="border border-nm-border bg-nm-bg-secondary px-3 py-2 rounded">
              <div className="text-[10px] font-mono uppercase text-nm-text-muted">Explainer Videos</div>
              <div className="text-base sm:text-lg font-mono font-bold text-nm-blue tabular-nums mt-0.5">
                {manifest.completedVideosCount}
              </div>
            </div>
            <div className="border border-nm-border bg-nm-bg-secondary px-3 py-2 rounded">
              <div className="text-[10px] font-mono uppercase text-nm-text-muted">Categories</div>
              <div className="text-base sm:text-lg font-mono font-bold text-nm-text-primary tabular-nums mt-0.5">
                {manifest.categoryCount}
              </div>
            </div>
          </div>
        </div>

        <p className="mt-3 pt-3 border-t border-nm-border-subtle text-[11px] text-nm-text-secondary">
          Every published lesson includes a full 9-part editorial guide and a 30–60s animated visual explainer.{' '}
          <span className="text-nm-text-primary font-mono tabular-nums">
            {manifest.remainingReviewCount.toLocaleString('en-IN')}
          </span>{' '}
          additional audited terminal concepts remain in our editorial queue and are never shown as unfinished placeholders.
        </p>
      </section>

      {/* Search & Filters */}
      <section className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-5 space-y-4 rounded-md">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-nm-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any metric, ratio, or abbreviation (e.g., P/B, ROCE, YTM, Duration, 13F, RSI)..."
              aria-label="Search financial concepts and metrics"
              data-testid="learning-search-input"
              className="w-full pl-9 pr-9 py-2.5 bg-nm-bg-secondary border border-nm-border rounded text-base md:text-sm text-nm-text-primary placeholder:text-nm-text-muted focus:outline-none focus:border-nm-green"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-nm-text-muted hover:text-nm-text-primary cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Difficulty Selector */}
          <div
            role="group"
            aria-label="Filter by difficulty"
            className="inline-flex border border-nm-border bg-nm-bg-secondary rounded overflow-x-auto shrink-0"
          >
            {DIFFICULTIES.map((level) => {
              const active = selectedDifficulty === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setSelectedDifficulty(level)}
                  data-testid={`difficulty-filter-${level.toLowerCase()}`}
                  className={`px-3 py-2 text-xs font-mono cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-nm-green/15 text-nm-green font-semibold'
                      : 'text-nm-text-secondary hover:text-nm-text-primary'
                  }`}
                >
                  {level === 'all' ? 'All Levels' : level}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Search Shortcuts */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar md:flex-wrap md:overflow-visible text-[11px]">
          <span className="text-nm-text-muted font-mono uppercase mr-1 shrink-0 whitespace-nowrap">Popular lookups:</span>
          {QUICK_SEARCH_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setQuery(chip)}
              className="px-2.5 md:px-2 min-h-[34px] md:min-h-0 md:py-0.5 border border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:border-nm-green/50 hover:text-nm-green font-mono cursor-pointer transition-colors rounded shrink-0 whitespace-nowrap"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* 20 Categories Strip */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-nm-text-secondary flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-nm-blue" />
              Browse 20 Financial Categories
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

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 md:flex-wrap md:overflow-visible md:pb-0">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              data-testid="category-filter-all"
              className={`px-2.5 min-h-[40px] md:min-h-0 md:py-1.5 border text-xs cursor-pointer transition-colors rounded shrink-0 whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'border-nm-green bg-nm-green/15 text-nm-green font-semibold'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              }`}
            >
              All ({manifest.completedLessonsCount})
            </button>
            {categories.map((cat) => {
              const count = categoryCounts[cat.id] ?? 0;
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  data-testid={`category-filter-${cat.id}`}
                  className={`px-2.5 min-h-[40px] md:min-h-0 md:py-1.5 border text-xs cursor-pointer transition-colors rounded shrink-0 whitespace-nowrap ${
                    active
                      ? 'border-nm-green bg-nm-green/15 text-nm-green font-semibold'
                      : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                  }`}
                >
                  <span>{cat.title}</span>{' '}
                  <span className="text-[10px] font-mono text-nm-text-muted">({count})</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Structured Learning Paths (visible when not narrowed to a tight search) */}
      {!hasActiveFilter && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-nm-text-primary flex items-center gap-2">
              <Compass className="w-4 h-4 text-nm-green" />
              Guided Learning Paths
            </h2>
            <span className="text-[11px] font-mono text-nm-text-muted">5 Curated Tracks</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {learningPaths.map((path) => (
              <div
                key={path.id}
                data-testid={`learning-path-${path.id}`}
                className="border border-nm-border-subtle bg-nm-bg-card p-4 flex flex-col justify-between gap-3 rounded-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase">
                    <span className="text-nm-blue">{path.difficulty}</span>
                    <span className="text-nm-text-muted">{path.conceptSlugs.length} Lessons</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-semibold text-nm-text-primary mt-1">
                    {path.title}
                  </h3>
                  <p className="text-xs text-nm-text-secondary mt-1 leading-relaxed">{path.description}</p>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-nm-border-subtle">
                  {path.conceptSlugs.map((slug, idx) => {
                    const concept = getCompletedConceptBySlug(slug);
                    if (!concept) return null;
                    return (
                      <Link
                        key={slug}
                        to={`/learning/${concept.slug}`}
                        className="flex items-center justify-between gap-2 text-xs text-nm-text-secondary hover:text-nm-green py-0.5 transition-colors"
                      >
                        <span className="truncate">
                          <span className="font-mono text-nm-text-muted mr-1.5">0{idx + 1}.</span>
                          {concept.title}
                        </span>
                        <span className="text-[10px] font-mono text-nm-text-muted shrink-0 tabular-nums">
                          {concept.videoDurationSeconds}s
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Completed Lessons Directory */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-nm-text-primary flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-nm-green" />
            <span>
              {hasActiveFilter ? 'Matching Lessons' : 'All Published Video Lessons'}
            </span>
          </h2>
          <span
            data-testid="learning-results-count"
            className="text-xs font-mono text-nm-text-secondary tabular-nums"
          >
            Showing {filteredConcepts.length} of {manifest.completedLessonsCount} completed lessons
          </span>
        </div>

        {filteredConcepts.length === 0 ? (
          <div
            data-testid="learning-empty-state"
            className="border border-nm-border-subtle bg-nm-bg-card p-8 text-center space-y-3 rounded-md"
          >
            <p className="text-sm text-nm-text-secondary">
              No completed lesson matched &ldquo;{query}&rdquo; with the active filters.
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
              return (
                <Link
                  key={concept.slug}
                  to={`/learning/${concept.slug}`}
                  data-testid={`learning-card-${concept.slug}`}
                  className="group border border-nm-border-subtle bg-nm-bg-card hover:border-nm-green/55 p-4 flex flex-col justify-between gap-3 transition-colors rounded-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase">
                      <span className="truncate text-nm-green">
                        {cat?.title ?? concept.categoryId}
                      </span>
                      <span className="text-nm-text-muted shrink-0">{concept.difficulty}</span>
                    </div>

                    <h3 className="text-sm sm:text-base font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors mt-1.5">
                      {concept.title}
                    </h3>

                    <p className="text-xs text-nm-text-secondary mt-1.5 leading-relaxed line-clamp-3">
                      {concept.shortMeaning}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-nm-border-subtle text-[11px] font-mono">
                    <span className="inline-flex items-center gap-1.5 text-nm-blue tabular-nums">
                      <PlayCircle className="w-3.5 h-3.5" />
                      {concept.videoDurationSeconds}s Visual Explainer
                    </span>
                    <span className="inline-flex items-center gap-1 text-nm-text-secondary group-hover:text-nm-text-primary">
                      Open Lesson
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
