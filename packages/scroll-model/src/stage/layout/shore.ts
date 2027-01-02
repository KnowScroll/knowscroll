import type { MapPlace, MapStage } from '../language.js';
import { coastAt, isAcross, isInWater, OPPOSITE, OUTWARD, shoreline, SIDE_OF, type CoastSide } from './coast.js';
import type { Bay, MapSpot } from './frame.js';

type Land = MapStage['land'];

/** From the middle of a port to its water, in its own size: the houses stand dry. */
const TO_WATER: Readonly<Record<CoastSide, number>> = { north: 15, south: 14, east: 32, west: 32 };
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
    { x: 47, y: -12 },
    { x: 56, y: -1 },
    { x: 46, y: 10 },
  ],
  west: [
    { x: -47, y: -12 },
    { x: -56, y: -1 },
    { x: -46, y: 10 },
  ],
};

/** Half of a hull. */
const HULL = 7;

/** What the sea does for one place. */
export interface Shore {
  readonly ships: readonly MapSpot[];
  /** Nothing in the open sea, where a place has an island of its own. */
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

/** Half of what the houses of a place take, along the coast and out to the sea. */
function housesOf(side: CoastSide, { place, scale }: PlaceOnLand): { readonly along: number; readonly out: number } {
  const aside = place.as === 'city' || place.as === 'mills' ? 42 : 29;
  return isAcross(side) ? { along: aside * scale, out: 14 * scale } : { along: 14 * scale, out: (aside + 1) * scale };
}
const alongAndOut = (side: CoastSide, { x, y }: MapSpot): readonly [along: number, out: number] =>
  isAcross(side) ? [x, y] : [y, x];

/** How far the water stays from the middle of a place, and never more than its houses need. */
function groundOf(side: CoastSide, on: PlaceOnLand, bays: readonly Bay[]): number {
  const houses = housesOf(side, on);
  const [along, out] = alongAndOut(side, on.spot);
  const toWater = [-houses.along, 0, houses.along].map(
    (aside) => OUTWARD[side] * (coastAt(side, along + aside, bays) - out),
  );
  return Math.min(houses.out, ...toWater);
}
/** Both ends of a hull lie in the water. */
const isAfloat = (
  side: CoastSide,
  { spot, scale }: PlaceOnLand,
  ships: readonly MapSpot[],
  bays: readonly Bay[],
): boolean =>
  ships.every(({ x, y }) =>
    [-HULL, HULL].every((end) => isInWater(side, { x: spot.x + (x + end) * scale, y: spot.y + y * scale }, bays)),
  );

const isAtTheSea = ({ place }: PlaceOnLand): boolean => place.as === 'port' || place.as === 'lighthouse';
const shipsOf = ({ place, scale }: PlaceOnLand, side: CoastSide): Pick<Shore, 'ships' | 'nameLower'> =>
  place.as === 'port'
    ? { ships: SHIPS[side], nameLower: side === 'south' ? NAME_LOWER * scale : 0 }
    : { ships: [], nameLower: 0 };

/** A deep bay opens wide to the sea. Where that would take the ground of a neighbour it is narrower. */
const OPENS = [
  { least: 26, ofDepth: 0.5 },
  { least: 16, ofDepth: 0.25 },
] as const;
type Coming = Shore & { readonly bay: Bay };

/** The bays that would serve a place, the better first. */
function baysTo(side: CoastSide, spot: MapSpot, half: number, toWater: number): readonly Bay[] {
  const [along, out] = alongAndOut(side, spot);
  const line = out + OUTWARD[side] * toWater;
  const depth = Math.abs(line - shoreline(side, along));
  return OPENS.map(({ least, ofDepth }) => ({ along, half, back: least + ofDepth * depth, line }));
}
const shoresOfPort = (side: CoastSide, port: PlaceOnLand): readonly Coming[] =>
  baysTo(side, port.spot, (isAcross(side) ? 30 : 20) * port.scale, TO_WATER[side] * port.scale).map((bay) => ({
    ...shipsOf(port, side),
    bay,
  }));

/** Any other place stands where it is, and the land comes out to it where its houses would stand in the water. */
function shoresOfTown(side: CoastSide, town: PlaceOnLand, bays: readonly Bay[]): readonly Coming[] {
  const houses = housesOf(side, town);
  const ground = groundOf(side, town, bays);
  if (ground >= houses.out || ground < -houses.out) return [];
  return baysTo(side, town.spot, houses.along, houses.out).map((bay) => ({ ships: [], nameLower: 0, bay }));
}

/**
 * The sea comes to every port, wherever its direction puts it: nothing on the map has to move for it. It cannot come where it would take the ground
 * of another place, or the water of another port, or when the port lies on the far side of its land. Such a port has no ships, because they would
 * lie on dry ground. The port that the story is about comes first.
 */
export function shoresOf(land: Land, places: readonly PlaceOnLand[]): ReadonlyMap<string, Shore> {
  const ports = places.filter(isAtTheSea).toSorted((one, other) => other.scale - one.scale);
  // In the open sea a port has an island of its own, and its ships lie at the near side of it.
  if (land === 'open-sea') return new Map(ports.map((port) => [port.id, { ...shipsOf(port, 'south'), bay: null }]));
  const side = SIDE_OF[land];
  const shores = new Map<string, Shore>();
  if (side === null) return shores;
  let bays: readonly Bay[] = [];
  const give = (to: PlaceOnLand, better: readonly Coming[]): void => {
    const others = places.filter(({ id }) => id !== to.id);
    const shore = better.find(({ bay }) => {
      const after = [...bays, bay];
      return others.every(
        (other) =>
          groundOf(side, other, after) >= groundOf(side, other, bays) &&
          isAfloat(side, other, shores.get(other.id)?.ships ?? [], after),
      );
    });
    if (shore === undefined) return;
    shores.set(to.id, shore);
    bays = [...bays, shore.bay];
  };
  for (const port of ports) if (!port.place.where.includes(OPPOSITE[side])) give(port, shoresOfPort(side, port));
  for (const town of places) if (!shores.has(town.id)) give(town, shoresOfTown(side, town, bays));
  return shores;
}
