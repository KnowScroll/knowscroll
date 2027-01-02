import type { LoopMotion } from '../../platform/loop-motion';

/** The ring round the dot of "New since you were here": it spreads and fades. */
export const RIPPLE_MOTION: LoopMotion = {
  duration: 1600,
  pace: 'slows',
  frames: [
    { at: 0, opacity: 0.6, scale: 1 },
    { at: 1, opacity: 0, scale: 2.6 },
  ],
};
