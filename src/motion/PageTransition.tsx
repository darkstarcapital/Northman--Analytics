import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { pageEnterVariants, staggerContainerVariants, staggerItemVariants } from './variants';
import { useNmReducedMotion } from './MotionProvider';
import { cn } from '../utils/cn';

/**
 * Subtle route entrance transition (opacity + 6px lift, 200ms).
 * Never blocks interaction or replays on scroll.
 */
export function PageTransition({
  routeKey,
  className,
  children,
}: {
  routeKey: string;
  className?: string;
  children: ReactNode;
}) {
  const reduced = useNmReducedMotion();

  if (reduced) {
    return (
      <div key={routeKey} className={className}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      key={routeKey}
      variants={pageEnterVariants}
      initial="initial"
      animate="animate"
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Coordinates a restrained stagger across above-the-fold sections or cards.
 * Uses immediate mount animation so content is never stuck hidden.
 */
export function StaggerGroup({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const reduced = useNmReducedMotion();

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="initial"
      animate="animate"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const reduced = useNmReducedMotion();

  if (reduced) {
    return <div className={cn(className)}>{children}</div>;
  }

  return (
    <motion.div variants={staggerItemVariants} className={cn(className)}>
      {children}
    </motion.div>
  );
}
