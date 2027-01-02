import type { MapPlace } from '../language.js';
import type { Direction } from '../places.js';
import type { MapSpot } from './frame.js';
import { clamp, fitLetters, STAGE_MARGIN, STAGE_WIDTH, wordWidth } from './measure.js';

export const CENTRE: MapSpot = { x: STAGE_WIDTH / 2, y: -186 };
const NEAR = { x: 112, y: 88 };
/** Two places stay at least this far apart, or further when their names are long, so that neither town nor name covers the other. */
const APART = { x: 88, y: 64 };
const BETWEEN_NAMES = 12;
interface Edges {
  readonly top: number;
  readonly bottom: number;
}
export const EDGE = { left: 56, right: STAGE_WIDTH - 56, top: -318, bottom: -44 };
const COMPASS: Readonly<Record<Direction, readonly [number, number]>> = {
  middle: [0, 0],
  north: [0, -1],
  'north-east': [0.86, -0.72],
  east: [1, 0],
  'south-east': [0.86, 0.72],
  south: [0, 1],
  'south-west': [-0.86, 0.72],
  west: [-1, 0],
  'north-west': [-0.86, -0.72],
};

/** The place the story is about is larger than the others. */
export const THREAD_SCALE = 1.35;
export const NAME = { width: 128, size: 16, below: 27, thread: { size: 21, below: 34 } };
/** The size of a name's letters, half its width, and the middle it can have without leaving the picture. */
export function letteringOf(name: string, thread: boolean) {
  const size = fitLetters(name, NAME.width, thread ? NAME.thread.size : NAME.size);
  const half = (wordWidth(name) * size) / 2;
  const inside = (x: number): number => clamp(x, STAGE_MARGIN + half, STAGE_WIDTH - STAGE_MARGIN - half);
  return { size, half, inside };
}

interface Laid extends MapSpot {
  readonly id: string;
  readonly half: number;
  readonly inside: (x: number) => number;
}
type Moving = { -readonly [Key in keyof Laid]: Laid[Key] };

/** How much two places lack to stand clear of each other, sideways and up; they do when either is not above zero. */
function lackBetween(one: Laid, other: Laid): { readonly x: number; readonly y: number } {
  const betweenNames = Math.abs(other.inside(other.x) - one.inside(one.x)) - one.half - other.half;
  return {
    x: Math.max(APART.x - Math.abs(other.x - one.x), BETWEEN_NAMES - betweenNames),
    y: APART.y - Math.abs(other.y - one.y),
  };
}
const isClear = (spots: readonly Laid[]): boolean =>
  spots.every((spot, index) =>
    spots.slice(index + 1).every((other) => {
      const lack = lackBetween(spot, other);
      return lack.x <= 1 || lack.y <= 1;
    }),
  );

/** Pushes two places apart the shorter way, each by half. */
function pushApart(one: Moving, other: Moving): void {
  const lack = lackBetween(one, other);
  if (lack.x <= 0 || lack.y <= 0) return;
  const axis = lack.y <= lack.x ? 'y' : 'x';
  const push = (lack[axis] / 2 + 0.5) * (other[axis] < one[axis] ? -1 : 1);
  one[axis] -= push;
  other[axis] += push;
}

/** Many places on one side can block each other. Then they stand two by two: north above south, west beside east. */
function inRows(spots: readonly Laid[], { top, bottom }: Edges): readonly Laid[] {
  const fromNorth = spots.toSorted((one, other) => one.y - other.y);
  const rows = Math.ceil(spots.length / 2);
  const between = rows === 1 ? 0 : (bottom - top) / (rows - 1);
  return Array.from({ length: rows }, (_, row) => {
    const y = top + row * between;
    const [west, east] = fromNorth.slice(row * 2, row * 2 + 2).toSorted((one, other) => one.x - other.x);
    if (west === undefined) return [];
    return east === undefined
      ? [{ ...west, y }]
      : [
          { ...west, x: CENTRE.x - NEAR.x, y },
          { ...east, x: CENTRE.x + NEAR.x, y },
        ];
  }).flat();
}

/** Puts the places by their directions, then pushes apart those that would cover each other. */
export function layPlaces(
  places: Readonly<Record<string, MapPlace>>,
  { thread, top = EDGE.top, bottom = EDGE.bottom }: { readonly thread?: string } & Partial<Edges> = {},
): ReadonlyMap<string, MapSpot> {
  const centre = Math.max(CENTRE.y, (top + bottom) / 2);
  const near = Math.min(NEAR.y, (bottom - top) / 2);
  const spots = Object.entries(places).map(([id, place]): Moving => {
    const [east, south] = COMPASS[place.where];
    const reach = place.far === true ? 1.45 : 1;
    const { half, inside } = letteringOf(place.name, id === thread);
    return { id, half, inside, x: CENTRE.x + east * NEAR.x * reach, y: centre + south * near * reach };
  });
  for (let round = 0; round < 60 && !isClear(spots); round += 1) {
    spots.forEach((spot, index) => {
      for (const other of spots.slice(index + 1)) pushApart(spot, other);
    });
    for (const spot of spots) {
      spot.x = clamp(spot.x, EDGE.left, EDGE.right);
      spot.y = clamp(spot.y, top, bottom);
    }
  }
  const laid = isClear(spots) ? spots : inRows(spots, { top, bottom });
  return new Map(laid.map(({ id, x, y }) => [id, { x, y }]));
}
