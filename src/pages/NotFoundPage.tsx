import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, FileQuestion } from 'lucide-react';

export function NotFoundPage() {
  return (
    <section
      data-testid="not-found-page"
      className="mx-auto max-w-2xl rounded-xl border border-nm-border bg-nm-bg-card p-6 sm:p-8 text-center space-y-5 my-6"
    >
      <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-nm-border bg-nm-bg-elevated text-nm-amber">
        <FileQuestion className="h-5 w-5" aria-hidden="true" />
      </div>

      <div className="space-y-2">
        <div className="font-mono text-xs uppercase tracking-widest text-nm-amber">
          HTTP 404 · Resource Not Found
        </div>
        <h1 className="text-xl sm:text-2xl font-semibold text-nm-text-primary">
          Page Not Found
        </h1>
        <p className="text-xs sm:text-sm text-nm-text-secondary leading-relaxed">
          The requested NorthMan Analytics route or financial security identifier does not exist or has moved.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-md bg-nm-green px-4 py-2 text-xs font-semibold text-white dark:text-nm-bg-primary hover:opacity-90 transition-opacity"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Terminal Overview</span>
        </Link>
        <Link
          to="/markets"
          className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-elevated px-3.5 py-2 text-xs font-medium text-nm-text-primary hover:border-nm-green transition-colors"
        >
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Markets</span>
        </Link>
        <Link
          to="/learning"
          className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-elevated px-3.5 py-2 text-xs font-medium text-nm-text-primary hover:border-nm-green transition-colors"
        >
          <span>Learning Academy</span>
        </Link>
        <Link
          to="/asset-intelligence"
          className="inline-flex items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-elevated px-3.5 py-2 text-xs font-medium text-nm-text-primary hover:border-nm-green transition-colors"
        >
          <span>Asset Intelligence</span>
        </Link>
      </div>
    </section>
  );
}
