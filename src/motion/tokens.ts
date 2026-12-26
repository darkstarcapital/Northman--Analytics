/**
 * NorthMan Analytics — Signature Motion Design System Tokens
 *
 * Philosophy: Appear -> Illuminate -> Interact -> Transition -> Settle
 * Restraint first: institutional financial terminal precision, never distracting.
 *
 * Duration table:
 * - micro (0.12s):       press feedback, active scale settle
 * - interaction (0.18s): border glow, hover tint, button state change
 * - icon (0.24s):        feature tile icon micro-interactions
 * - panel (0.24s):       collapsible panels, popovers, dropdowns, mobile sheets
 * - page (0.20s):        route entrance transitions
 * - card (0.32s):        above-the-fold staggered card entrance
 * - chart (0.65s):       initial SVG path draw & Lightweight Charts reveal
 * - sweep (0.48s):       single-shot emerald border light sweep on hover/tap/focus
 */

export const NM_MOTION_DURATION = {
  micro: 0.12,
  interaction: 0.18,
  icon: 0.24,
  panel: 0.24,
  page: 0.2,
  card: 0.32,
  chart: 0.65,
  sweep: 0.48,
} as const;

export const NM_MOTION_EASE = {
  /** Crisp decelerate for UI entrances and glow reveals */
  out: [0.22, 1, 0.36, 1] as const,
  /** Deeper institutional settle for cards, panels, and route transitions */
  settle: [0.16, 1, 0.3, 1] as const,
  /** Clean exit curve for closing drawers/menus/collapses */
  exit: [0.4, 0, 1, 1] as const,
} as const;

export const NM_MOTION_SPRING = {
  /** Shared layoutId indicator across desktop sidebar & mobile bottom nav */
  nav: {
    type: 'spring' as const,
    stiffness: 460,
    damping: 36,
    mass: 0.8,
  },
} as const;

export const NM_STAGGER_STEP = 0.04;
export const NM_STAGGER_MAX_DELAY = 0.24;
