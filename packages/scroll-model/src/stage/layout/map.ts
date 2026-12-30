import type { Bounds } from '../drawing.js';
import type { MapBeat, MapPlace, MapStage } from '../language.js';
import type { Direction } from '../places.js';
import type { Between, Camera, MapFrame, MapSpot, MapState, PlacedWords, SeaSide } from './frame.js';
import { clamp, ease, fitLetters, mix, STAGE_MARGIN, STAGE_WIDTH, wordWidth } from './measure.js';
import { cameraOnPlaces, cameraUnderTitle } from './map-camera.js';
import { ringOf } from './map-ring.js';
import { shipsOf, shoreNear } from './shore.js';
import { layVillages } from './villages.js';
import { bigNumber, swap } from './words.js';

const CENTRE: MapSpot = { x: STAGE_WIDTH / 2, y: -186 };
const NEAR = { x: 112, y: 88 };
/** Two places stay at least this far apart, or further when their names are long, so that neither town nor name covers the other. */
const APART = { x: 88, y: 64 };
const BETWEEN_NAMES = 12;
const EDGE = { left: 56, right: STAGE_WIDTH - 56, top: -318, bottom: -44 };
/** A big number takes the top of the picture; every place then lies below it. */
const TOP_UNDER_NUMBER = -226;

const topUnder = ({ number }: MapBeat): number => (number === undefined ? EDGE.top : TOP_UNDER_NUMBER);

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
const THREAD_SCALE = 1.35;
const NAME = { width: 128, size: 16, below: 27, thread: { size: 21, below: 34 } };
/** The size of a name's letters, half its width, and the middle it can have without leaving the picture. */
function letteringOf(name: string, thread: boolean) {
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
function inRows(spots: readonly Laid[], top: number): readonly Laid[] {
  const fromNorth = spots.toSorted((one, other) => one.y - other.y);
  const rows = Math.ceil(spots.length / 2);
  const between = rows === 1 ? 0 : (EDGE.bottom - top) / (rows - 1);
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

const OPPOSITE: Readonly<Record<SeaSide, SeaSide>> = { north: 'south', south: 'north', east: 'west', west: 'east' };
const AT_THE_SEA: ReadonlySet<MapPlace['as']> = new Set(['port', 'lighthouse']);
/**
 * A port in the middle of dry land would be false, so it goes to the coast. It stays where its direction puts it when that says it lies away from
 * the sea, or when it would cover another place there.
 */
function toTheShore(
  spots: readonly Laid[],
  places: Readonly<Record<string, MapPlace>>,
  { land, top }: { readonly land: MapStage['land']; readonly top: number },
): readonly Laid[] {
  return spots.reduce<readonly Laid[]>((laid, spot) => {
    const [place, shore] = [places[spot.id], shoreNear(land, spot)];
    if (place === undefined || shore === null || !AT_THE_SEA.has(place.as)) return laid;
    if (place.where.includes(OPPOSITE[shore.sea]) || shore.spot.y < top) return laid;
    const moved = laid.map((each) => (each.id === spot.id ? { ...each, ...shore.spot } : each));
    return isClear(moved) ? moved : laid;
  }, spots);
}

/** Puts the places by their directions, then pushes apart those that would cover each other. */
export function layPlaces(
  places: Readonly<Record<string, MapPlace>>,
  {
    thread,
    top = EDGE.top,
    land = 'inland',
  }: { readonly thread?: string; readonly top?: number; readonly land?: MapStage['land'] } = {},
): ReadonlyMap<string, MapSpot> {
  const centre = Math.max(CENTRE.y, (top + EDGE.bottom) / 2);
  const spots = Object.entries(places).map(([id, place]): Moving => {
    const [east, south] = COMPASS[place.where];
    const reach = place.far === true ? 1.45 : 1;
    const { half, inside } = letteringOf(place.name, id === thread);
    return { id, half, inside, x: CENTRE.x + east * NEAR.x * reach, y: centre + south * NEAR.y * reach };
  });
  for (let round = 0; round < 60 && !isClear(spots); round += 1) {
    spots.forEach((spot, index) => {
      for (const other of spots.slice(index + 1)) pushApart(spot, other);
    });
    for (const spot of spots) {
      spot.x = clamp(spot.x, EDGE.left, EDGE.right);
      spot.y = clamp(spot.y, top, EDGE.bottom);
    }
  }
  const laid = toTheShore(isClear(spots) ? spots : inRows(spots, top), places, { land, top });
  return new Map(laid.map(({ id, x, y }) => [id, { x, y }]));
}

interface Moment {
  readonly beat: MapBeat;
  readonly shown: ReadonlySet<string>;
  readonly states: ReadonlyMap<string, MapState>;
  /** What its places take of the land. */
  readonly rooms: readonly Bounds[];
  readonly camera: Camera;
}
export interface PreparedMap {
  readonly stage: MapStage;
  readonly thread: string;
  readonly spots: ReadonlyMap<string, MapSpot>;
  readonly villages: readonly MapSpot[];
  readonly moments: readonly Moment[];
}

/** What a place takes of the picture: its houses, and the name under them. */
const HOUSES = { aside: 34, above: 48 };
function roomOfPlace(place: MapPlace, spot: MapSpot, thread: boolean): Bounds {
  const { half, inside } = letteringOf(place.name, thread);
  const times = thread ? THREAD_SCALE : 1;
  const middle = inside(spot.x);
  return {
    left: Math.min(spot.x - HOUSES.aside * times, middle - half),
    right: Math.max(spot.x + HOUSES.aside * times, middle + half),
    top: spot.y - HOUSES.above * times,
    bottom: spot.y + (thread ? NAME.thread.below : NAME.below) + 6,
  };
}

export function prepareMap(stage: MapStage, thread: string): PreparedMap {
  const numbered = stage.beats.some((beat) => beat.number !== undefined);
  const spots = layPlaces(stage.places, { thread, top: numbered ? TOP_UNDER_NUMBER : EDGE.top, land: stage.land });
  const states = new Map<string, MapState>(
    Object.entries(stage.places).map(([id, place]) => [id, place.state ?? 'quiet']),
  );
  const moments = stage.beats.map((beat): Moment => {
    for (const [id, now] of Object.entries(beat.now ?? {})) states.set(id, now);
    const rooms = beat.show.flatMap((id) => {
      const [place, spot] = [stage.places[id], spots.get(id)];
      return place === undefined || spot === undefined ? [] : [roomOfPlace(place, spot, id === thread)];
    });
    return { beat, shown: new Set(beat.show), states: new Map(states), rooms, camera: cameraOnPlaces(beat, rooms) };
  });
  const villages = layVillages(Math.max(...stage.beats.map((beat) => beat.villages ?? 0)), [...spots.values()]);
  return { stage, thread, spots, villages, moments };
}

function nameOf(place: MapPlace, spot: MapSpot, alpha: number, thread: boolean): PlacedWords {
  const { size, inside } = letteringOf(place.name, thread);
  return { text: place.name, x: inside(spot.x), y: spot.y + (thread ? NAME.thread.below : NAME.below), size, alpha };
}

const cameraBetween = (before: Camera, after: Camera, share: number): Camera => ({
  x: mix(before.x, after.x, share),
  y: mix(before.y, after.y, share),
  zoom: Math.exp(mix(Math.log(before.zoom), Math.log(after.zoom), share)),
});

/** `titled` is 1 while the title of a cover stands over it, and 0 when the title has gone. */
export function mapAt(map: PreparedMap, position: number, titled = 0): MapFrame {
  const last = map.moments.length - 1;
  const inside = clamp(position, 0, last);
  const index = Math.min(Math.floor(inside), last);
  const before = map.moments[index];
  const after = map.moments[Math.min(index + 1, last)];
  if (before === undefined || after === undefined) throw new Error('a map without beats');
  const share = ease((inside - index - 0.18) / 0.64);
  const spotOf = (id: string): MapSpot => map.spots.get(id) ?? CENTRE;
  const namesOf = (ids: readonly string[], alpha = 1): readonly PlacedWords[] =>
    ids.flatMap((id) => {
      const place = map.stage.places[id];
      return place === undefined ? [] : [nameOf(place, spotOf(id), alpha, id === map.thread)];
    });
  const places = Object.entries(map.stage.places).map(([id, place], order) => {
    const scale = id === map.thread ? THREAD_SCALE : 1;
    const state: Between<MapState> = {
      from: before.states.get(id) ?? 'quiet',
      to: after.states.get(id) ?? 'quiet',
      share,
    };
    return {
      id,
      as: place.as,
      ...spotOf(id),
      alpha: mix(before.shown.has(id) ? 1 : 0, after.shown.has(id) ? 1 : 0, share),
      scale,
      ships: place.as === 'port' ? shipsOf(map.stage.land, spotOf(id), scale) : [],
      state,
      thread: id === map.thread,
      seed: order + 1,
    };
  });
  const shown = places.filter((place) => place.alpha > 0.01);
  return {
    kind: 'map',
    land: map.stage.land,
    light: map.stage.light,
    titled,
    // The title has gone before the second paragraph comes, so only the places of the first have to stand under it.
    camera: cameraUnderTitle(cameraBetween(before.camera, after.camera, share), before.rooms, titled),
    places: shown,
    names: shown.flatMap(({ id, alpha }) => namesOf([id], alpha)),
    joins: joinsOf(before, after, share, spotOf),
    travel: swap(before, after, share, ({ beat }, alpha) =>
      beat.travel === undefined
        ? null
        : { by: beat.travel.by, from: spotOf(beat.travel.from), to: spotOf(beat.travel.to), alpha },
    ),
    ring: swap(before, after, share, ({ beat, rooms }, alpha) =>
      beat.ring === undefined
        ? null
        : ringOf(
            beat.ring.text,
            spotOf(beat.ring.around),
            { rooms, names: namesOf(beat.show), top: topUnder(beat) },
            alpha,
          ),
    ),
    villages: map.villages.slice(0, Math.round(mix(before.beat.villages ?? 0, after.beat.villages ?? 0, share))),
    number: swap(before, after, share, (moment, alpha) => bigNumber(moment.beat.number, alpha)),
  };
}

function joinsOf(before: Moment, after: Moment, share: number, spotOf: (id: string) => MapSpot): MapFrame['joins'] {
  const keyed = (moment: Moment) => new Map((moment.beat.joins ?? []).map((join) => [join.join('>'), join]));
  const from = keyed(before);
  const to = keyed(after);
  return [...new Map([...from, ...to])].map(([key, [start, end]]) => ({
    key,
    from: spotOf(start),
    to: spotOf(end),
    drawn: mix(from.has(key) ? 1 : 0, to.has(key) ? 1 : 0, share),
  }));
}
