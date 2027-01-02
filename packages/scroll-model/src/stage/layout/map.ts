import type { Bounds } from '../drawing.js';
import type { MapBeat, MapPlace, MapStage } from '../language.js';
import type { Bay, Camera, MapFrame, MapSpot, MapState, MapTraveller, MapWay, PlacedWords } from './frame.js';
import { clamp, ease, mix } from './measure.js';
import { isDry } from './coast.js';
import { cameraOnPlaces, cameraUnderTitle, highestOf } from './map-camera.js';
import { CENTRE, EDGE, layPlaces, letteringOf, NAME, THREAD_SCALE } from './lay-places.js';
import { ringOf } from './map-ring.js';
import { shoresOf, type PlaceOnLand, type Shore } from './shore.js';
import { layVillages } from './villages.js';
import { wayOfJoin, wayOfJourney } from './way.js';
import { bigNumber, swap } from './words.js';

/** A big number takes the top of the picture; every place then lies below it, and so do ships that lie north of their port. */
const TOP_UNDER_NUMBER = -226;
const TOP_UNDER_SHIPS = -174;
/** Pushed down by a number, a place in the south would end in the sea that lies there. */
const BOTTOM_AT_SOUTH_COAST = -96;
function edgesOf({ land, places, beats }: MapStage): { readonly top: number; readonly bottom: number } {
  if (beats.every(({ number }) => number === undefined)) return EDGE;
  const hasShipsAbove = land === 'coast-north' && Object.values(places).some(({ as }) => as === 'port');
  return {
    top: hasShipsAbove ? TOP_UNDER_SHIPS : TOP_UNDER_NUMBER,
    bottom: land === 'coast-south' ? BOTTOM_AT_SOUTH_COAST : EDGE.bottom,
  };
}

const topUnder = ({ number }: MapBeat): number => (number === undefined ? EDGE.top : TOP_UNDER_NUMBER);

interface Moment {
  readonly beat: MapBeat;
  readonly shown: ReadonlySet<string>;
  readonly states: ReadonlyMap<string, MapState>;
  /** What its places take of the land. */
  readonly rooms: readonly Bounds[];
  readonly camera: Camera;
  readonly journey: { readonly by: MapTraveller; readonly way: MapWay } | null;
  readonly joins: ReadonlyMap<string, MapWay>;
}
export interface PreparedMap {
  readonly stage: MapStage;
  readonly thread: string;
  readonly spots: ReadonlyMap<string, MapSpot>;
  readonly shores: ReadonlyMap<string, Shore>;
  readonly bays: readonly Bay[];
  readonly villages: readonly MapSpot[];
  readonly moments: readonly Moment[];
}

const scaleOf = (thread: boolean): number => (thread ? THREAD_SCALE : 1);
const nameBelow = (thread: boolean, shore: Shore | undefined): number =>
  (thread ? NAME.thread.below : NAME.below) + (shore?.nameLower ?? 0);

/** What a place takes of the picture: its houses, the name under them, and its ships. */
const HOUSES = { aside: 34, above: 48 };
const WIDE = 52;
const SHIP = { aside: 9, above: 26 };
function roomOfPlace(place: MapPlace, spot: MapSpot, thread: boolean, shore: Shore | undefined): Bounds {
  const { half, inside } = letteringOf(place.name, thread);
  const times = scaleOf(thread);
  const middle = inside(spot.x);
  const ships = shore?.ships ?? [];
  const houses = place.as === 'city' || place.as === 'mills' ? WIDE : HOUSES.aside;
  const aside = ships.map(({ x }) => x);
  return {
    left: Math.min(spot.x + Math.min(-houses, ...aside.map((x) => x - SHIP.aside)) * times, middle - half),
    right: Math.max(spot.x + Math.max(houses, ...aside.map((x) => x + SHIP.aside)) * times, middle + half),
    top: spot.y + Math.min(-HOUSES.above, ...ships.map(({ y }) => y - SHIP.above)) * times,
    bottom: spot.y + nameBelow(thread, shore) + 6,
  };
}

/** The places of a map with their spots on its land. */
const onLand = ({ places }: MapStage, spots: ReadonlyMap<string, MapSpot>, thread: string): readonly PlaceOnLand[] =>
  Object.entries(places).flatMap(([id, place]) => {
    const spot = spots.get(id);
    return spot === undefined ? [] : [{ id, place, spot, scale: scaleOf(id === thread) }];
  });

/** The ways of one paragraph: who travels where, and what is joined. */
function waysOf(
  { travel, joins = [] }: MapBeat,
  spots: ReadonlyMap<string, MapSpot>,
  isOnLand: (spot: MapSpot) => boolean,
): Pick<Moment, 'journey' | 'joins'> {
  const spotOf = (id: string): MapSpot => spots.get(id) ?? CENTRE;
  return {
    journey:
      travel === undefined
        ? null
        : { by: travel.by, way: wayOfJourney(travel.by, spotOf(travel.from), spotOf(travel.to), isOnLand) },
    joins: new Map(joins.map(([from, to]) => [`${from}>${to}`, wayOfJoin(spotOf(from), spotOf(to), isOnLand)])),
  };
}

export function prepareMap(stage: MapStage, thread: string): PreparedMap {
  const spots = layPlaces(stage.places, { thread, ...edgesOf(stage) });
  const shores = shoresOf(stage.land, onLand(stage, spots, thread));
  const bays = [...shores.values()].flatMap(({ bay }) => (bay === null ? [] : [bay]));
  const isOnLand = (spot: MapSpot): boolean => isDry(stage.land, spot, bays);
  const states = new Map<string, MapState>(
    Object.entries(stage.places).map(([id, place]) => [id, place.state ?? 'quiet']),
  );
  const moments = stage.beats.map((beat): Moment => {
    for (const [id, now] of Object.entries(beat.now ?? {})) states.set(id, now);
    const rooms = beat.show.flatMap((id) => {
      const [place, spot] = [stage.places[id], spots.get(id)];
      return place === undefined || spot === undefined ? [] : [roomOfPlace(place, spot, id === thread, shores.get(id))];
    });
    return {
      beat,
      shown: new Set(beat.show),
      states: new Map(states),
      rooms,
      camera: cameraOnPlaces(beat, rooms),
      ...waysOf(beat, spots, isOnLand),
    };
  });
  const villages = layVillages(
    Math.max(...stage.beats.map((beat) => beat.villages ?? 0)),
    [...spots.values()],
    (spot) => stage.land === 'open-sea' || isOnLand(spot),
  );
  return { stage, thread, spots, shores, bays, villages, moments };
}

/** How the places stand while the map goes from one paragraph to the next. */
function placesBetween({ stage, thread, spots, shores }: PreparedMap, before: Moment, after: Moment, share: number) {
  const all = Object.entries(stage.places).map(([id, place], order): MapFrame['places'][number] => ({
    id,
    as: place.as,
    ...(spots.get(id) ?? CENTRE),
    ships: shores.get(id)?.ships ?? [],
    alpha: mix(before.shown.has(id) ? 1 : 0, after.shown.has(id) ? 1 : 0, share),
    scale: scaleOf(id === thread),
    state: { from: before.states.get(id) ?? 'quiet', to: after.states.get(id) ?? 'quiet', share },
    thread: id === thread,
    seed: order + 1,
  }));
  return all.filter((place) => place.alpha > 0.01);
}

function nameOf({ stage, thread, spots, shores }: PreparedMap, id: string, alpha: number): readonly PlacedWords[] {
  const [place, spot] = [stage.places[id], spots.get(id) ?? CENTRE];
  if (place === undefined) return [];
  const { size, inside } = letteringOf(place.name, id === thread);
  const y = spot.y + nameBelow(id === thread, shores.get(id));
  return [{ text: place.name, x: inside(spot.x), y, size, alpha }];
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
  const places = placesBetween(map, before, after, share);
  // The title has gone before the second paragraph comes, so only the places of the first have to stand under it.
  const camera = cameraUnderTitle(cameraBetween(before.camera, after.camera, share), before.rooms, titled);
  return {
    kind: 'map',
    land: map.stage.land,
    light: map.stage.light,
    titled,
    camera,
    highest: highestOf(before.rooms, camera),
    bays: map.bays,
    places,
    names: places.flatMap(({ id, alpha }) => nameOf(map, id, alpha)),
    joins: joinsOf(before, after, share),
    travel: swap(before, after, share, ({ journey }, alpha) => (journey === null ? null : { ...journey, alpha })),
    ring: swap(before, after, share, ({ beat, rooms }, alpha) =>
      beat.ring === undefined
        ? null
        : ringOf(
            beat.ring.text,
            spotOf(beat.ring.around),
            { rooms, names: beat.show.flatMap((id) => nameOf(map, id, 1)), top: topUnder(beat) },
            alpha,
          ),
    ),
    villages: map.villages.slice(0, Math.round(mix(before.beat.villages ?? 0, after.beat.villages ?? 0, share))),
    number: swap(before, after, share, (moment, alpha) => bigNumber(moment.beat.number, alpha)),
  };
}

const joinsOf = ({ joins: from }: Moment, { joins: to }: Moment, share: number): MapFrame['joins'] =>
  [...new Map([...from, ...to])].map(([key, way]) => ({
    key,
    way,
    drawn: mix(from.has(key) ? 1 : 0, to.has(key) ? 1 : 0, share),
  }));
