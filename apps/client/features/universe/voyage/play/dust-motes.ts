/**
 * Dust motes you can stir with a finger, copied from the Universe prototype ("motes" and "stir").
 * About 150 faint specks float among the first stars; the specks near a held finger are pulled
 * round it in a swirl, and when it lifts they drift home on soft springs.
 *
 * The one rule: this is play only. Nothing here is stored, and the caller does the drawing; this
 * file only moves numbers, over plain data, with no clock and no allocation per frame.
 */
import { seededRandom } from '../../space/paint';

/** How many motes float among the first stars. */
export const MOTE_COUNT = 150;

/** A finger moves a mote only inside this many layout points of it. */
export const STIR_REACH = 150;

/** Pull toward the finger at the finger itself, in points per second squared, fading to nothing at the reach. */
export const STIR_PULL = 500;

/** Pull round the finger, in the same units: this is what makes the swirl. */
export const STIR_SWIRL = 760;

/** Spring strength drawing a mote back home, per second squared per point. */
export const HOME_SPRING = 1.1;

/** Drag on a mote's speed, per second, so the return is soft rather than a bounce. */
export const HOME_DAMPING = 1.5;

/** Below this many points (or points per second) a mote counts as at rest. */
export const REST_EPSILON = 0.05;

/** The longest slice of time one spring and stir update covers, in seconds. */
export const SUB_STEP = 1 / 60;

/** One call never advances more than this many seconds, so a stall cannot throw motes off screen. */
export const MAX_DT = 0.1;

/** A finger closer than this to a mote has no direction to pull toward, so it is ignored. */
const STIR_MIN_DISTANCE = 2;

/** The mote colours: white, pink and violet. */
export const MOTE_COLOURS = ['#FFF4FF', '#FF7AD9', '#C58BFF'] as const;

/** Below this draw, a mote is white; below `PINK_BELOW`, pink; otherwise violet. */
const WHITE_BELOW = 0.4;
const PINK_BELOW = 0.74;

const MIN_SIZE = 0.6;
const MAX_SIZE = 1.8;

export interface MotePoint {
  readonly x: number;
  readonly y: number;
}

export interface Motes {
  readonly count: number;
  /** Home on the unit disc (x, y) and height (z, in -0.5..0.5, scaled by the caller), 3 per mote. */
  readonly homes: Float32Array;
  /** Index into `MOTE_COLOURS`: 0 white, 1 pink, 2 violet. */
  readonly colours: Uint8Array;
  readonly sizes: Float32Array;
  /** Displacement from home in layout points, x and y interleaved. Changed in place by `stepMotes`. */
  readonly offset: Float32Array;
  readonly velocity: Float32Array;
}

function colourIndex(draw: number): number {
  if (draw < WHITE_BELOW) return 0;
  return draw < PINK_BELOW ? 1 : 2;
}

/** The same seed always gives the same motes. Homes are area-uniform on the unit disc. */
export function createMotes(seed: string, count: number = MOTE_COUNT): Motes {
  const random = seededRandom(seed);
  const homes = new Float32Array(count * 3);
  const colours = new Uint8Array(count);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random());
    homes[i * 3] = Math.cos(angle) * radius;
    homes[i * 3 + 1] = Math.sin(angle) * radius;
    homes[i * 3 + 2] = random() - 0.5;
    colours[i] = colourIndex(random());
    sizes[i] = MIN_SIZE + random() * (MAX_SIZE - MIN_SIZE);
  }
  return {
    count,
    homes,
    colours,
    sizes,
    offset: new Float32Array(count * 2),
    velocity: new Float32Array(count * 2),
  };
}

/** Every mote home and still: for reduced motion and for a change of scene. */
export function resetMotes(motes: Motes): void {
  motes.offset.fill(0);
  motes.velocity.fill(0);
}

/**
 * Moves one mote through all the sub-steps of a call. `screenX/Y` is where the caller drew it when
 * the call began; the displacement made since then is added, so a swept-along mote keeps feeling
 * the stir from where it now is.
 */
function stepMote(
  motes: Motes,
  index: number,
  steps: number,
  h: number,
  stir: MotePoint | null,
  screen: MotePoint | null,
): void {
  const ix = index * 2;
  const iy = ix + 1;
  const { offset, velocity } = motes;
  const startX = offset[ix]!;
  const startY = offset[iy]!;
  for (let s = 0; s < steps; s++) {
    if (stir !== null && screen !== null) {
      const ex = stir.x - (screen.x + offset[ix]! - startX);
      const ey = stir.y - (screen.y + offset[iy]! - startY);
      const d = Math.hypot(ex, ey);
      if (d > STIR_MIN_DISTANCE && d < STIR_REACH) {
        const falloff = 1 - d / STIR_REACH;
        velocity[ix] = velocity[ix]! + ((ex / d) * STIR_PULL - (ey / d) * STIR_SWIRL) * falloff * h;
        velocity[iy] = velocity[iy]! + ((ey / d) * STIR_PULL + (ex / d) * STIR_SWIRL) * falloff * h;
      }
    }
    velocity[ix] = velocity[ix]! + (-HOME_SPRING * offset[ix]! - HOME_DAMPING * velocity[ix]!) * h;
    velocity[iy] = velocity[iy]! + (-HOME_SPRING * offset[iy]! - HOME_DAMPING * velocity[iy]!) * h;
    offset[ix] = offset[ix]! + velocity[ix] * h;
    offset[iy] = offset[iy]! + velocity[iy] * h;
  }
}

function isMoving(motes: Motes): boolean {
  const { offset, velocity } = motes;
  const limit = REST_EPSILON * REST_EPSILON;
  for (let i = 0; i < motes.count; i++) {
    const ix = i * 2;
    const iy = ix + 1;
    const off = offset[ix]! * offset[ix]! + offset[iy]! * offset[iy]!;
    const vel = velocity[ix]! * velocity[ix]! + velocity[iy]! * velocity[iy]!;
    if (off >= limit || vel >= limit) return true;
  }
  return false;
}

/**
 * Advances every mote by `dt` seconds. `stir` is the finger on screen (or null); `screenOf(i)` is
 * where mote `i` is drawn now, or null when it is off screen (it then feels no stir); it is asked once per
 * mote and read before the next mote's is asked, so the caller may answer with one reused point. Returns true
 * while anything still moves or the finger is down, so the caller can stop updating its buffers.
 */
export function stepMotes(
  motes: Motes,
  dt: number,
  stir: MotePoint | null,
  screenOf: (index: number) => MotePoint | null,
): boolean {
  const span = Math.min(Math.max(dt, 0), MAX_DT);
  if (span > 0) {
    const steps = Math.ceil(span / SUB_STEP - 1e-9);
    const h = span / steps;
    for (let i = 0; i < motes.count; i++) {
      stepMote(motes, i, steps, h, stir, stir === null ? null : screenOf(i));
    }
  }
  return stir !== null || isMoving(motes);
}
