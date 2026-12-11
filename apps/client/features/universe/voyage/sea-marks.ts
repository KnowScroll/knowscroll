import type { GlobeWorld } from '@knowscroll/scene-core';
import type { PlanetPalette } from '../planet/planet-palette';
import { seededRandom } from '../space/paint';

/**
 * The sea's own small marks on the ground (#951, the owner's G7.2 answer): waves on a lush or an ocean world, ice
 * floes on a frozen one, lava seams on a scorched one, craters on a barren one, and none on a gas giant. They are the
 * prototype's (`drawGlobe`, `Universe.dc.html` lines 1311 to 1316): 46 places a planet, scattered at random but always
 * the same for one world, each mark a few points across and drawn at that size in screen points however close the
 * ground is. Only a picture of the sea: drawn under the land, never named, tapped, counted or stored.
 *
 * The ground patch paints them (`world-texture.ts`); the whole-band texture the globe wears from orbit does not, which is
 * the prototype's "only once the globe is very large" (`R > 300`). Pure, and it must not import `three`.
 */

/** How many marks a world has: the prototype's `pl.waves`, 46 of them. */
export const SEA_MARK_COUNT = 46;
/** Their latitudes lie within this many radians either side of the equator: the prototype's `(r() - 0.5) * 2.2`. */
export const SEA_MARK_LATITUDE = 1.1;
/** The width of a stroked mark, in screen points: the prototype's `lineWidth = 1.6`. */
export const SEA_MARK_LINE_POINTS = 1.6;

/** Where one mark is: its longitude as a share of a whole turn (0 to 1), its latitude in radians, and its place in the list. */
export interface SeaMarkPlace {
  readonly turn: number;
  readonly lat: number;
  readonly index: number;
}

/** A mark's outline in screen points round its centre, x right and y down, and whether it is filled or stroked. */
export interface SeaMarkShape {
  /** Closed loops of `x, y` pairs. A stroked open line is drawn there and back, so its loop retraces it. */
  readonly loops: readonly (readonly number[])[];
  readonly fill: boolean;
}

/** What a world's marks are seeded by: its first coast, which a world never changes once built, so they never move. */
function seedOf(world: GlobeWorld): string {
  const coast = world.land[0] ?? [];
  const head = coast.slice(0, 8).map((value) => Math.round(value * 100));
  return `sea-marks|${world.siteCount}|${coast.length}|${head.join(',')}`;
}

/** The 46 places of a world's marks, always the same for the same world. */
export function seaMarkPlaces(world: GlobeWorld): readonly SeaMarkPlace[] {
  const random = seededRandom(seedOf(world));
  return Array.from({ length: SEA_MARK_COUNT }, (_, index) => ({
    turn: random(),
    lat: (random() - 0.5) * 2 * SEA_MARK_LATITUDE,
    index,
  }));
}

/** Points along a quadratic curve from `a` through control `c` to `b`, the end excluded. */
function curve(a: readonly [number, number], c: readonly [number, number], b: readonly [number, number]): number[] {
  const steps = 6;
  const out: number[] = [];
  for (let step = 0; step < steps; step++) {
    const t = step / steps;
    const u = 1 - t;
    out.push(u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]);
  }
  return out;
}

/** An open line drawn there and back, as a closed loop a stroke can follow. */
function thereAndBack(points: readonly number[]): number[] {
  const back: number[] = [];
  for (let at = points.length - 4; at >= 2; at -= 2) back.push(points[at]!, points[at + 1]!);
  return [...points, ...back];
}

/**
 * The outline of mark `index` for a sea detail, in screen points round its centre, the prototype's shapes (its y is down,
 * as here): a floe is a filled four-sided slab, a lava seam a zigzag, a crater a ring of radius 5, 7 or 9 by its place in
 * the list, a wave an S of two curves. Null for a gas giant's bands.
 */
export function seaMarkShape(detail: PlanetPalette['detail'], index: number): SeaMarkShape | null {
  switch (detail) {
    case 'floes':
      return { fill: true, loops: [[-8, -2, 2, -6, 9, 1, -1, 6]] };
    case 'lava':
      return { fill: false, loops: [thereAndBack([-10, 2, -3, -3, 3, 3, 10, -2])] };
    case 'craters': {
      const radius = 5 + (index % 3) * 2;
      const ring = Array.from({ length: 16 }, (_, at) => {
        const angle = (at / 16) * 2 * Math.PI;
        return [radius * Math.cos(angle), radius * Math.sin(angle)];
      }).flat();
      return { fill: false, loops: [ring] };
    }
    case 'waves':
      return {
        fill: false,
        loops: [thereAndBack([...curve([-9, 0], [-4.5, -5], [0, 0]), ...curve([0, 0], [4.5, 5], [9, 0]), 9, 0])],
      };
    case 'bands':
      return null;
  }
}
