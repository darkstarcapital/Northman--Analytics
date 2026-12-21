import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Calculator,
  AlertTriangle,
  Compass,
  Lightbulb,
  PlayCircle,
  CheckCircle2,
  Sigma,
  Layers,
} from 'lucide-react';
import {
  getCategoryMeta,
  getCompletedConceptBySlug,
  getRelatedConcepts,
  resolveLearningConceptId,
} from '../utils/learningEngine';
import {
  readLearningProgress,
  recordLessonViewed,
  toggleLessonBookmarked,
  toggleLessonCompleted,
} from '../utils/learningProgress';
import { ExplainerVideoPlayer } from '../components/learning/ExplainerVideoPlayer';
import { cn } from '../utils/cn';

const TONE_CLASSES = {
  positive: 'border-nm-green/40 bg-nm-green/10 text-nm-green',
  neutral: 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue',
  caution: 'border-nm-red/40 bg-nm-red/10 text-nm-red',
} as const;

export const LearningConceptPage: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();

  const concept = useMemo(() => {
    const direct = getCompletedConceptBySlug(slug);
    if (direct) return direct;
    const resolved = resolveLearningConceptId(decodeURIComponent(slug));
    if (resolved) return getCompletedConceptBySlug(resolved);
    return undefined;
  }, [slug]);

  const category = useMemo(
    () => (concept ? getCategoryMeta(concept.categoryId) : undefined),
    [concept]
  );

  const relatedConcepts = useMemo(
    () => (concept ? getRelatedConcepts(concept) : []),
    [concept]
  );

  const [progress, setProgress] = useState(() => readLearningProgress());

  useEffect(() => {
    if (!concept) return;
    setProgress(recordLessonViewed(concept.slug));
  }, [concept]);

  const isCompleted = concept ? progress.completedSlugs.includes(concept.slug) : false;
  const isBookmarked = concept ? progress.bookmarkedSlugs.includes(concept.slug) : false;

  if (!concept) {
    return (
      <div className="border border-nm-border-subtle bg-nm-bg-card p-6 sm:p-8 text-center space-y-4 rounded-md">
        <BookOpen className="w-8 h-8 text-nm-text-muted mx-auto" />
        <h1 className="text-lg font-semibold text-nm-text-primary">Concept Lesson Not Found</h1>
        <p className="text-xs sm:text-sm text-nm-text-secondary max-w-md mx-auto">
          We only publish complete, verified financial lessons with animated explainers. Browse the Learning library to explore completed topics.
        </p>
        <Link
          to="/learning"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-nm-green text-white dark:text-nm-bg-primary text-xs font-semibold rounded"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Learning
        </Link>
      </div>
    );
  }

  return (
    <article
      data-testid={`learning-lesson-${concept.slug}`}
      className="max-w-5xl mx-auto space-y-6 pb-10"
    >
      {/* Breadcrumb & Header */}
      <div className="space-y-3">
        <Link
          to="/learning"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-nm-text-secondary hover:text-nm-green transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Learning Hub</span>
        </Link>

        <header className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-3 rounded-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider">
              <span className="text-nm-green">
                {category?.title ?? concept.categoryId}
              </span>
              <span className="text-nm-text-muted">/</span>
              <span className="text-nm-text-secondary">{concept.difficulty}</span>
              <span className="text-nm-text-muted">/</span>
              <span className="text-nm-blue tabular-nums">{concept.videoDurationSeconds}s Explainer</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setProgress(toggleLessonBookmarked(concept.slug))}
                aria-pressed={isBookmarked}
                data-testid="lesson-bookmark-btn"
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors',
                  isBookmarked
                    ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                <Bookmark className={cn('h-3.5 w-3.5', isBookmarked && 'fill-nm-blue')} />
                <span>{isBookmarked ? 'Saved' : 'Save'}</span>
              </button>
              <button
                type="button"
                onClick={() => setProgress(toggleLessonCompleted(concept.slug))}
                aria-pressed={isCompleted}
                data-testid="lesson-complete-btn"
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors',
                  isCompleted
                    ? 'border-nm-green/50 bg-nm-green/15 text-nm-green'
                    : 'border-nm-border bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
                )}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isCompleted ? 'Completed' : 'Mark Complete'}</span>
              </button>
            </div>
          </div>

          <h1 className="text-xl sm:text-2xl md:text-3xl font-semibold tracking-tight text-nm-text-primary">
            {concept.title}
          </h1>

          {concept.aliases.length > 0 && (
            <div className="text-[11px] font-mono text-nm-text-secondary">
              Also known as:{' '}
              <span className="text-nm-text-primary">{concept.aliases.join(' · ')}</span>
            </div>
          )}
        </header>
      </div>

      {/* SECTION 1 — What does it mean? */}
      <section
        data-testid="lesson-section-meaning"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-2 rounded-md"
      >
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-green">
          <BookOpen className="w-4 h-4" />
          <h2>1. What does it mean?</h2>
        </div>
        <p className="text-sm sm:text-base text-nm-text-primary leading-relaxed">
          {concept.shortMeaning}
        </p>
      </section>

      {/* SECTION 2 — Watch and understand (30-60s Animated Video near top) */}
      <section
        data-testid="lesson-section-video"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-3 rounded-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-blue">
            <PlayCircle className="w-4 h-4" />
            <h2>2. Watch and understand</h2>
          </div>
          <span className="text-[11px] font-mono text-nm-text-muted tabular-nums">
            {concept.videoScenes.length} Animated Scenes · {concept.videoDurationSeconds} Seconds
          </span>
        </div>

        <ExplainerVideoPlayer
          title={concept.videoTitle}
          totalDurationSeconds={concept.videoDurationSeconds}
          scenes={concept.videoScenes}
        />
      </section>

      {/* SECTION 3 — Understand it through an analogy */}
      <section
        data-testid="lesson-section-analogy"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-2.5 rounded-md"
      >
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-amber">
          <Lightbulb className="w-4 h-4" />
          <h2>3. Understand it through an analogy</h2>
        </div>
        <h3 className="text-sm sm:text-base font-semibold text-nm-text-primary">{concept.analogy.title}</h3>
        <p className="text-xs sm:text-sm text-nm-text-secondary leading-relaxed">{concept.analogy.story}</p>
      </section>

      {/* SECTION 4 — Practical example (explicitly marked illustrative) */}
      <section
        data-testid="lesson-section-example"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-4 rounded-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-green">
            <Calculator className="w-4 h-4" />
            <h2>4. Practical example</h2>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-nm-text-muted border border-nm-border px-2 py-0.5 bg-nm-bg-secondary rounded">
            {concept.example.illustrativeNote}
          </span>
        </div>

        <div>
          <h3 className="text-sm sm:text-base font-semibold text-nm-text-primary">{concept.example.title}</h3>
          <p className="text-xs sm:text-sm text-nm-text-secondary mt-1 leading-relaxed">
            {concept.example.scenario}
          </p>
        </div>

        <div className="space-y-2">
          {concept.example.steps.map((step, idx) => (
            <div
              key={`${step.label}-${idx}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-nm-border-subtle bg-nm-bg-secondary px-3.5 py-2.5 rounded"
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-nm-text-primary">
                  <span className="font-mono text-nm-green mr-1.5">Step {idx + 1}:</span>
                  {step.label}
                </div>
                <div className="text-xs text-nm-text-secondary">{step.detail}</div>
              </div>
              {step.value && (
                <div className="text-xs sm:text-sm font-mono font-bold text-nm-green shrink-0 tabular-nums">
                  {step.value}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="border-l-2 border-nm-green bg-nm-green/5 px-3.5 py-2.5 text-xs sm:text-sm text-nm-text-primary">
          <strong className="text-nm-green">Key Takeaway:</strong> {concept.example.takeaway}
        </div>
      </section>

      {/* SECTION 5 — Formula and calculation */}
      <section
        data-testid="lesson-section-formula"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-3 rounded-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-blue">
            <Sigma className="w-4 h-4" />
            <h2>5. Formula and calculation</h2>
          </div>
          <span className="text-[11px] font-mono text-nm-text-muted">Unit: {concept.formula.unit}</span>
        </div>

        <div className="border border-nm-border bg-nm-bg-secondary p-3.5 sm:p-4 font-mono text-sm sm:text-base font-semibold text-nm-text-primary rounded">
          {concept.formula.expression}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {concept.formula.variables.map((variable) => (
            <div
              key={variable.symbol}
              className="border border-nm-border-subtle bg-nm-bg-secondary px-3 py-2 space-y-0.5 rounded"
            >
              <div className="text-xs font-mono font-semibold text-nm-blue">{variable.symbol}</div>
              <div className="text-xs text-nm-text-secondary">{variable.meaning}</div>
            </div>
          ))}
        </div>

        {concept.formula.note && (
          <p className="text-xs text-nm-text-secondary leading-relaxed">{concept.formula.note}</p>
        )}
      </section>

      {/* SECTION 6 — How should we interpret it? */}
      <section
        data-testid="lesson-section-interpretation"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-4 rounded-md"
      >
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-green">
          <CheckCircle2 className="w-4 h-4" />
          <h2>6. How should we interpret it?</h2>
        </div>

        <p className="text-xs sm:text-sm text-nm-text-secondary leading-relaxed">
          {concept.interpretation.summary}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {concept.interpretation.ranges.map((range) => (
            <div
              key={range.label}
              className="border border-nm-border bg-nm-bg-secondary p-3.5 space-y-2 rounded"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-nm-text-primary">{range.label}</span>
                <span
                  className={`px-2 py-0.5 border text-[10px] font-mono rounded ${TONE_CLASSES[range.tone]}`}
                >
                  {range.condition}
                </span>
              </div>
              <p className="text-xs text-nm-text-secondary leading-relaxed">{range.meaning}</p>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 7 — Common mistakes */}
      <section
        data-testid="lesson-section-mistakes"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-3 rounded-md"
      >
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-red">
          <AlertTriangle className="w-4 h-4" />
          <h2>7. Common mistakes</h2>
        </div>
        <ul className="space-y-2">
          {concept.mistakes.map((mistake, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 border border-nm-red/30 bg-nm-red/5 px-3.5 py-2.5 text-xs sm:text-sm text-nm-text-primary leading-relaxed rounded"
            >
              <span className="text-nm-red font-mono font-bold shrink-0">0{idx + 1}.</span>
              <span>{mistake}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* SECTION 8 — Where is it used on NorthMan? */}
      <section
        data-testid="lesson-section-northman"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-3 rounded-md"
      >
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-blue">
          <Compass className="w-4 h-4" />
          <h2>8. Where is it used on NorthMan?</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {concept.usedOnNorthMan.map((loc) => (
            <Link
              key={`${loc.module}-${loc.route}`}
              to={loc.route}
              className="group border border-nm-border bg-nm-bg-secondary hover:border-nm-blue/60 p-3.5 flex items-start justify-between gap-3 transition-colors rounded"
            >
              <div className="space-y-1">
                <div className="text-xs sm:text-sm font-semibold text-nm-text-primary group-hover:text-nm-blue transition-colors">
                  {loc.module}
                </div>
                <p className="text-xs text-nm-text-secondary leading-relaxed">{loc.note}</p>
              </div>
              <ArrowUpRight className="w-4 h-4 text-nm-text-muted group-hover:text-nm-blue shrink-0 mt-0.5" />
            </Link>
          ))}
        </div>
      </section>

      {/* SECTION 9 — Related concepts */}
      <section
        data-testid="lesson-section-related"
        className="border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-6 space-y-3 rounded-md"
      >
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-green">
          <Layers className="w-4 h-4" />
          <h2>9. Related concepts</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {relatedConcepts.map((rel) => {
            const relCat = getCategoryMeta(rel.categoryId);
            return (
              <Link
                key={rel.slug}
                to={`/learning/${rel.slug}`}
                className="group border border-nm-border bg-nm-bg-secondary hover:border-nm-green/55 p-3.5 space-y-1.5 transition-colors rounded"
              >
                <div className="flex items-center justify-between text-[10px] font-mono uppercase">
                  <span className="text-nm-green">
                    {relCat?.title ?? rel.categoryId}
                  </span>
                  <span className="text-nm-text-muted tabular-nums">{rel.videoDurationSeconds}s</span>
                </div>
                <div className="text-sm font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors">
                  {rel.title}
                </div>
                <p className="text-xs text-nm-text-secondary line-clamp-2">{rel.shortMeaning}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Completion Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-nm-border-subtle bg-nm-bg-card px-4 py-3.5 text-xs">
        <span className="text-nm-text-secondary">
          {isCompleted
            ? 'Lesson completed and saved locally in your browser.'
            : 'Finished reading? Mark this concept complete to track your progress.'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setProgress(toggleLessonCompleted(concept.slug))}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors',
              isCompleted
                ? 'border-nm-green/50 bg-nm-green/15 text-nm-green'
                : 'border-nm-green bg-nm-green text-white dark:text-nm-bg-primary'
            )}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{isCompleted ? 'Completed' : 'Mark Lesson Complete'}</span>
          </button>
          <Link
            to="/learning"
            className="rounded-md border border-nm-border bg-nm-bg-secondary px-3 py-1.5 text-nm-text-secondary hover:text-nm-text-primary"
          >
            All Lessons
          </Link>
        </div>
      </div>
    </article>
  );
};
