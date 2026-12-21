import React, { useEffect, useState } from 'react';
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
 * Unified ~2.25s institutional startup experience using the actual NorthMan
 * logo emblem seamlessly composited onto a matte #050505 surface with subtle
 * emerald accent lighting. Runs once per application launch, never replays on
 * internal navigation, never shows a Skip control or fake progress, respects
 * reduced-motion preferences, and never blocks application mounting.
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
      if (window.sessionStorage.getItem(STARTUP_SESSION_KEY) === '1') {
        return 'done';
      }
    } catch {
      return 'done';
    }
    return 'active';
  });

  useEffect(() => {
    if (phase === 'done') return;

    // Immediately hand off from native Capacitor splash so users never see two splashes.
    void hideNativeSplash();

    if (isLegalDocumentPath(location.pathname)) {
      try {
        window.sessionStorage.setItem(STARTUP_SESSION_KEY, '1');
      } catch {
        // Ignore storage restrictions
      }
      setPhase('done');
      return;
    }

    try {
      window.sessionStorage.setItem(STARTUP_SESSION_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, 1840);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, 2260);

    // Failsafe timer guarantees overlay can never hang the terminal.
    const failsafeTimer = window.setTimeout(() => {
      setPhase('done');
    }, 2650);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      window.clearTimeout(failsafeTimer);
    };
  }, [phase, location.pathname]);

  if (phase === 'done') return null;

  return (
    <div
      className={`nm-intro-overlay fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#050505] text-[#F2F4F5] ${
        phase === 'exiting' ? 'nm-startup-exit pointer-events-none' : ''
      }`}
      role="presentation"
      aria-hidden={phase === 'exiting'}
      data-testid="brand-intro-overlay"
    >
      {/* Subtle emerald ambient radial light */}
      <div
        aria-hidden="true"
        className="nm-startup-glow pointer-events-none absolute h-[340px] w-[340px] sm:h-[420px] sm:w-[420px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(0, 208, 132, 0.16) 0%, rgba(0, 208, 132, 0.05) 42%, transparent 72%)',
        }}
      />

      <div className="relative flex flex-col items-center px-6 text-center select-none">
        {/* Actual NorthMan Logo Mark with seamless dark compositing and soft sheen */}
        <div className="relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center">
          <div
            aria-hidden="true"
            className="nm-startup-ring pointer-events-none absolute inset-[-10px] rounded-full border border-[#00D084]/35"
          />
          <div className="nm-startup-mark relative h-full w-full overflow-hidden">
            <BrandLogoImage startup className="h-full w-full" alt="NorthMan Analytics" />
            <div
              aria-hidden="true"
              className="nm-startup-sheen pointer-events-none absolute inset-y-[-10%] left-0 w-[44%]"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(0, 208, 132, 0.22) 50%, transparent 100%)',
                mixBlendMode: 'screen',
              }}
            />
          </div>
        </div>

        {/* Crisp emerald hairline divider */}
        <div
          aria-hidden="true"
          className="nm-startup-rule mt-6 h-px w-12 bg-gradient-to-r from-transparent via-[#00D084]/75 to-transparent"
        />

        {/* Brand wordmark & tagline */}
        <div className="nm-startup-wordmark mt-4">
          <div className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.025em] leading-none text-[#F2F4F5]">
            North<span className="text-[#00D084]">Man</span>{' '}
            <span className="font-normal text-[#CBD5E1]">Analytics</span>
          </div>
        </div>

        <p className="nm-startup-tagline mt-2.5 text-[11px] font-medium tracking-[0.16em] uppercase text-[#8A94A0]">
          Clarity. Intelligence. Execution.
        </p>
      </div>
    </div>
  );
}
