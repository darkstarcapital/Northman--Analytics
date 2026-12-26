import type { Variants } from 'motion/react';
import { NM_MOTION_DURATION, NM_MOTION_EASE, NM_STAGGER_STEP } from './tokens';

/**
 * Shared Motion variants — compositor-friendly transform and opacity only.
 */

export const pageEnterVariants: Variants = {
  initial: {
    opacity: 0,
    y: 6,
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: NM_MOTION_DURATION.page,
      ease: NM_MOTION_EASE.out,
    },
  },
};

export const staggerContainerVariants: Variants = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: NM_STAGGER_STEP,
      delayChildren: 0.02,
    },
  },
};

export const staggerItemVariants: Variants = {
  initial: {
    opacity: 0,
    y: 8,
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: NM_MOTION_DURATION.card,
      ease: NM_MOTION_EASE.settle,
    },
  },
};

export const popoverVariants: Variants = {
  initial: {
    opacity: 0,
    y: -4,
    scale: 0.98,
  },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.16,
      ease: NM_MOTION_EASE.settle,
    },
  },
  exit: {
    opacity: 0,
    y: -3,
    scale: 0.98,
    transition: {
      duration: 0.12,
      ease: NM_MOTION_EASE.exit,
    },
  },
};

export const sheetVariants: Variants = {
  initial: {
    opacity: 0.7,
    y: '100%',
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: NM_MOTION_DURATION.panel,
      ease: NM_MOTION_EASE.settle,
    },
  },
  exit: {
    opacity: 0.5,
    y: '100%',
    transition: {
      duration: 0.18,
      ease: NM_MOTION_EASE.exit,
    },
  },
};

export const backdropVariants: Variants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: 0.18, ease: NM_MOTION_EASE.out },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.15, ease: NM_MOTION_EASE.exit },
  },
};

export const drawerVariants: Variants = {
  initial: { x: '-100%' },
  animate: {
    x: 0,
    transition: { duration: 0.22, ease: NM_MOTION_EASE.settle },
  },
  exit: {
    x: '-100%',
    transition: { duration: 0.18, ease: NM_MOTION_EASE.exit },
  },
};

export const aiMessageVariants: Variants = {
  initial: {
    opacity: 0,
    y: 6,
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.22,
      ease: NM_MOTION_EASE.settle,
    },
  },
};
