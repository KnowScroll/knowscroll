import type { MapStage } from '../language.js';
import type { Bay, MapSpot } from './frame.js';
import { ease, mix, STAGE_WIDTH } from './measure.js';

type Land = MapStage['land'];
export type CoastSide = 'north' | 'east' | 'south' | 'west';

/** The side on which the sea of a land lies. Around an island it is everywhere, and the open sea has no coast. */
export const SIDE_OF: Readonly<Record<Land, CoastSide | null>> = {
  inland: null,
  'coast-north': 'north',
  'coast-east': 'east',
  'coast-south': 'south',
  'coast-west': 'west',
  island: null,
  'open-sea': null,
};
export const OPPOSITE: Readonly<Record<CoastSide, CoastSide>> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
};
/** Which way the sea lies from its coast: up and to the left are less. */
export const OUTWARD: Readonly<Record<CoastSide, 1 | -1>> = { north: -1, south: 1, east: 1, west: -1 };
export const isAcross = (side: CoastSide): boolean => side === 'north' || side === 'south';

export const ISLAND = { x: STAGE_WIDTH / 2, y: -190, rx: 158, ry: 122 };
const LINE = { west: 74, east: STAGE_WIDTH - 74, north: -290, south: -78 };
/** The coast wanders by this much around its line. */
const wander = (along: number): number =>
  9 * Math.sin(along * 0.031) + 6 * Math.sin(along * 0.083 + 2) + 3 * Math.sin(along * 0.21);

/** Inside a bay the coast wanders a little too, and only away from the houses. */
const wanderInBay = (along: number): number => 0.16 * (wander(along) + 18);
/** Where the coast would run if there were no bay. */
export const shoreline = (side: CoastSide, along: number): number => LINE[side] + wander(along);

/** Where the coast runs at this place along it: how far down on a north or south coast, how far across on the others. */
export const coastAt = (side: CoastSide, along: number, bays: readonly Bay[]): number =>
  bays.reduce(
    (line, bay) =>
      mix(
        line,
        bay.line + OUTWARD[side] * wanderInBay(along),
        ease((bay.half + bay.back - Math.abs(along - bay.along)) / bay.back),
      ),
    shoreline(side, along),
  );

/** The coast of a land between two edges of what is painted, as the spots of a line. Nothing where it has none. */
export function coastOf(
  land: Land,
  bays: readonly Bay[],
  painted: { readonly across: readonly number[]; readonly down: readonly number[] },
): readonly MapSpot[] | null {
  const side = SIDE_OF[land];
  if (side === null) return null;
  const corners = bays.flatMap((bay) =>
    [
      ...[0, 0.35, 0.7].map((share) => share * bay.half),
      ...[0, 0.15, 0.3, 0.5, 0.7, 0.85, 1].map((share) => bay.half + share * bay.back),
    ].flatMap((far) => [bay.along - far, bay.along + far]),
  );
  return [...(isAcross(side) ? painted.across : painted.down), ...corners]
    .toSorted((one, other) => one - other)
    .map((along) =>
      isAcross(side) ? { x: along, y: coastAt(side, along, bays) } : { x: coastAt(side, along, bays), y: along },
    );
}

/** Whether a spot lies past the line of the coast. */
export const isInWater = (side: CoastSide, { x, y }: MapSpot, bays: readonly Bay[]): boolean =>
  isAcross(side) ? OUTWARD[side] * (y - coastAt(side, x, bays)) > 0 : OUTWARD[side] * (x - coastAt(side, y, bays)) > 0;

/** Whether a spot lies on dry land, with a little ground around it. */
export function isDry(land: Land, { x, y }: MapSpot, bays: readonly Bay[]): boolean {
  switch (land) {
    case 'inland':
      return true;
    case 'open-sea':
      return false;
    case 'island':
      return Math.hypot((x - ISLAND.x) / ISLAND.rx, (y - ISLAND.y) / ISLAND.ry) < 0.92;
    case 'coast-west':
      return x > coastAt('west', y, bays) + 8;
    case 'coast-east':
      return x < coastAt('east', y, bays) - 8;
    case 'coast-north':
      return y > coastAt('north', x, bays) + 10;
    case 'coast-south':
      return y < coastAt('south', x, bays) - 10;
  }
}
