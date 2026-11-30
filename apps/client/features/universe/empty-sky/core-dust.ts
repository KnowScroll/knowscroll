/**
 * Dust drifting into the empty universe's core once dust has begun to gather (the design prototype's `drawCoreAt`: 36
 * specks on five spiral arms, falling in over 9 s and fading at both ends). Pure: the picture (`empty-sky.tsx`) turns
 * these numbers into animated SVG. A cue carries no strength (`DustCue` is `{ id }`), so the core has only two states,
 * asleep or stirring, and how much is gathering is never shown or counted.
 */
import { TAU } from '../space/paint';
import type { Keyframes } from './spark-drift';

/** How many specks fall in, and how long one takes, in ms (the prototype's `T / 9`). */
export const SPECKS = 36;
export const SPECK_PERIOD_MS = 9000;
/** Each speck's place in the fall, staggered by the golden ratio so they never fall together. */
const GOLDEN = 0.6180339887;
/** The prototype's arm jitter's own irrational step. */
const JITTER = 0.7548776662;
/** How many points of each speck's path the animation keeps. */
const SAMPLES = 24;
/** The spiral's ellipse is turned this much (cos, sin), as the prototype's is. */
const TILT = { cos: 0.929, sin: 0.371 } as const;
/** The warm and the cool speck colours, as the prototype's. */
export const SPECK_COLOURS = { warm: '#E6BE7D', cool: '#ADD9DE' } as const;

const frac = (x: number): number => x - Math.floor(x);
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where speck `index` is, at `fall` (0 as it appears far out, 1 as it reaches the core), for a core of `radius`. */
export function speckAt(index: number, fall: number, radius: number): { x: number; y: number; opacity: number } {
  const reach = ((120 * Math.pow(1 - fall, 1.3) + 22) * radius) / 18;
  const angle = ((index % 5) * TAU) / 5 + (1 - fall) * 3.2 + (frac(index * JITTER) - 0.5) * 0.5;
  const lx = Math.cos(angle) * reach;
  const ly = Math.sin(angle) * reach * 0.6;
  return {
    x: lx * TILT.cos + ly * TILT.sin,
    y: -lx * TILT.sin + ly * TILT.cos,
    opacity: smoothstep(0, 0.18, fall) * (1 - smoothstep(0.85, 1, fall)) * 0.8,
  };
}

/** A speck's radius on a core of `radius`. */
export const speckRadius = (radius: number): number => Math.max(0.6, radius * 0.03);

/** The colour of speck `index`: one in three is cool. */
export const speckColour = (index: number): string => (index % 3 === 0 ? SPECK_COLOURS.cool : SPECK_COLOURS.warm);

/**
 * The keyframes of one of a speck's values over one turn of a clock that runs 0 to 1 every {@link SPECK_PERIOD_MS}: the
 * speck starts at its own place in the fall and wraps from the core back out, where it is unseen.
 */
export function speckFrames(index: number, radius: number, value: 'x' | 'y' | 'opacity'): Keyframes {
  const offset = frac(index * GOLDEN);
  const at = (clock: number): number => speckAt(index, frac(clock + offset), radius)[value];
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  const wrap = 1 - offset;
  for (let step = 0; step <= SAMPLES; step++) {
    const clock = step / SAMPLES;
    if (inputRange.length > 0 && inputRange[inputRange.length - 1]! < wrap && clock > wrap) {
      // The jump from the end of the fall back to its start happens at one instant, between two equal inputs.
      inputRange.push(wrap, wrap);
      outputRange.push(speckAt(index, 0.9999, radius)[value], speckAt(index, 0, radius)[value]);
    }
    inputRange.push(clock);
    outputRange.push(at(clock));
  }
  return { inputRange, outputRange };
}

/** Where a speck stands in a still frame (reduced motion): its place at the clock's start. */
export const speckStill = (index: number, radius: number): { x: number; y: number; opacity: number } =>
  speckAt(index, frac(index * GOLDEN), radius);
