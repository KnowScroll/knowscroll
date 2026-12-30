import type { MapStage } from '../language.js';
import type { MapSpot, SeaSide } from './frame.js';
import { STAGE_WIDTH } from './measure.js';

type Land = MapStage['land'];

/** Where the coast of each land runs, and how far it wanders around that line. */
export const COAST = { west: 74, east: STAGE_WIDTH - 74, north: -290, south: -78 } as const;
export const wander = (along: number): number =>
  9 * Math.sin(along * 0.031) + 6 * Math.sin(along * 0.083 + 2) + 3 * Math.sin(along * 0.21);
/** The houses stand on dry ground, this far from the water. */
const ON_LAND = 11;

/** The spot at the coast that lies nearest, and the side of the sea there. Nothing where the land has no coast of its own. */
export function shoreNear(land: Land, { x, y }: MapSpot): { readonly spot: MapSpot; readonly sea: SeaSide } | null {
  switch (land) {
    case 'coast-north':
      return { spot: { x, y: COAST.north + wander(x) + ON_LAND }, sea: 'north' };
    case 'coast-south':
      return { spot: { x, y: COAST.south + wander(x) - ON_LAND }, sea: 'south' };
    case 'coast-west':
      return { spot: { x: COAST.west + wander(y) + ON_LAND, y }, sea: 'west' };
    case 'coast-east':
      return { spot: { x: COAST.east + wander(y) - ON_LAND, y }, sea: 'east' };
    case 'inland':
    case 'island':
    case 'open-sea':
      return null;
  }
}

/** Three ships beside a port, seen from its middle, when the water begins where the houses end. */
const SHIPS: Readonly<Record<SeaSide, readonly MapSpot[]>> = {
  south: [
    { x: -20, y: 12 },
    { x: -4, y: 15 },
    { x: 14, y: 13 },
  ],
  north: [
    { x: -20, y: -22 },
    { x: -3, y: -26 },
    { x: 15, y: -23 },
  ],
  east: [
    { x: 38, y: -8 },
    { x: 46, y: 3 },
    { x: 37, y: 14 },
  ],
  west: [
    { x: -38, y: -8 },
    { x: -46, y: 3 },
    { x: -37, y: 14 },
  ],
};
/** Half a ship, and a little water around it. */
const AFLOAT = { x: 9, y: 5 };

/** Where the ships of a port lie, seen from its middle and in its own size. The coast wanders, so each of them goes as far out as it has to. */
export function shipsOf(land: Land, port: MapSpot, scale: number): readonly MapSpot[] {
  const shore = shoreNear(land, port);
  if (shore === null || Math.hypot(shore.spot.x - port.x, shore.spot.y - port.y) > 1) return SHIPS.south;
  const { sea } = shore;
  const axis = sea === 'north' || sea === 'south' ? 'y' : 'x';
  const outward = sea === 'north' || sea === 'west' ? -1 : 1;
  return SHIPS[sea].map((ship) => {
    const beside = shoreNear(land, { x: port.x + ship.x * scale, y: port.y + ship.y * scale })?.spot ?? port;
    const water = (beside[axis] - port[axis]) / scale + outward * (ON_LAND / scale + AFLOAT[axis]);
    return { ...ship, [axis]: outward * Math.max(outward * ship[axis], outward * water) };
  });
}
