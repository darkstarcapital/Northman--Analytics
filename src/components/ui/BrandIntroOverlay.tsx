import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

const INTRO_SESSION_KEY = 'nm_intro_seen_v1';

const SKIP_INTRO_PREFIXES = [
  '/legal',
  '/privacy',
  '/terms',
  '/risk-disclosure',
  '/methodology',
  '/editorial-standards',
  '/contact',
];

function isLegalDocumentPath(pathname: string): boolean {
  return SKIP_INTRO_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Refined ~800ms brand opening animation using the real NorthMan SVG trend-arrow
 * geometry. Runs once per browser tab session, skips legal document pages and
 * reduced-motion preferences, and never blocks application mounting or data loads.
 */
export function BrandIntroOverlay() {
  const location = useLocation();
  const [phase, setPhase] = useState<'active' | 'exiting' | 'done'>(() => {
    if (typeof window === 'undefined') return 'done';
    if (isLegalDocumentPath(window.location.pathname)) return 'done';
    try {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return 'done';
      }
      if (window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1') {
        return 'done';
      }
    } catch {
      return 'done';
    }
    return 'active';
  });

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
    setPhase('done');
  };

  useEffect(() => {
    if (phase === 'done') return;
    if (isLegalDocumentPath(location.pathname)) {
      dismiss();
      return;
    }

    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, 620);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, 840);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase, location.pathname]);

  if (phase === 'done') return null;

  return (
    <div
      className={`nm-intro-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#06090A] text-[#F2F4F5] ${
        phase === 'exiting' ? 'nm-intro-exit pointer-events-none' : ''
      }`}
      role="presentation"
      aria-hidden={phase === 'exiting'}
      data-testid="brand-intro-overlay"
    >
      <div className="flex flex-col items-center gap-4 px-6 text-center select-none">
        <div className="nm-intro-mark-box flex h-14 w-14 items-center justify-center rounded-xl border border-[#1E293B] bg-[#0B1115]">
          <svg
            viewBox="0 0 24 24"
            className="h-8 w-8"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 17L9.5 11.5L13.5 15L20 7.5"
              stroke="#00D084"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="nm-intro-stroke-main"
            />
            <path
              d="M15 7.5H20V12.5"
              stroke="#00D084"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="nm-intro-stroke-tip"
            />
          </svg>
        </div>

        <div className="nm-intro-wordmark space-y-1">
          <div className="text-[22px] sm:text-[26px] font-bold tracking-tight leading-none text-[#F2F4F5]">
            North<span className="text-[#00D084]">Man</span>{' '}
            <span className="font-medium text-[#CBD5E1]">Analytics</span>
          </div>
          <div className="nm-intro-tagline text-[10.5px] font-medium uppercase tracking-[0.22em] text-[#94A3B8]">
            Clarity. Intelligence. Execution.
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={dismiss}
        className="absolute bottom-6 right-6 rounded-md border border-[#242424] px-2.5 py-1 text-[11px] font-medium text-[#94A3B8] hover:text-[#F2F4F5] hover:border-[#475569] transition-colors cursor-pointer"
        aria-label="Skip opening animation"
      >
        Skip
      </button>
    </div>
  );
}
