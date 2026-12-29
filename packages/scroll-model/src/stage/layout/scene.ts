import { THINGS, yearsOf, type ThingEntry } from '../catalogue/index.js';
import type { Drawing } from '../drawing.js';
import type { SceneBeat, SceneStage } from '../language.js';
import { settingOf, type Light, type Weather } from '../places.js';
import { compose, type Composition, type Scene, type Standing } from './compose.js';
import type { Between, Camera, PlacedThing, PlacedWords, SceneFrame, Support } from './frame.js';
import { isMoving, kindsOf, type Kind, type Kinds } from './kind.js';
import { clamp, ease, mix, STAGE_WIDTH } from './measure.js';
import { bigNumber, groundLabel, swap } from './words.js';

/** Everything that is true at one beat: the picture, and what has happened to each thing by then. */
interface Moment {
  readonly beat: SceneBeat;
  readonly composition: Composition;
  readonly states: ReadonlyMap<string, string>;
  readonly counts: ReadonlyMap<string, number>;
  readonly light: Light;
  readonly weather: Weather;
  readonly pan: number;
}

export interface PreparedScene {
  readonly stage: SceneStage;
  readonly kinds: Kinds;
  readonly thread: string;
  readonly sky: SceneFrame['sky'];
  readonly ofToday: boolean;
  readonly moments: readonly Moment[];
}

/** How far the ground goes by between two pictures: a whole width when nothing stays, a few steps when something does. */
function stepBetween(before: Composition, after: Composition): number {
  if (before.things === after.things || after.things.length === 0) return 0;
  const stays = after.things.some((thing) => before.things.some((other) => other.key === thing.key));
  return stays ? 70 : STAGE_WIDTH + 60;
}

export function prepareScene(stage: SceneStage, drawings: readonly Drawing[], thread: string): PreparedScene {
  const kinds = kindsOf(stage, drawings);
  const states = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const [id, thing] of Object.entries(stage.things)) {
    const kind = kinds.get(id);
    states.set(id, ('is' in thing ? thing.state : undefined) ?? kind?.states[0] ?? '');
    counts.set(id, kind?.count ?? 1);
  }
  let light = stage.light;
  let weather = stage.weather;
  let pan = 0;
  const moments: Moment[] = [];
  for (const beat of stage.beats) {
    for (const [id, now] of Object.entries(beat.now ?? {})) {
      if (typeof now === 'number') counts.set(id, now);
      else states.set(id, now);
    }
    light = beat.light ?? light;
    weather = beat.weather ?? weather;
    const scene: Scene = {
      place: stage.place,
      setting: settingOf(stage.place),
      kinds,
      count: (id) => counts.get(id) ?? 1,
    };
    const before = moments.at(-1)?.composition ?? null;
    const composition = compose(scene, beat, before);
    if (before !== null) pan += stepBetween(before, composition);
    moments.push({ beat, composition, states: new Map(states), counts: new Map(counts), light, weather, pan });
  }
  return { stage, kinds, thread, sky: skyOf(stage), ofToday: isOfToday(stage), moments };
}

/** Since when a thing is one of our own time. */
const OUR_TIME = 1950;

/** Decided once for the whole stage, so that nobody changes their clothes while a reader watches. */
function isOfToday({ year, things }: SceneStage): boolean {
  if (year !== undefined) return false;
  return Object.values(things).some((thing) => {
    if (!('is' in thing)) return false;
    const entry: ThingEntry = THINGS[thing.is];
    return (yearsOf(thing.is, thing.look ?? entry.looks?.[0])?.from ?? 0) >= OUR_TIME;
  });
}

/** Two moons in one sky would be false, and so would a sun in the sky beside the one the story shows. */
function skyOf({ moon, things }: SceneStage): SceneFrame['sky'] {
  const shows = (name: 'sun' | 'moon'): boolean =>
    Object.values(things).some((thing) => 'is' in thing && thing.is === name);
  return shows('sun') || shows('moon') ? { sun: false, moon: 'none' } : { sun: true, moon };
}

const between = <T>(from: T, to: T, share: number): Between<T> => ({ from, to, share });
const mixCamera = (from: Camera, to: Camera, share: number): Camera => ({
  x: mix(from.x, to.x, share),
  y: mix(from.y, to.y, share),
  zoom: Math.exp(mix(Math.log(from.zoom), Math.log(to.zoom), share)),
});

/** Where a thing comes from, or goes to, when only one of two pictures has it. */
function offStage(standing: Standing, kind: Kind, moment: Moment, other: Moment, sign: 1 | -1): number {
  const half = (kind.width * standing.scale) / 2 + 24;
  const step = Math.abs(moment.pan - other.pan);
  if (step > STAGE_WIDTH) return standing.x + sign * step;
  if (moment.beat.shot === 'approach' && standing.id === moment.beat.from) return -half;
  return standing.x < STAGE_WIDTH / 2 ? -half : STAGE_WIDTH + half;
}

interface Passage {
  readonly before: Moment;
  readonly after: Moment;
  readonly share: number;
}

const journeyShare = ({ before, after, share }: Passage, id: string): number =>
  mix(before.composition.journey === id ? 1 : 0, after.composition.journey === id ? 1 : 0, share);

function placed(
  scene: PreparedScene,
  passage: Passage,
  from: Standing | undefined,
  to: Standing | undefined,
): PlacedThing | null {
  const { before, after, share } = passage;
  const any = to ?? from;
  const kind = any === undefined ? undefined : scene.kinds.get(any.id);
  if (any === undefined || kind === undefined) return null;
  const start = from ?? { ...any, x: offStage(any, kind, after, before, 1) };
  const end = to ?? { ...any, x: offStage(any, kind, before, after, -1) };
  const comes = from === undefined;
  const goes = to === undefined;
  if ((comes && share === 0) || (goes && share === 1)) return null;
  const x = mix(start.x, end.x, share);
  const state = between(before.states.get(any.id) ?? '', after.states.get(any.id) ?? '', share);
  const now = share < 0.5 ? state.from : state.to;
  const passing = kind.travels && Math.abs(start.x - end.x) > 40 && share > 0 && share < 1;
  const journey = journeyShare(passage, any.id);
  // Copies and hanging things have no road to walk in on: they appear where they are.
  const appears = any.key !== any.id || kind.rest === 'air' || (kind.rest === 'table' && scene.stage.place !== 'road');
  return {
    key: any.key,
    draw: kind.draw,
    x: appears && (comes || goes) ? any.x : x,
    y: mix(start.y, end.y, share),
    scale: Math.exp(mix(Math.log(start.scale), Math.log(end.scale), share)),
    flipped: share < 0.5 ? start.flipped : end.flipped,
    alpha: appears && comes ? share : appears && goes ? 1 - share : 1,
    state,
    look: kind.look,
    count: mix(before.counts.get(any.id) ?? 1, after.counts.get(any.id) ?? 1, share),
    sign: kind.sign,
    thread: any.id === scene.thread,
    moving: isMoving(kind, now, journey > 0.5 || passing) ? Math.max(journey, passing ? 1 : 0, 0.6) : 0,
    travelled: mix(before.pan, after.pan, share) + x,
    rolling: journey > 0.5 && isMoving(kind, now, true),
    seed: seedOf(any.key),
  };
}

function seedOf(key: string): number {
  let seed = 7;
  for (let index = 0; index < key.length; index += 1) seed = (seed * 31 + key.charCodeAt(index)) % 9973;
  return seed;
}

function supportsBetween({ before, after, share }: Passage): readonly Support[] {
  const from = before.composition.supports;
  const to = after.composition.supports;
  if (from === to) return to.map((support) => ({ ...support, alpha: 1 }));
  return [
    ...from.map((support) => ({ ...support, alpha: 1 - share })),
    ...to.map((support) => ({ ...support, alpha: share })),
  ].filter((support) => support.alpha > 0.01);
}

function labelOf({ beat, composition }: Moment, alpha: number): PlacedWords | null {
  const target = composition.things.find((standing) => standing.id === beat.label?.on);
  if (beat.label === undefined || target === undefined) return null;
  const { camera } = composition;
  return groundLabel(beat.label.text, STAGE_WIDTH / 2 + (target.x - camera.x) * camera.zoom, alpha);
}

/**
 * The scene at a place between its beats: 0 is the first beat, 1.5 is half way from the second to the third. `slide` is where the reader
 * has put the slider of a `share`, 0 to 1.
 */
export function sceneAt(scene: PreparedScene, position: number, slide: number): SceneFrame {
  const last = scene.moments.length - 1;
  const inside = clamp(position, 0, last);
  const index = Math.min(Math.floor(inside), last);
  const before = scene.moments[index];
  const after = scene.moments[Math.min(index + 1, last)];
  if (before === undefined || after === undefined) throw new Error('a stage without beats');
  const passage: Passage = { before, after, share: ease((inside - index - 0.18) / 0.64) };
  const { share } = passage;
  const keys = new Set([...before.composition.things, ...after.composition.things].map((thing) => thing.key));
  const find = (moment: Moment, key: string) => moment.composition.things.find((thing) => thing.key === key);
  const things = [...keys]
    .map((key) => placed(scene, passage, find(before, key), find(after, key)))
    .filter((thing) => thing !== null);
  const rolling = things.some((thing) => thing.rolling) ? 1 : 0;
  return {
    kind: 'scene',
    place: scene.stage.place,
    year: scene.stage.year,
    ofToday: scene.ofToday,
    light: between(before.light, after.light, share),
    weather: between(before.weather, after.weather, share),
    sky: scene.sky,
    pan: mix(before.pan, after.pan, share),
    rolling,
    camera: mixCamera(before.composition.camera, after.composition.camera, share),
    supports: supportsBetween(passage),
    things,
    label: swap(before, after, share, labelOf),
    number: swap(before, after, share, (moment, alpha) => bigNumber(moment.beat.number, alpha)),
    hushed: mix(before.composition.hushed ? 1 : 0, after.composition.hushed ? 1 : 0, share),
    share: swap(before, after, share, (moment, alpha) => shareOf(moment, slide, alpha)),
  };
}

function shareOf({ beat }: Moment, slide: number, alpha: number): SceneFrame['share'] {
  if (beat.shot !== 'share') return null;
  const share = beat.then === undefined ? 0 : clamp(slide, 0, 1);
  return { part: between(beat.part, beat.then?.part ?? beat.part, share), inside: beat.inside, alpha };
}
