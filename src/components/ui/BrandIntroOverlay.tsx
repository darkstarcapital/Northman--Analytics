import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BrandLogoImage } from './BrandMark';
import { hideNativeSplash } from '../../utils/capacitorBridge';

const STARTUP_SESSION_KEY = 'nm_startup_played_v2';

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
 * Polished ~1.08s brand opening sequence displaying the actual NorthMan logo
 * immediately on first app entry per session. Transitions directly into the
 * terminal, supports tap/key/button skip, respects reduced-motion settings,
 * and never blocks access if animation or storage fails.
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
      if (document.documentElement.getAttribute('data-reduced-motion') === 'true') {
        return 'done';
      }
      if (window.sessionStorage.getItem(STARTUP_SESSION_KEY) === '1') {
        return 'done';
      }
    } catch {
      return 'done';
    }
    return 'active';
  });

  const dismiss = useCallback(() => {
    try {
      window.sessionStorage.setItem(STARTUP_SESSION_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
    setPhase((prev) => (prev === 'done' ? 'done' : 'done'));
  }, []);

  useEffect(() => {
    if (phase === 'done') return;

    void hideNativeSplash();

    if (isLegalDocumentPath(location.pathname)) {
      dismiss();
      return;
    }

    try {
      window.sessionStorage.setItem(STARTUP_SESSION_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, 780);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, 1060);

    // Failsafe timer guarantees overlay can never hang or block access.
    const failsafeTimer = window.setTimeout(() => {
      setPhase('done');
    }, 1350);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      window.clearTimeout(failsafeTimer);
    };
  }, [phase, location.pathname, dismiss]);

  if (phase === 'done') return null;

  return (
    <div
      onClick={dismiss}
      className={`nm-intro-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#050505] text-[#F2F4F5] cursor-pointer ${
        phase === 'exiting' ? 'nm-startup-exit pointer-events-none' : ''
      }`}
      role="presentation"
      aria-hidden={phase === 'exiting'}
      data-testid="brand-intro-overlay"
    >
      {/* Subtle emerald ambient light */}
      <div
        aria-hidden="true"
        className="nm-startup-glow pointer-events-none absolute h-[320px] w-[320px] sm:h-[380px] sm:w-[380px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(0, 208, 132, 0.14) 0%, rgba(0, 208, 132, 0.04) 45%, transparent 72%)',
        }}
      />

      <div className="relative flex flex-col items-center px-6 text-center select-none">
        {/* Actual NorthMan Logo Mark visible immediately at frame 0 */}
        <div className="relative flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center">
          <div
            aria-hidden="true"
            className="nm-startup-ring pointer-events-none absolute inset-[-10px] rounded-full border border-[#00D084]/30"
          />
          <div className="nm-startup-mark relative h-full w-full overflow-hidden">
            <BrandLogoImage startup className="h-full w-full" alt="NorthMan Analytics" />
            <div
              aria-hidden="true"
              className="nm-startup-sheen pointer-events-none absolute inset-y-[-10%] left-0 w-[44%]"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(0, 208, 132, 0.2) 50%, transparent 100%)',
                mixBlendMode: 'screen',
              }}
            />
          </div>
        </div>

        <div
          aria-hidden="true"
          className="nm-startup-rule mt-5 h-px w-10 bg-gradient-to-r from-transparent via-[#00D084]/70 to-transparent"
        />

        <div className="nm-startup-wordmark mt-3.5">
          <div className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] leading-none text-[#F2F4F5]">
            North<span className="text-[#00D084]">Man</span>{' '}
            <span className="font-normal text-[#CBD5E1]">Analytics</span>
          </div>
        </div>

        <p className="nm-startup-tagline mt-2 text-[11px] font-medium tracking-[0.14em] text-[#8A94A0]">
          Clarity. Intelligence. Execution.
        </p>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
        data-testid="brand-intro-skip-btn"
        className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom))] rounded-md px-3.5 py-2 text-[12px] font-medium text-[#8A94A0] hover:text-[#F2F4F5] transition-colors cursor-pointer"
      >
        Skip
      </button>
    </div>
  );
}
