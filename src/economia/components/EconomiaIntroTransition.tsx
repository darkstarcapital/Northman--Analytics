import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { BrandLogoImage } from '../../components/ui/BrandMark';

export const ECONOMIA_INTRO_SESSION_KEY = 'nm_economia_intro_v1';

interface EconomiaIntroTransitionProps {
  mode?: 'to-economia' | 'to-terminal';
  durationMs?: number;
  onComplete: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-reduced-motion') === 'true') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export function EconomiaIntroTransition({
  mode = 'to-economia',
  durationMs = 2050,
  onComplete,
}: EconomiaIntroTransitionProps) {
  const [phase, setPhase] = useState<'origin' | 'shift'>('origin');
  const isToEconomia = mode === 'to-economia';

  useEffect(() => {
    if (prefersReducedMotion()) {
      onComplete();
      return;
    }

    const shiftTimer = window.setTimeout(() => setPhase('shift'), 180);
    const doneTimer = window.setTimeout(() => onComplete(), durationMs);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        window.clearTimeout(shiftTimer);
        window.clearTimeout(doneTimer);
        onComplete();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(shiftTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [durationMs, onComplete]);

  const bgColor = isToEconomia
    ? phase === 'origin'
      ? '#0B1218'
      : '#F7F9FC'
    : phase === 'origin'
      ? '#F7F9FC'
      : '#0B1218';

  const inkColor = isToEconomia
    ? phase === 'origin'
      ? '#E7EEF5'
      : '#14243A'
    : phase === 'origin'
      ? '#14243A'
      : '#E7EEF5';

  const mutedColor = isToEconomia
    ? phase === 'origin'
      ? '#8EA3B8'
      : '#68778A'
    : phase === 'origin'
      ? '#68778A'
      : '#8EA3B8';

  const strokePrimary = isToEconomia ? '#356AE6' : '#10B981';
  const strokeSecondary = isToEconomia ? '#16A394' : '#3B82F6';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={isToEconomia ? 'Entering NorthMan Economia' : 'Returning to NorthMan Terminal'}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 overflow-hidden"
      style={{
        backgroundColor: bgColor,
        transition: 'background-color 780ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Subtle geometric coordinate grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(53,106,230,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(53,106,230,0.08) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Lightweight animated SVG meridian globe */}
      <motion.div
        initial={{ scale: 0.86, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex items-center justify-center mb-7"
      >
        <svg
          width="136"
          height="136"
          viewBox="0 0 136 136"
          fill="none"
          aria-hidden="true"
          className="overflow-visible"
        >
          {/* Outer orbital ring */}
          <motion.circle
            cx="68"
            cy="68"
            r="60"
            stroke={strokeSecondary}
            strokeWidth="1"
            strokeDasharray="4 6"
            opacity="0.45"
            animate={{ rotate: 360 }}
            transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
            style={{ originX: '68px', originY: '68px' }}
          />

          {/* Main globe sphere */}
          <motion.circle
            cx="68"
            cy="68"
            r="46"
            stroke={strokePrimary}
            strokeWidth="1.5"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.85, ease: 'easeOut' }}
          />

          {/* Latitudes */}
          <ellipse cx="68" cy="68" rx="46" ry="15" stroke={strokePrimary} strokeWidth="1" opacity="0.45" />
          <line x1="28" y1="45" x2="108" y2="45" stroke={strokePrimary} strokeWidth="0.9" opacity="0.28" />
          <line x1="28" y1="91" x2="108" y2="91" stroke={strokePrimary} strokeWidth="0.9" opacity="0.28" />

          {/* Meridians */}
          <motion.ellipse
            cx="68"
            cy="68"
            rx="19"
            ry="46"
            stroke={strokeSecondary}
            strokeWidth="1.1"
            opacity="0.6"
            initial={{ scaleX: 0.4, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 0.6 }}
            transition={{ duration: 0.9, delay: 0.15 }}
            style={{ originX: '68px', originY: '68px' }}
          />
          <line x1="68" y1="22" x2="68" y2="114" stroke={strokePrimary} strokeWidth="0.9" opacity="0.3" />

          {/* Economic hub coordinate pulses */}
          {[
            { cx: 52, cy: 52, delay: 0.25 },
            { cx: 88, cy: 56, delay: 0.45 },
            { cx: 96, cy: 84, delay: 0.65 },
            { cx: 48, cy: 82, delay: 0.8 },
          ].map((hub, idx) => (
            <motion.circle
              key={idx}
              cx={hub.cx}
              cy={hub.cy}
              r="3"
              fill={idx % 2 === 0 ? strokePrimary : strokeSecondary}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.35, 1], opacity: [0, 1, 0.9] }}
              transition={{ duration: 0.55, delay: hub.delay }}
            />
          ))}
        </svg>

        <div
          className="absolute h-10 w-10 rounded-full flex items-center justify-center shadow-sm"
          style={{
            backgroundColor: isToEconomia ? 'rgba(255,255,255,0.92)' : 'rgba(11,18,24,0.92)',
            border: `1px solid ${isToEconomia ? '#E4EAF1' : '#1F2C38'}`,
          }}
        >
          <BrandLogoImage className="h-6 w-6" alt="" />
        </div>
      </motion.div>

      {/* Typography Reveal */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="text-center max-w-md"
      >
        <div
          className="text-[11px] font-semibold uppercase tracking-[0.22em] mb-2"
          style={{ color: strokeSecondary }}
        >
          {isToEconomia ? 'Global Economic Observatory' : 'Multi-Asset Research Terminal'}
        </div>
        <h1
          className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em]"
          style={{ color: inkColor, transition: 'color 600ms ease' }}
        >
          {isToEconomia ? (
            <>
              NorthMan <span style={{ color: strokePrimary }}>Economia</span>
            </>
          ) : (
            <>
              NorthMan <span style={{ color: strokePrimary }}>Terminal</span>
            </>
          )}
        </h1>
        <p
          className="mt-2.5 text-sm sm:text-base font-medium tracking-[-0.01em]"
          style={{ color: mutedColor, transition: 'color 600ms ease' }}
        >
          {isToEconomia
            ? 'Understand the World Through Economics.'
            : 'Clarity. Intelligence. Execution.'}
        </p>
      </motion.div>

      {/* Progress Hairline */}
      <div
        className="mt-8 w-44 h-[2px] rounded-full overflow-hidden"
        style={{ backgroundColor: isToEconomia ? 'rgba(20,36,58,0.12)' : 'rgba(255,255,255,0.14)' }}
        aria-hidden="true"
      >
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: strokePrimary }}
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: durationMs / 1000, ease: 'easeInOut' }}
        />
      </div>

      {/* Skip control */}
      <button
        type="button"
        onClick={onComplete}
        className="mt-6 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2"
        style={{
          color: mutedColor,
          border: `1px solid ${isToEconomia ? 'rgba(20,36,58,0.16)' : 'rgba(255,255,255,0.18)'}`,
          backgroundColor: 'transparent',
        }}
      >
        <span>Skip</span>
        <ArrowRight className="h-3 w-3" />
      </button>
    </div>
  );
}
