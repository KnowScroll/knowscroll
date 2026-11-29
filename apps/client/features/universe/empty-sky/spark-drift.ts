/**
 * How the sparks drift: each moves a few points on a slow figure of eight and breathes a little in size and glow, one
 * turn of a shared clock taking {@link DRIFT_PERIOD_MS}. Pure, so the picture only follows the keyframes; with reduced
 * motion there is no clock and a spark stands at rest. After the prototype (a 6 point bob on a 0.6 rad/s sine, a pulse of
 * 15 percent on 2 rad/s), slowed so a tap on one is never chasing it.
 */
import { TAU } from '../space/paint';
import { SPARK_COUNT } from './empty-sky-layout';

/** One turn of the clock, in milliseconds. */
export const DRIFT_PERIOD_MS = 12_000;
/** How far a spark strays from its resting place, in points, across and up and down. */
export const DRIFT_REACH = { x: 8, y: 6 } as const;
/** How far a spark's size and glow swing either side of rest, as a share. */
export const BREATH = { size: 0.12, glow: 0.25 } as const;
/** Whole breaths in one turn of the clock, so the loop is seamless. */
const BREATHS_PER_TURN = 4;

/** Each spark starts at its own point of the turn, so they never move together. */
export const SPARK_PHASES: readonly number[] = Array.from({ length: SPARK_COUNT }, (_, n) => n / SPARK_COUNT);

export interface Drift {
  /** Points from the resting place. */
  readonly dx: number;
  readonly dy: number;
  /** A multiple of the resting size, near 1. */
  readonly scale: number;
  /** A multiple of the resting glow, near 1. */
  readonly glow: number;
}

/** What a spark is doing at `turn` (0 to 1 over one turn of the clock), for the spark that starts at `phase` (0 to 1). */
export function driftAt(phase: number, turn: number): Drift {
  const at = (turn + phase) * TAU;
  const breath = Math.sin(at * BREATHS_PER_TURN);
  return {
    dx: DRIFT_REACH.x * Math.sin(at),
    dy: DRIFT_REACH.y * Math.sin(at * 2),
    scale: 1 + BREATH.size * breath,
    glow: 1 + BREATH.glow * breath,
  };
}

/** The sparks' own resting state: where reduced motion leaves them. */
export const AT_REST: Drift = { dx: 0, dy: 0, scale: 1, glow: 1 };

export interface Keyframes {
  readonly inputRange: readonly number[];
  readonly outputRange: readonly number[];
}

/** One part of the drift sampled evenly over a turn, the last sample equal to the first so the loop is seamless. */
export function driftFrames(phase: number, part: keyof Drift, steps = 24): Keyframes {
  const inputRange = Array.from({ length: steps + 1 }, (_, step) => step / steps);
  return { inputRange, outputRange: inputRange.map((turn) => driftAt(phase, turn === 1 ? 0 : turn)[part]) };
}

/**
 * The points of an eight-pointed spark, centred on the origin: eight points alternately `radius` and
 * `radius * INNER` out, the prototype's star.
 */
export const INNER = 0.28;
export function sparkPoints(radius: number): string {
  return Array.from({ length: 8 }, (_, point) => {
    const angle = (point * TAU) / 8 - Math.PI / 2;
    const reach = point % 2 === 0 ? radius : radius * INNER;
    return `${(Math.cos(angle) * reach).toFixed(2)},${(Math.sin(angle) * reach).toFixed(2)}`;
  }).join(' ');
}
