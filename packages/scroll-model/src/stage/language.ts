import { z } from '../zod.js';
import { THING_NAMES, type ThingName } from './catalogue/index.js';
import { Drawing, DrawingId } from './drawing.js';
import { DIRECTIONS, LIGHTS, MOONS, PLACE_NAMES, WEATHERS } from './places.js';
import { SketchDrawing } from './sketch.js';

/**
 * `stage-language.v1`: what the picture of a Scroll shows, paragraph by paragraph. It holds no position and no size. A beat names a
 * **shot** and fills its slots with things; the layout (`layout/`) decides where they stand. A thing changes by its **state**
 * (a lamp becomes `lit`, a person `asleep`), and the drawing animates the way from one state to the next.
 */
export const STAGE_LANGUAGE_VERSION = 'stage-language.v1';

export const STAGE_LIMITS = {
  stages: { min: 1, max: 16 },
  beatsPerStage: 8,
  thingsPerStage: 8,
  labelLetters: 20,
  numberLetters: 12,
  mapPlaces: 6,
  /** A picture may stay as it is for at most this many paragraphs in a row. */
  holdsInARow: 2,
} as const;

/** Ids are short words the writer chooses: "money", "riders", "loewi". */
export const StageId = z.string().regex(/^[a-z][a-z0-9-]{0,23}$/u);
const ParagraphId = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/u);
const state = z.string().min(1).max(24);
const label = z.strictObject({ on: StageId, text: z.string().min(1).max(STAGE_LIMITS.labelLetters) });
export type Label = z.infer<typeof label>;

const beatBase = {
  /** The paragraph this picture belongs to. */
  p: ParagraphId,
  /** One name or date beside one thing. Never a sentence, never an idea. */
  label: label.optional(),
  /** A big number in the picture, with its unit when it has one, copied from this paragraph: "108", "5 seconds". */
  number: z.string().min(1).max(STAGE_LIMITS.numberLetters).optional(),
};

// ---- a scene: people and things in a place

export const LibraryThing = z.strictObject({
  is: z.enum(THING_NAMES as [ThingName, ...ThingName[]]),
  look: z.string().min(1).max(24).optional(),
  state: state.optional(),
  count: z.number().int().min(1).max(120).optional(),
  /** The word on its sign, its page or its bow. */
  sign: z.string().min(1).max(14).optional(),
});
export type LibraryThing = z.infer<typeof LibraryThing>;
/** A thing made for the library, by the id of its drawing. */
export const DrawnThing = z.strictObject({ drawn: DrawingId });
export type DrawnThing = z.infer<typeof DrawnThing>;
export const Thing = z.union([LibraryThing, DrawnThing]);
export type Thing = z.infer<typeof Thing>;

const sceneBeat = {
  ...beatBase,
  /** What is different now: thing -> its new state, or its new count. It stays so until the stage says otherwise. */
  now: z.record(StageId, z.union([state, z.number().int().min(1).max(120)])).optional(),
  light: z.enum(LIGHTS).optional(),
  weather: z.enum(WEATHERS).optional(),
};
const things = (min: number, max: number) => z.array(StageId).min(min).max(max);

export const SceneBeat = z.discriminatedUnion('shot', [
  /** One thing, large. */
  z.strictObject({ shot: z.literal('alone'), main: StageId, ...sceneBeat }),
  /** Two things face each other. */
  z.strictObject({ shot: z.literal('meet'), left: StageId, right: StageId, ...sceneBeat }),
  /** `from` comes up behind `main`: it follows, chases or arrives. */
  z.strictObject({ shot: z.literal('approach'), main: StageId, from: StageId, ...sceneBeat }),
  /** Someone or something small beside something huge. */
  z.strictObject({ shot: z.literal('beside'), main: StageId, small: StageId, ...sceneBeat }),
  /** The place with everything that matters in it, at true sizes. */
  z.strictObject({ shot: z.literal('wide'), things: things(2, 5), ...sceneBeat }),
  /** Things in a row, to be read from left to right. */
  z.strictObject({ shot: z.literal('line-up'), things: things(2, 6), ...sceneBeat }),
  /** A great number of one thing. The count is really drawn. */
  z.strictObject({ shot: z.literal('many'), main: StageId, ...sceneBeat }),
  /** A detail: the picture moves close to one part of a thing. */
  z.strictObject({ shot: z.literal('close'), main: StageId, part: z.string().min(1).max(24).optional(), ...sceneBeat }),
  /** A small thing in an open hand. */
  z.strictObject({ shot: z.literal('in-hand'), main: StageId, ...sceneBeat }),
  /** Some of a hundred people: 17 of 100 inside the light. `then` turns it into a second share as the reader goes on. */
  z.strictObject({
    shot: z.literal('share'),
    /** What the part stands inside: a pool of light, or the wall of a town. */
    inside: z.enum(['light', 'town']).default('light'),
    part: z.number().int().min(1).max(99),
    when: z.string().min(1).max(12).optional(),
    then: z.strictObject({ part: z.number().int().min(1).max(99), when: z.string().min(1).max(12) }).optional(),
    ...sceneBeat,
  }),
  /** Somebody's words fill the screen. The place goes dark behind them. */
  z.strictObject({ shot: z.literal('quote'), ...sceneBeat }),
  /** The picture stays as it is. */
  z.strictObject({ shot: z.literal('hold'), ...sceneBeat }),
]);
export type SceneBeat = z.infer<typeof SceneBeat>;
export type Shot = SceneBeat['shot'];

export const SceneStage = z.strictObject({
  kind: z.literal('scene'),
  place: z.enum(PLACE_NAMES),
  /** The year it plays in, below zero before Christ. Left out when the text gives no time: how the tides work. */
  year: z.number().int().min(-10_000).max(2100).optional(),
  light: z.enum(LIGHTS),
  weather: z.enum(WEATHERS).default('clear'),
  moon: z.enum(MOONS).default('crescent'),
  things: z.record(StageId, Thing),
  beats: z.array(SceneBeat).min(1).max(STAGE_LIMITS.beatsPerStage),
});
export type SceneStage = z.infer<typeof SceneStage>;

// ---- a map: places seen from above

export const LANDS = [
  'inland',
  'coast-north',
  'coast-east',
  'coast-south',
  'coast-west',
  'island',
  'open-sea',
] as const;
export const MAP_LOOKS = [
  'city',
  'town',
  'village',
  'port',
  'mills',
  'castle',
  'camp',
  'island',
  'lighthouse',
  'mountain',
] as const;
export const MAP_STATES = ['quiet', 'smoking', 'lit', 'burning', 'gone'] as const;
export const TRAVELLERS = ['ship', 'coach', 'train', 'walkers', 'riders', 'plane', 'signal'] as const;

export const MapPlace = z.strictObject({
  name: z.string().min(2).max(16),
  where: z.enum(DIRECTIONS),
  /** Further out than its neighbours in the same direction. */
  far: z.boolean().optional(),
  as: z.enum(MAP_LOOKS),
  state: z.enum(MAP_STATES).optional(),
});
export type MapPlace = z.infer<typeof MapPlace>;

export const MapBeat = z.strictObject({
  ...beatBase,
  /** The places this picture shows. */
  show: things(1, STAGE_LIMITS.mapPlaces),
  now: z.record(StageId, z.enum(MAP_STATES)).optional(),
  /** Somebody goes from one place to another. */
  travel: z.strictObject({ by: z.enum(TRAVELLERS), from: StageId, to: StageId }).optional(),
  /** Lines from places to one place: trade, roads, wires. */
  joins: z
    .array(z.tuple([StageId, StageId]))
    .max(STAGE_LIMITS.mapPlaces)
    .optional(),
  /** A circle around a place, with its size in words: "12 miles". */
  ring: z.strictObject({ around: StageId, text: z.string().min(1).max(STAGE_LIMITS.labelLetters) }).optional(),
  /** Small villages scattered over the land: the count is really drawn. */
  villages: z.number().int().min(1).max(400).optional(),
});
export type MapBeat = z.infer<typeof MapBeat>;

export const MapStage = z.strictObject({
  kind: z.literal('map'),
  land: z.enum(LANDS),
  light: z.enum(LIGHTS),
  places: z.record(StageId, MapPlace),
  beats: z.array(MapBeat).min(1).max(STAGE_LIMITS.beatsPerStage),
});
export type MapStage = z.infer<typeof MapStage>;

// ---- a sketch: how one thing works, drawn for this story

export const SHEETS = ['paper', 'water', 'flesh', 'night'] as const;

export const SketchBeat = z.strictObject({
  p: beatBase.p,
  number: beatBase.number,
  /** What this picture shows, in one or two sentences. It is drawn from these words, and read out to whoever cannot see it. */
  shows: z.string().min(10).max(600),
});
export type SketchBeat = z.infer<typeof SketchBeat>;

export const SketchStage = z.strictObject({
  kind: z.literal('sketch'),
  sheet: z.enum(SHEETS),
  /** What is drawn: "a needle, cloth and the hook below it, cut open". */
  words: z.string().min(3).max(200),
  /** Whether the yellow thing of the story is in it. */
  thread: z.boolean(),
  beats: z.array(SketchBeat).min(1).max(STAGE_LIMITS.beatsPerStage),
  drawing: SketchDrawing,
});
export type SketchStage = z.infer<typeof SketchStage>;

export const Stage = z.discriminatedUnion('kind', [SceneStage, MapStage, SketchStage]);
export type Stage = z.infer<typeof Stage>;

/** The colour of the thread. Yellow, unless the story itself says of what colour the thing is: the red paper clip. */
export const THREAD_COLOURS = ['yellow', 'red', 'blue', 'green', 'white'] as const;
export type ThreadColour = (typeof THREAD_COLOURS)[number];

export const Staging = z.strictObject({
  language: z.literal(STAGE_LANGUAGE_VERSION),
  /** The one bright thing: the thing, place or part the story is about. It is in the first picture and in the last. */
  thread: StageId,
  colour: z.enum(THREAD_COLOURS).default('yellow'),
  stages: z.array(Stage).min(STAGE_LIMITS.stages.min).max(STAGE_LIMITS.stages.max),
  /** The drawings of the things that were made for this story, so that a document needs nothing from outside. */
  drawings: z.array(Drawing).max(6),
});
export type Staging = z.infer<typeof Staging>;

/** The beats of all stages in reading order, each with its stage. */
export function beatsOf(
  staging: Pick<Staging, 'stages'>,
): readonly { readonly stage: number; readonly beat: number; readonly p: string }[] {
  return staging.stages.flatMap((stage, stageIndex) =>
    stage.beats.map((beat, beatIndex) => ({ stage: stageIndex, beat: beatIndex, p: beat.p })),
  );
}
