/**
 * Where the empty sky's two things stand on a stage of a given size: the sleeping core at the middle of the universe,
 * where the whole-universe stop holds what it looks at, and the sparks round it. Pure: the picture (`empty-sky.tsx`)
 * only places what this says. The numbers come from the design prototype's first state (one core, three sparks drifting
 * a little way off), set to stand clear of the header, the level rail and the words below.
 */
import { target } from '@knowscroll/design-tokens';
import { DESKTOP_WIDTH } from '../voyage/label-bands';
import { STOPS } from '../voyage/ladder';

export interface StageSize {
  readonly width: number;
  readonly height: number;
}
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** How many sparks drift near the core. */
export const SPARK_COUNT = 3;

/** The core is 88 points across in the prototype; here it grows a little with the stage and stops at 60 points of radius. */
const CORE_RADIUS = { min: 40, share: 0.12, max: 60 } as const;
/** The spark's glyph radius at rest, in points (the prototype's `12`), and the tap target round it. */
export const SPARK_RADIUS = 12;

/** The middle of the universe on screen: the whole-universe stop holds it at this share of the height, on the middle line. */
export function coreCentre(size: StageSize): Point {
  return { x: size.width / 2, y: size.height * STOPS.universe.heldAt };
}

/** The core's radius on a stage this big: the shorter side's share, held between a floor and a ceiling. */
export function coreRadius(size: StageSize): number {
  return Math.round(
    Math.min(CORE_RADIUS.max, Math.max(CORE_RADIUS.min, Math.min(size.width, size.height) * CORE_RADIUS.share)),
  );
}

/**
 * Where each spark rests, as an angle round the core (the prototype's `-0.5 + 2.1 n`, in radians, y down) and how far out,
 * as a share of the stage's shorter side. The sparks stand at different distances so they never line up.
 */
const SPARK_HOMES: readonly { readonly angle: number; readonly reach: number }[] = [
  { angle: -1.0, reach: 0.26 },
  { angle: 1.6, reach: 0.3 },
  { angle: 3.7, reach: 0.34 },
];
/** Sparks are drawn a little flatter than they are wide: the prototype's 150:120. */
const FLATTEN = 0.8;

/** What no spark may sit under: the header at the top, the words and tab bar at the bottom, the level rail at the right edge. */
const BANDS = {
  phone: { top: 150, bottom: 230, right: 72 },
  desktop: { top: 96, bottom: 150, right: 96 },
} as const;
/** A spark keeps this far from the stage's left edge, so its tap target is whole. */
const EDGE = 36;

/**
 * The level rail (`voyage/level-rail.tsx`) on a phone: its stops stand in a column at the right edge from this share of
 * the height, two rows of 44 points here (other universes, and the whole universe), and the current stop's name makes
 * the second row about 100 points wide. A spark in those rows keeps clear of the rail's buttons, which it would cover.
 */
const RAIL = { top: 0.33, rows: 2, row: 44, nameRoom: 8 + 100 } as const;

/** The box the sparks may stand in, for a stage this big. */
export function sparkRoom(size: StageSize): { left: number; top: number; right: number; bottom: number } {
  const bands = size.width >= DESKTOP_WIDTH ? BANDS.desktop : BANDS.phone;
  return { left: EDGE, top: bands.top, right: size.width - bands.right, bottom: size.height - bands.bottom };
}

/** The rail's rows, from where its first stop stands to where its last ends, with a spark's own reach either side. */
function railBand(size: StageSize): { top: number; bottom: number } {
  const top = size.height * RAIL.top;
  return { top: top - target.comfortable / 2, bottom: top + RAIL.rows * RAIL.row + target.comfortable / 2 };
}

/** The resting place of each spark: round the core, held inside {@link sparkRoom} and off the level rail's names. */
export function sparkHomes(size: StageSize): readonly Point[] {
  const centre = coreCentre(size);
  const room = sparkRoom(size);
  const short = Math.min(size.width, size.height);
  const band = railBand(size);
  // Where the rail's names begin on a phone; a spark whose button would reach them stands above the rail instead.
  const clear = size.width >= DESKTOP_WIDTH ? room.right : size.width - RAIL.nameRoom - target.comfortable / 2;
  return SPARK_HOMES.map(({ angle, reach }) => {
    const x = Math.min(room.right, Math.max(room.left, centre.x + Math.cos(angle) * reach * short));
    const y = Math.min(room.bottom, Math.max(room.top, centre.y + Math.sin(angle) * reach * short * FLATTEN));
    return x > clear && y >= band.top && y <= band.bottom
      ? { x, y: Math.max(room.top, band.top - SPARK_RADIUS) }
      : { x, y };
  });
}
