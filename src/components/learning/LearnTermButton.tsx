import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ArrowUpRight, X, HelpCircle } from 'lucide-react';
import {
  getCategoryMeta,
  getCompletedConceptBySlug,
  resolveLearningConceptId,
} from '../../utils/learningEngine';
import { ExplainerVideoPlayer } from './ExplainerVideoPlayer';

interface LearnTermButtonProps {
  term: string;
  label?: string;
  compact?: boolean;
  className?: string;
}

export const LearnTermButton: React.FC<LearnTermButtonProps> = ({
  term,
  label,
  compact = true,
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  const concept = useMemo(() => {
    const slug = resolveLearningConceptId(term);
    if (!slug) return undefined;
    return getCompletedConceptBySlug(slug);
  }, [term]);

  if (!concept) return null;

  const category = getCategoryMeta(concept.categoryId);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        title={`Learn about ${concept.title}`}
        aria-label={`Learn ${label ?? concept.title}`}
        data-testid={`learn-term-${concept.slug}`}
        className={`inline-flex items-center justify-center gap-1 text-nm-text-muted hover:text-nm-green transition-colors cursor-pointer shrink-0 ${
          compact ? 'p-0.5' : 'px-2 py-1 border border-nm-border bg-nm-bg-elevated text-[11px]'
        } ${className}`}
      >
        {compact ? (
          <HelpCircle className="w-3.5 h-3.5" />
        ) : (
          <>
            <BookOpen className="w-3 h-3 text-nm-green" />
            <span>{label ?? 'Explain'}</span>
          </>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Quick financial explainer: ${concept.title}`}
          data-testid="learn-term-modal"
          className="fixed inset-0 z-[100] bg-black/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto bg-nm-bg-card border border-nm-border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="sticky top-0 z-20 flex items-start justify-between gap-3 px-4 py-3.5 border-b border-nm-border-subtle bg-nm-bg-secondary">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono uppercase tracking-wider">
                  <span className="text-nm-green">{category?.title ?? 'Finance Concept'}</span>
                  <span className="text-nm-text-muted">/</span>
                  <span className="text-nm-text-secondary">{concept.difficulty}</span>
                  <span className="text-nm-text-muted">/</span>
                  <span className="text-nm-text-secondary tabular-nums">{concept.videoDurationSeconds}s Explainer</span>
                </div>
                <h3 className="text-base sm:text-lg font-semibold text-nm-text-primary mt-1">
                  {concept.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close explainer modal"
                data-testid="learn-modal-close"
                className="p-1.5 border border-nm-border text-nm-text-secondary hover:text-nm-text-primary cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-5">
              {/* Plain-English Meaning */}
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-nm-text-muted mb-1">
                  Plain-English Meaning
                </div>
                <p className="text-sm text-nm-text-primary leading-relaxed">{concept.shortMeaning}</p>
              </div>

              {/* Embedded Video Explainer */}
              <ExplainerVideoPlayer
                title={concept.videoTitle}
                totalDurationSeconds={concept.videoDurationSeconds}
                scenes={concept.videoScenes}
                compact
              />

              {/* Formula & Quick Example Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="border border-nm-border-subtle bg-nm-bg-elevated p-3">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-nm-blue mb-1">
                    Formula
                  </div>
                  <div className="text-xs sm:text-[13px] font-mono text-nm-text-primary">
                    {concept.formula.expression}
                  </div>
                </div>
                <div className="border border-nm-border-subtle bg-nm-bg-elevated p-3">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-nm-amber mb-1">
                    Illustrative Example Takeaway
                  </div>
                  <div className="text-xs text-nm-text-secondary leading-relaxed">
                    {concept.example.takeaway}
                  </div>
                </div>
              </div>

              {/* Deep Link to Full 9-Part Lesson */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-nm-border-subtle">
                <span className="text-[11px] text-nm-text-secondary">
                  Read the full analogy, worked example, interpretation guide, and common mistakes.
                </span>
                <Link
                  to={`/learning/${concept.slug}`}
                  onClick={() => setOpen(false)}
                  data-testid="learn-modal-full-lesson-link"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-nm-green text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  <span>Open Full 9-Part Lesson</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
