/**
 * The birth of a star as numbers: a pure function of the time since it began, ported from the design prototype
 * (`Universe.dc.html`: `BIRTH`, `birthCurve`, `SHARDS`, `shards()` and the `drawBirth` times). The drawing
 * (`core-burst.tsx`) only reads these; the screen that plays the birth reads the times and the two scales.
 *
 * `t` is always seconds since the birth began, 0 to {@link BIRTH_SECONDS}. Nothing here keeps a clock.
 */
import { clamp, seededRandom, smooth, TAU } from '../../space/paint';

/** How long the birth lasts in all (prototype `BIRTH`; `drawBirth` ends it at `t > 5.2`). */
export const BIRTH_SECONDS = 5.2;
/** A tap late in the birth jumps here (prototype `skip()`: `birth.t = Math.max(birth.t, 4.6)`). */
export const SKIP_TO = 4.6;
/** Reduced motion cuts the birth short here (`drawBirth`: `set.reduce && t > 1.3`); the core has opened by then. */
export const REDUCED_CUT = 1.3;
/** The shell opens at this moment (`birthCurve`: `plates = t - 1.15`): plates and sparks fly from here. */
export const OPENS_AT = 1.15;
/** The system, with its sun, is made at this moment (`drawBirth`: `t >= 1.25`). */
export const SYSTEM_MADE_AT = 1.25;
/** The core is drawn only before this moment (`drawBirth`: `t < 1.62`). */
const CORE_GONE_AT = 1.62;
/** The plates are drawn for this long after the shell opens (`shards()`); a spark lasts its own life, at most 2 s. */
const PLATE_SECONDS = 3.4;
/** Nothing of the burst is left to draw from here: the last plate has faded. */
export const BURST_ENDS_AT = OPENS_AT + PLATE_SECONDS;

/** The numbers that drive the core while it gathers and opens, at birth time `t` (prototype `birthCurve`). */
export interface BirthCurve {
  /** 0 to 1 over the first 1.15 s: the core draws in on itself. */
  readonly gather: number;
  /** 0 to 1: how far the shell's seams have opened to let the light through (0.06 at most before 1.15 s). */
  readonly open: number;
  /** The seams blaze: up 0.95 to 1.25 s, down 1.7 to 2.7 s. */
  readonly hot: number;
  /** The flash: up 1.08 to 1.28 s, gone by 2.3 s. */
  readonly flash: number;
  /** The shader's seam energy, 2 to 2.9. */
  readonly energy: number;
  /** How strong the light shafts are: steady while gathering, a burst as it opens, none by 2.8 s. */
  readonly rays: number;
  /** The core's own scale: it shrinks by 9 % as it gathers. */
  readonly scale: number;
  /** Seconds since the shell opened (negative before): the clock of the plates and sparks. */
  readonly plates: number;
}

export function birthCurve(t: number): BirthCurve {
  const gather = smooth(0, OPENS_AT, t);
  const open = t < OPENS_AT ? 0.06 * gather : 0.06 + 0.94 * (1 - Math.pow(1 - clamp((t - OPENS_AT) / 0.45), 3));
  return {
    gather,
    open,
    hot: smooth(0.95, 1.25, t) * (1 - smooth(1.7, 2.7, t)),
    flash: smooth(1.08, 1.28, t) * (1 - smooth(1.3, 2.3, t)),
    energy: 2 + 0.9 * gather,
    rays: (1.25 + 0.6 * gather) * (1 - smooth(1.25, 1.6, t)) + 1.3 * smooth(1.0, 1.25, t) * (1 - smooth(1.35, 2.8, t)),
    scale: 1 - 0.09 * gather * gather,
    plates: t - OPENS_AT,
  };
}

/** The core is drawn at all (the prototype stops drawing it at 1.62 s; by then the flash has hidden it). */
export function coreShown(t: number): boolean {
  return t < CORE_GONE_AT;
}

/** The core's opacity: 1 until it has all but opened, then a fade into the flash instead of the prototype's cut at {@link coreShown}. */
export function coreOpacity(t: number): number {
  return 1 - smooth(1.42, CORE_GONE_AT, t);
}

/** The shell's plates and sparks have all faded: the burst draws nothing from here. */
export function burstDone(t: number): boolean {
  return t >= BURST_ENDS_AT;
}

/** One corner of a plate: an angle round its middle and a reach as a fraction of the plate's size. */
export interface PlateCorner {
  readonly angle: number;
  readonly reach: number;
}

/** One plate of the shell (prototype `SHARDS.plates`). */
export interface Plate {
  /** The direction it flies in: a unit vector, z towards the viewer. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly speed: number;
  /** As a fraction of the core's radius. */
  readonly size: number;
  readonly spin: number;
  readonly turn: number;
  readonly corners: readonly PlateCorner[];
}

/** One spark (prototype `SHARDS.sparks`). */
export interface Spark {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly speed: number;
  /** Its radius in points. */
  readonly size: number;
  /** Seconds it lives from the moment the shell opens. */
  readonly life: number;
}

export const PLATE_COUNT = 44;
export const SPARK_COUNT = 70;
/** The prototype's golden angle for spreading the plates' directions, in radians. */
const GOLDEN = 2.39996;

function makeShards(): { readonly plates: readonly Plate[]; readonly sparks: readonly Spark[] } {
  // The order of the draws is the prototype's, so a plate has the same character here as there.
  const random = seededRandom('core-plates');
  const plates: Plate[] = [];
  const sparks: Spark[] = [];
  for (let index = 0; index < PLATE_COUNT; index++) {
    const y = 1 - (2 * (index + 0.5)) / PLATE_COUNT;
    const ring = Math.sqrt(1 - y * y);
    const around = index * GOLDEN;
    const speed = 0.7 + random() * 1.1;
    const size = 0.045 + random() * 0.07;
    const spin = random() * 6;
    const turn = (random() - 0.5) * 3;
    const corners = Array.from({ length: 6 }, (_, corner) => {
      const angle = (corner / 6) * TAU + (random() - 0.5) * 0.5;
      return { angle, reach: 0.7 + random() * 0.45 };
    });
    plates.push({ x: Math.cos(around) * ring, y, z: Math.sin(around) * ring, speed, size, spin, turn, corners });
  }
  for (let index = 0; index < SPARK_COUNT; index++) {
    const up = random() * 2 - 1;
    const around = random() * TAU;
    const ring = Math.sqrt(1 - up * up);
    sparks.push({
      x: Math.cos(around) * ring,
      y: up,
      z: Math.sin(around) * ring,
      speed: 1.6 + random() * 2.6,
      size: 0.6 + random() * 1.2,
      life: 0.8 + random() * 1.2,
    });
  }
  return { plates, sparks };
}

/** The plates and sparks, seeded `'core-plates'` so every device draws the same shell. */
export const SHARDS = makeShards();

/** Where a plate is, how it is turned and how much of it shows, for a core of some radius, at one moment. */
export interface PlatePlacement {
  /** Offset of its middle from the core's centre in points, y down. */
  readonly dx: number;
  readonly dy: number;
  /** Its size in points (the prototype's `sz`): corners lie `size * corner.reach` out. */
  readonly size: number;
  /** How far it has turned, in radians. */
  readonly turn: number;
  /** The direction from it to the core's centre on the screen, in radians: the side that faces the light. */
  readonly toward: number;
  readonly opacity: number;
  /** 1 while the plate is still glowing from the shell's heat, falling to 0 by 1.4 s after the shell opens. */
  readonly heat: number;
}

/** How a nearer thing grows and a farther one shrinks (`shards()`: `persp`), clamped as the prototype does. */
const lens = (z: number, travel: number, radius: number, low: number, high: number): number =>
  clamp(1 / (1 - (z * travel) / (radius * 9)), low, high);

/** How much of the shell's heat is left at `after` seconds after it opened. */
export const plateHeat = (after: number): number => 1 - smooth(0.1, 1.4, after);

/**
 * A plate of a core of `radius` at birth time `t`, or null while it is not drawn: before the shell opens, after 3.4 s, or
 * once it has faded to nothing. It flies straight out and slows (`1 - exp(-2.3 s)`), turns on its own, grows nearer or
 * farther by its depth, shrinks a quarter as it goes and fades from 1.3 to 3.3 s (a plate behind the core is a quarter dimmer).
 */
export function plateAt(plate: Plate, radius: number, t: number): PlatePlacement | null {
  const after = t - OPENS_AT;
  if (after < 0 || after > PLATE_SECONDS) return null;
  const travel = radius * (1 + plate.speed * (1 - Math.exp(-after * 2.3)) * 2.5);
  const persp = lens(plate.z, travel, radius, 0.6, 1.7);
  const opacity = (1 - smooth(1.3, 3.3, after)) * (plate.z < 0 ? 0.75 : 1);
  if (opacity <= 0.01) return null;
  const dx = plate.x * travel * persp;
  const dy = -plate.y * travel * persp;
  return {
    dx,
    dy,
    size: radius * plate.size * persp * (1 - 0.25 * smooth(1.2, 3.2, after)),
    turn: plate.spin + plate.turn * after,
    toward: Math.atan2(-dy, -dx),
    opacity,
    heat: plateHeat(after),
  };
}

/** Where a spark is and how bright, at birth time `t`. */
export interface SparkPlacement {
  readonly dx: number;
  readonly dy: number;
  /** Radius in points of the spark's core (the prototype's disc). */
  readonly size: number;
  readonly opacity: number;
}

/**
 * A spark of a core of `radius` at birth time `t`, or null before the shell opens and once its life is over. It flies out,
 * slowing (`1 - exp(-1.8 s)`), nearer ones larger, and dims linearly to nothing over its life.
 */
export function sparkAt(spark: Spark, radius: number, t: number): SparkPlacement | null {
  const after = t - OPENS_AT;
  if (after < 0) return null;
  const life = clamp(after / spark.life);
  if (life >= 1) return null;
  const travel = radius * (1 + spark.speed * (1 - Math.exp(-after * 1.8)) * 1.6);
  const persp = lens(spark.z, travel, radius, 0.6, 2.2);
  return {
    dx: spark.x * travel * persp,
    dy: -spark.y * travel * persp,
    size: spark.size * persp,
    opacity: 0.85 * (1 - life),
  };
}

/**
 * How far from the centre, in core radii, anything of the burst can ever reach (worst plate or spark, at rest, with its
 * size): the picture's box is made this big so nothing is cut flat at its edge.
 */
export const BURST_REACH: number = (() => {
  let reach = 1;
  for (const plate of SHARDS.plates) {
    const travel = 1 + plate.speed * 2.5;
    const persp = lens(plate.z, travel, 1, 0.6, 1.7);
    reach = Math.max(reach, travel * persp + plate.size * persp * 1.2);
  }
  for (const spark of SHARDS.sparks) {
    const travel = 1 + spark.speed * 1.6;
    reach = Math.max(reach, travel * lens(spark.z, travel, 1, 0.6, 2.2));
  }
  return Math.ceil(reach * 10) / 10 + 0.2;
})();

/** Ease-in then out: starts slowly and lands softly. */
const eased = (progress: number): number => smooth(0, 1, progress);
/** Quick at first, then settling: a thing that appears and comes to rest. */
const easedOut = (progress: number): number => 1 - Math.pow(1 - clamp(progress), 3);

const SUN_GROWS = 1.5;
/**
 * The new sun's scale, 0 to 1: nothing until the system is made (1.25 s), then 1.5 s of growth (the prototype's
 * `clamp((T - born) / 1.5, 0.05, 1)`). Smooth in and out rather than the prototype's straight line: it begins slowly
 * under the flash that hides its birth, and it lands on full size without a stop that the eye reads as a jolt.
 */
export function sunScale(t: number): number {
  return eased((t - SYSTEM_MADE_AT) / SUN_GROWS);
}

/** The first planet starts growing at 2.6 s: the sun is at 97 % by then, so the planet appears on a star that is all but there. */
export const PLANET_STARTS_AT = 2.6;
const PLANET_GROWS = 1.4;
/**
 * The first planet's scale, 0 to 1, growing over 1.4 s from {@link PLANET_STARTS_AT} (the prototype's
 * `clamp((T - pl.born) / 1.4, 0.02, 1)`). Eased out: it shows at once and settles, so the eye has something to follow. It is
 * whole by 4.0 s, before {@link SKIP_TO}, so a skipped birth lands on a finished system.
 */
export function planetScale(t: number): number {
  return easedOut((t - PLANET_STARTS_AT) / PLANET_GROWS);
}

/** A planet that forms alone in a system that already stands: 0 to 1 over 1.4 s from t = 0, with the same ease. */
export function planetAloneScale(t: number): number {
  return easedOut(t / PLANET_GROWS);
}
