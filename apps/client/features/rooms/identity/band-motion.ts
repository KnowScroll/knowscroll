import type { RoomMotion } from '@knowscroll/contracts';
import type { LoopMotion } from '../../../platform/loop-motion';

/** The loop of each room motion (D-170): slow, one at a time (R3: "one slow loop per room"). */
export const BAND_MOTION: Record<RoomMotion, LoopMotion> = {
  twinkle: {
    duration: 6000,
    pace: 'sways',
    frames: [
      { at: 0, opacity: 1 },
      { at: 0.5, opacity: 0.45 },
      { at: 1, opacity: 1 },
    ],
  },
  draw: {
    duration: 8000,
    pace: 'sways',
    frames: [
      { at: 0, opacity: 0.15, translateX: -24 },
      { at: 0.3, opacity: 1, translateX: 0 },
      { at: 1, opacity: 1, translateX: 0 },
    ],
  },
  blink: {
    duration: 3000,
    pace: 'sways',
    frames: [
      { at: 0, opacity: 1 },
      { at: 0.4, opacity: 1 },
      { at: 0.5, opacity: 0.25 },
      { at: 0.6, opacity: 1 },
      { at: 1, opacity: 1 },
    ],
  },
  pan: {
    duration: 20000,
    pace: 'sways',
    frames: [
      { at: 0, translateX: 0 },
      { at: 0.5, translateX: -14 },
      { at: 1, translateX: 0 },
    ],
  },
  rise: {
    duration: 6000,
    pace: 'sways',
    frames: [
      { at: 0, opacity: 0, translateY: 8 },
      { at: 0.2, opacity: 1 },
      { at: 0.8, opacity: 1 },
      { at: 1, opacity: 0, translateY: -8 },
    ],
  },
  ripple: {
    duration: 5000,
    pace: 'sways',
    frames: [
      { at: 0, opacity: 1, scale: 1 },
      { at: 1, opacity: 0.4, scale: 1.1 },
    ],
  },
};
