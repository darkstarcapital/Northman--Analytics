import { motion } from 'motion/react';
import { useNmReducedMotion } from './MotionProvider';
import { cn } from '../utils/cn';

export type AiOrbState = 'idle' | 'processing' | 'tool';

const SIZE_MAP = {
  sm: { box: 'h-6 w-6', core: 'h-2.5 w-2.5', dot: 'h-1 w-1', orbitR: 8.5 },
  md: { box: 'h-9 w-9', core: 'h-3.5 w-3.5', dot: 'h-1.5 w-1.5', orbitR: 13 },
  lg: { box: 'h-12 w-12', core: 'h-4 w-4', dot: 'h-1.5 w-1.5', orbitR: 18 },
} as const;

/**
 * Signature NorthMan AI intelligence emblem.
 * - idle:       restrained static illuminated emerald symbol (no perpetual spin)
 * - processing: soft emerald glow + small GPU-composited orbital dots/ring
 * - tool:       active orbital ring + subtle pulse communicating live tool execution
 */
export function AiOrbIndicator({
  state = 'idle',
  size = 'md',
  className,
}: {
  state?: AiOrbState;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const reduced = useNmReducedMotion();
  const s = SIZE_MAP[size];
  const isActive = state === 'processing' || state === 'tool';
  const isTool = state === 'tool';

  return (
    <span
      aria-hidden="true"
      data-ai-orb-state={state}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full select-none',
        s.box,
        className
      )}
    >
      {/* Subtle ambient glow disc */}
      <span
        className={cn(
          'absolute inset-0 rounded-full transition-opacity duration-300',
          isActive
            ? isTool
              ? 'bg-nm-green/20 opacity-100 shadow-[0_0_16px_-2px_rgba(0,208,132,0.5)]'
              : 'bg-nm-green/15 opacity-95 shadow-[0_0_12px_-3px_rgba(0,208,132,0.42)]'
            : 'bg-nm-green/10 opacity-85 border border-nm-green/25'
        )}
      />

      {/* Precision ring (static on idle or reduced motion; gentle rotate on active) */}
      {isActive && !reduced ? (
        <motion.span
          className="absolute inset-0 rounded-full border border-nm-green/35"
          animate={{ rotate: 360 }}
          transition={{
            duration: isTool ? 2.2 : 3.2,
            ease: 'linear',
            repeat: Infinity,
          }}
        >
          <span
            className={cn(
              'absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-nm-green',
              s.dot
            )}
          />
          <span
            className={cn(
              'absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full bg-nm-green/55',
              s.dot
            )}
          />
        </motion.span>
      ) : (
        <span
          className={cn(
            'absolute inset-[1px] rounded-full border',
            isActive ? 'border-nm-green/55' : 'border-nm-green/25'
          )}
        />
      )}

      {/* Secondary tool-execution pulse ring */}
      {isTool && !reduced && (
        <motion.span
          className="absolute inset-0 rounded-full border border-nm-green/50"
          initial={{ scale: 0.9, opacity: 0.55 }}
          animate={{ scale: 1.38, opacity: 0 }}
          transition={{
            duration: 1.5,
            ease: [0.16, 1, 0.3, 1],
            repeat: Infinity,
          }}
        />
      )}

      {/* Central emerald geometric diamond core */}
      <span
        className={cn(
          'relative rounded-[2px] rotate-45 bg-nm-green transition-transform duration-200',
          s.core,
          isActive && 'scale-105 shadow-[0_0_8px_rgba(0,208,132,0.55)]',
          !isActive && 'opacity-90'
        )}
      />
    </span>
  );
}
