import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { NM_MOTION_DURATION, NM_MOTION_EASE } from './tokens';
import { useNmReducedMotion } from './MotionProvider';
import { cn } from '../utils/cn';

/**
 * Smooth height + opacity collapsible panel using AnimatePresence.
 * Unmounts children when closed so hidden content is never focusable
 * or announced by screen readers.
 */
export function ExpandablePanel({
  open,
  className,
  children,
  id,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
  id?: string;
}) {
  const reduced = useNmReducedMotion();

  if (reduced) {
    if (!open) return null;
    return (
      <div id={id} className={className}>
        {children}
      </div>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          id={id}
          key="nm-expandable-content"
          initial={{ opacity: 0, height: 0 }}
          animate={{
            opacity: 1,
            height: 'auto',
            transition: {
              height: { duration: NM_MOTION_DURATION.panel, ease: NM_MOTION_EASE.settle },
              opacity: { duration: 0.18, ease: NM_MOTION_EASE.out, delay: 0.04 },
            },
          }}
          exit={{
            opacity: 0,
            height: 0,
            transition: {
              opacity: { duration: 0.12, ease: NM_MOTION_EASE.exit },
              height: { duration: 0.18, ease: NM_MOTION_EASE.exit, delay: 0.02 },
            },
          }}
          className={cn('overflow-hidden', className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
