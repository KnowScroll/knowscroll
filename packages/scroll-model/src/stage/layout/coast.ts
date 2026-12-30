import type { MapPlace, MapStage } from '../language.js';
import type { Bay, MapSpot } from './frame.js';
import { ease, mix, STAGE_WIDTH } from './measure.js';

type Land = MapStage['land'];
type CoastSide = 'north' | 'east' | 'south' | 'west';

/** The side on which the sea of a land lies. Around an island it is everywhere, and the open sea has no coast. */
const SIDE_OF: Readonly<Record<Land, CoastSide | null>> = {
  inland: null,
  'coast-north': 'north',
  'coast-east': 'east',
  'coast-south': 'south',
  'coast-west': 'west',
  island: null,
  'open-sea': null,
};
const OPPOSITE: Readonly<Record<CoastSide, CoastSide>> = { north: 'south', south: 'north', east: 'west', west: 'east' };
/** Which way the sea lies from its coast: up and to the left are less. */
const OUTWARD: Readonly<Record<CoastSide, 1 | -1>> = { north: -1, south: 1, east: 1, west: -1 };
const isAcross = (side: CoastSide): boolean => side === 'north' || side === 'south';

export const ISLAND = { x: STAGE_WIDTH / 2, y: -190, rx: 158, ry: 122 };
const LINE = { west: 74, east: STAGE_WIDTH - 74, north: -290, south: -78 };
/** The coast wanders by this much around its line. */
const wander = (along: number): number =>
  9 * Math.sin(along * 0.031) + 6 * Math.sin(along * 0.083 + 2) + 3 * Math.sin(along * 0.21);

/** A deep bay opens wider to the sea. */
const goesBack = (depth: number): number => 18 + 0.3 * Math.abs(depth);
const withoutBays = (side: CoastSide, along: number): number => LINE[side] + wander(along);
const backOf = (side: CoastSide, bay: Bay): number => goesBack(bay.line - withoutBays(side, bay.along));

/** Where the coast runs at this place along it: how far down on a north or south coast, how far across on the others. */
export function coastAt(side: CoastSide, along: number, bays: readonly Bay[]): number {
  return bays.reduce(
    (line, bay) => {
      const back = backOf(side, bay);
      return mix(line, bay.line, ease((bay.half + back - Math.abs(along - bay.along)) / back));
    },
    withoutBays(side, along),
  );
}

/** The coast of a land between two edges of what is painted, as the spots of a line. Nothing where it has none. */
export function coastOf(
  land: Land,
  bays: readonly Bay[],
  painted: { readonly across: readonly number[]; readonly down: readonly number[] },
): readonly MapSpot[] | null {
  const side = SIDE_OF[land];
  if (side === null) return null;
  const corners = bays.flatMap((bay) =>
    [0, 0.2, 0.4, 0.6, 0.8, 1].flatMap((share) => {
      const far = bay.half + share * backOf(side, bay);
      return [bay.along - far, bay.along + far];
    }),
  );
  return [...(isAcross(side) ? painted.across : painted.down), ...corners]
    .toSorted((one, other) => one - other)
    .map((along) =>
      isAcross(side) ? { x: along, y: coastAt(side, along, bays) } : { x: coastAt(side, along, bays), y: along },
    );
}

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

/** From the middle of a port to its water, in its own size: the houses stand dry. */
const TO_WATER: Readonly<Record<CoastSide, number>> = { north: 15, south: 14, east: 32, west: 32 };
/** Half of what the houses of a place take, along the coast and out to the sea. */
const HOUSES = { across: { along: 29, out: 14 }, down: { along: 14, out: 30 } };
/** The ships of a port lie in its water, clear of the houses. */
const SHIPS: Readonly<Record<CoastSide, readonly MapSpot[]>> = {
  north: [
    { x: -20, y: -26 },
    { x: -3, y: -30 },
    { x: 15, y: -27 },
  ],
  south: [
    { x: -20, y: 21 },
    { x: -4, y: 25 },
    { x: 14, y: 22 },
  ],
  east: [
    { x: 44, y: -12 },
    { x: 53, y: -1 },
    { x: 43, y: 10 },
  ],
  west: [
    { x: -44, y: -12 },
    { x: -53, y: -1 },
    { x: -43, y: 10 },
  ],
};
/** In the open sea a port has an island of its own, and its ships lie at the near side of it. */
const AT_ITS_ISLAND: readonly MapSpot[] = [
  { x: -20, y: 12 },
  { x: -4, y: 15 },
  { x: 14, y: 13 },
];

export interface Harbour {
  readonly ships: readonly MapSpot[];
  /** Nothing in the open sea. */
  readonly bay: Bay | null;
  /** The name of a place stands under its houses. Where the ships lie there, it stands so much lower. */
  readonly nameLower: number;
}
const NAME_LOWER = 17;

export interface PlaceOnLand {
  readonly id: string;
  readonly place: MapPlace;
  readonly spot: MapSpot;
  readonly scale: number;
}

/** Nobody sees so narrow a strip of ground go. */
const NOT_SEEN = 2;
/** How far the water stays from the middle of a place, and never more than its houses need. */
function groundOf(side: CoastSide, { spot, scale }: PlaceOnLand, bays: readonly Bay[]): number {
  const houses = isAcross(side) ? HOUSES.across : HOUSES.down;
  const [along, out] = isAcross(side) ? [spot.x, spot.y] : [spot.y, spot.x];
  const toWater = [-houses.along, 0, houses.along].map(
    (aside) => OUTWARD[side] * (coastAt(side, along + aside * scale, bays) - out),
  );
  return Math.min(houses.out * scale, ...toWater);
}
const isAfloat = (land: Land, { spot, scale }: PlaceOnLand, ships: readonly MapSpot[], bays: readonly Bay[]): boolean =>
  ships.every(({ x, y }) => !isDry(land, { x: spot.x + x * scale, y: spot.y + y * scale }, bays));

function harbourAt(side: CoastSide, { place, spot, scale }: PlaceOnLand): Harbour & { readonly bay: Bay } {
  const [along, out] = isAcross(side) ? [spot.x, spot.y] : [spot.y, spot.x];
  return {
    ships: place.as === 'port' ? SHIPS[side] : [],
    bay: {
      along,
      half: (isAcross(side) ? 30 : 20) * scale,
      line: out + OUTWARD[side] * TO_WATER[side] * scale,
    },
    nameLower: side === 'south' && place.as === 'port' ? NAME_LOWER * scale : 0,
  };
}

/**
 * The sea comes to every port, wherever its direction puts it: nothing on the map has to move for it. It cannot come where it would take the ground
 * of another place, or the water of another port, or when the port lies on the far side of its land. Such a port has no ships, because they would
 * lie on dry ground.
 */
export function harboursOf(land: Land, places: readonly PlaceOnLand[]): ReadonlyMap<string, Harbour> {
  const harbours = new Map<string, Harbour>();
  const side = SIDE_OF[land];
  let bays: readonly Bay[] = [];
  for (const port of places) {
    const { as, where } = port.place;
    if (as !== 'port' && as !== 'lighthouse') continue;
    if (land === 'open-sea')
      harbours.set(port.id, { ships: as === 'port' ? AT_ITS_ISLAND : [], bay: null, nameLower: 0 });
    if (side === null || where.includes(OPPOSITE[side])) continue;
    const harbour = harbourAt(side, port);
    const after = [...bays, harbour.bay];
    const others = places.filter(({ id }) => id !== port.id);
    const leavesGround = others.every(
      (other) => groundOf(side, other, after) >= groundOf(side, other, bays) - NOT_SEEN,
    );
    const leavesWater = others.every((other) => isAfloat(land, other, harbours.get(other.id)?.ships ?? [], after));
    if (!leavesGround || !leavesWater) continue;
    harbours.set(port.id, harbour);
    bays = after;
  }
  return harbours;
}
