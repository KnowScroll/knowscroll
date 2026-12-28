import type { MapBeat, MapPlace, MapStage } from '../language.js';
import type { Direction } from '../places.js';
import type { Between, Camera, MapFrame, MapSpot, MapState, PlacedWords } from './frame.js';
import { clamp, ease, fitLetters, mix, STAGE_MARGIN, STAGE_WIDTH, wordWidth } from './measure.js';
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

const NAME = { width: 128, size: 16, below: 27, thread: { size: 21, below: 34 } };
/** The size of a name's letters, half its width, and the middle it can have without leaving the picture. */
function letteringOf(name: string, thread: boolean) {
  const size = fitLetters(name, NAME.width, thread ? NAME.thread.size : NAME.size);
  const half = (wordWidth(name) * size) / 2;
  const inside = (x: number): number => clamp(x, STAGE_MARGIN + half, STAGE_WIDTH - STAGE_MARGIN - half);
  return { size, half, inside };
}

/** Puts the places by their directions, then pushes apart those that would cover each other. */
export function layPlaces(
  places: Readonly<Record<string, MapPlace>>,
  { thread, top = EDGE.top }: { readonly thread?: string; readonly top?: number } = {},
): ReadonlyMap<string, MapSpot> {
  const centre = Math.max(CENTRE.y, (top + EDGE.bottom) / 2);
  const spots = Object.entries(places).map(([id, place]) => {
    const [east, south] = COMPASS[place.where];
    const reach = place.far === true ? 1.45 : 1;
    const { half, inside } = letteringOf(place.name, id === thread);
    return { id, half, inside, x: CENTRE.x + east * NEAR.x * reach, y: centre + south * NEAR.y * reach };
  });
  for (let round = 0; round < 60; round += 1) {
    spots.forEach((spot, index) => {
      for (const other of spots.slice(index + 1)) {
        const dx = other.x - spot.x;
        const dy = other.y - spot.y;
        const betweenNames = Math.abs(other.inside(other.x) - spot.inside(spot.x)) - spot.half - other.half;
        const lackX = Math.max(APART.x - Math.abs(dx), BETWEEN_NAMES - betweenNames);
        const lackY = APART.y - Math.abs(dy);
        if (lackX <= 0 || lackY <= 0) continue;
        if (lackY <= lackX) {
          const push = (lackY / 2 + 0.5) * (dy < 0 ? -1 : 1);
          spot.y -= push;
          other.y += push;
        } else {
          const push = (lackX / 2 + 0.5) * (dx < 0 ? -1 : 1);
          spot.x -= push;
          other.x += push;
        }
      }
    });
    for (const spot of spots) {
      spot.x = clamp(spot.x, EDGE.left, EDGE.right);
      spot.y = clamp(spot.y, top, EDGE.bottom);
    }
  }
  return new Map(spots.map(({ id, x, y }) => [id, { x, y }]));
}

interface Moment {
  readonly beat: MapBeat;
  readonly shown: ReadonlySet<string>;
  readonly states: ReadonlyMap<string, MapState>;
  readonly camera: Camera;
}
export interface PreparedMap {
  readonly stage: MapStage;
  readonly thread: string;
  readonly spots: ReadonlyMap<string, MapSpot>;
  readonly villages: readonly MapSpot[];
  readonly moments: readonly Moment[];
}

/** One place alone is seen from nearer; the land stays larger than the picture. */
function cameraOn(shown: readonly MapSpot[]): Camera {
  const only = shown[0];
  if (shown.length !== 1 || only === undefined) return { x: STAGE_WIDTH / 2, y: -206, zoom: 1 };
  return { x: mix(STAGE_WIDTH / 2, only.x, 0.8), y: mix(-206, only.y, 0.8), zoom: 1.45 };
}

export function prepareMap(stage: MapStage, thread: string): PreparedMap {
  const numbered = stage.beats.some((beat) => beat.number !== undefined);
  const spots = layPlaces(stage.places, { thread, top: numbered ? TOP_UNDER_NUMBER : EDGE.top });
  const states = new Map<string, MapState>(
    Object.entries(stage.places).map(([id, place]) => [id, place.state ?? 'quiet']),
  );
  const moments = stage.beats.map((beat): Moment => {
    for (const [id, now] of Object.entries(beat.now ?? {})) states.set(id, now);
    const shown = beat.show.map((id) => spots.get(id)).filter((spot) => spot !== undefined);
    return { beat, shown: new Set(beat.show), states: new Map(states), camera: cameraOn(shown) };
  });
  const villages = layVillages(Math.max(...stage.beats.map((beat) => beat.villages ?? 0)), [...spots.values()]);
  return { stage, thread, spots, villages, moments };
}

function nameOf(place: MapPlace, spot: MapSpot, alpha: number, thread: boolean): PlacedWords {
  const { size, inside } = letteringOf(place.name, thread);
  return { text: place.name, x: inside(spot.x), y: spot.y + (thread ? NAME.thread.below : NAME.below), size, alpha };
}

export function mapAt(map: PreparedMap, position: number): MapFrame {
  const last = map.moments.length - 1;
  const inside = clamp(position, 0, last);
  const index = Math.min(Math.floor(inside), last);
  const before = map.moments[index];
  const after = map.moments[Math.min(index + 1, last)];
  if (before === undefined || after === undefined) throw new Error('a map without beats');
  const share = ease((inside - index - 0.18) / 0.64);
  const spotOf = (id: string): MapSpot => map.spots.get(id) ?? CENTRE;
  const places = Object.entries(map.stage.places).map(([id, place], order) => {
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
      scale: id === map.thread ? 1.35 : 1,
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
    camera: {
      x: mix(before.camera.x, after.camera.x, share),
      y: mix(before.camera.y, after.camera.y, share),
      zoom: Math.exp(mix(Math.log(before.camera.zoom), Math.log(after.camera.zoom), share)),
    },
    places: shown,
    names: shown.flatMap(({ id, alpha, thread }) => {
      const place = map.stage.places[id];
      return place === undefined ? [] : [nameOf(place, spotOf(id), alpha, thread)];
    }),
    joins: joinsOf(before, after, share, spotOf),
    travel: swap(before, after, share, ({ beat }, alpha) =>
      beat.travel === undefined
        ? null
        : { by: beat.travel.by, from: spotOf(beat.travel.from), to: spotOf(beat.travel.to), alpha },
    ),
    ring: swap(before, after, share, ({ beat }, alpha) =>
      beat.ring === undefined ? null : ringOf(beat.ring.text, spotOf(beat.ring.around), alpha),
    ),
    villages: map.villages.slice(0, Math.round(mix(before.beat.villages ?? 0, after.beat.villages ?? 0, share))),
    number: swap(before, after, share, (moment, alpha) => bigNumber(moment.beat.number, alpha)),
  };
}

const RING = { rx: 186, ry: 146 };
function ringOf(text: string, spot: MapSpot, alpha: number): MapFrame['ring'] {
  const size = fitLetters(text, 150, 15);
  return { ...spot, ...RING, alpha, words: { text, x: spot.x, y: Math.min(spot.y + RING.ry + 5, -12), size, alpha } };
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
