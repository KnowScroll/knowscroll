import { saysNumber, saysWords } from '@knowscroll/scroll-model/admission';
import {
  isThingName,
  lookInYear,
  STAGE_LIMITS,
  THINGS,
  type ThingEntry,
  type ThingName,
} from '@knowscroll/scroll-model/stage';
import { moonOf } from './stage-moon.js';
import { tidyShot } from './stage-shot.js';

/**
 * Reads a slip that can only mean one thing as that thing: a man of 1776 in the clothes of 1900, a meeting without a left and a right. What
 * only decorates (a number or a label the text does not say, a state a thing does not have) is left out. Asking a model to put such a slip right costs its one repair, which the real mistakes need.
 */
type Json = unknown;
type Fields = Readonly<Record<string, Json>>;

const isFields = (value: Json): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (value: Json): readonly Json[] => (Array.isArray(value) ? value : []);
const without = (fields: Fields, ...keys: readonly string[]): Fields =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !keys.includes(key)));

/** A state that a thing does not have says nothing, so the thing stays as it was. */
const hasState = (thing: Json, state: Json): boolean =>
  !isFields(thing) ||
  typeof thing.is !== 'string' ||
  !isThingName(thing.is) ||
  typeof state !== 'string' ||
  THINGS[thing.is].states.includes(state);

/**
 * A crowd of "scientists" looks like a "scientist", and a man looks like a man of the year the stage plays in. Any other look that a thing
 * does not have is for the writer to choose again.
 */
function lookOf({ is, look }: Fields, year: Json): Json {
  if (typeof is !== 'string' || !isThingName(is) || (look !== undefined && typeof look !== 'string')) return look;
  const entry: ThingEntry = THINGS[is];
  const known = entry.looks?.find((each) => `${each}s` === look || each === `${String(look)}s`) ?? look;
  return typeof year === 'number' ? lookInYear(is, known, year) : known;
}

function tidyThing(thing: Json, year: Json): Json {
  if (!isFields(thing)) return thing;
  // What is drawn for the story is that drawing and nothing else: it has no look, no state and no number.
  if (typeof thing.drawn === 'string') return { drawn: thing.drawn };
  const look = lookOf(thing, year);
  const known = look === undefined ? thing : { ...thing, look };
  return hasState(thing, thing.state) ? known : without(known, 'state');
}

const nameIn = (thing: Json): ThingName | undefined =>
  isFields(thing) && typeof thing.is === 'string' && isThingName(thing.is) ? thing.is : undefined;

function tidyNow(beat: Json, things: Fields): Json {
  if (!isFields(beat) || !isFields(beat.now)) return beat;
  const now = Object.fromEntries(Object.entries(beat.now).filter(([id, state]) => hasState(things[id], state)));
  return Object.keys(now).length === 0 ? without(beat, 'now') : { ...beat, now };
}

export interface TextOfStory {
  /** Every word a reader reads, the title too. */
  readonly whole: string;
  readonly paragraphs: ReadonlyMap<string, string>;
}

const FIGURE = /[£$€]?\d(?:[\d,.]*\d)?%?/gu;
const digitsOf = (figure: string): string => figure.replace(/\D/gu, '');
/** The number as the paragraph writes it: a model leaves out the comma or the pound sign. A unit that makes it too long is left out. */
function asWritten(number: string, paragraph: string): string {
  const written = paragraph.match(FIGURE) ?? [];
  const same = (figure: string): string => written.find((each) => digitsOf(each) === digitsOf(figure)) ?? figure;
  const whole = number.replace(FIGURE, same);
  return whole.length <= STAGE_LIMITS.numberLetters ? whole : (whole.match(FIGURE)?.[0] ?? whole);
}

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
/** "One third of a second" is no reason to write a big 1, and "March 23" none for a big 23. */
function isNoFigure(number: string, paragraph: string): boolean {
  const bare = number.trim();
  if (!/^\d{1,2}$/u.test(bare)) return false;
  if (new RegExp(`${MONTH} ${bare}\\b|\\b${bare} ${MONTH}`, 'u').test(paragraph)) return true;
  return bare.length === 1 && paragraph.match(FIGURE)?.some((figure) => figure === bare) !== true;
}

function tidyWords(told: Json, text: TextOfStory): Json {
  if (!isFields(told)) return told;
  const paragraph = text.paragraphs.get(String(told.p)) ?? '';
  const beat = typeof told.number === 'string' ? { ...told, number: asWritten(told.number, paragraph) } : told;
  const { number, label }: Fields = beat;
  const strangeNumber =
    number !== undefined &&
    !(
      typeof number === 'string' &&
      saysNumber(paragraph, number) &&
      saysWords(paragraph, number) &&
      !isNoFigure(number, paragraph)
    );
  const strangeLabel = isFields(label) && typeof label.text === 'string' && !saysWords(text.whole, label.text);
  return without(beat, ...(strangeNumber ? ['number'] : []), ...(strangeLabel ? ['label'] : []));
}

/** What kind of stage it is shows in what it holds, also when the reply forgot to say so. */
function kindOf(stage: Fields): Json {
  if (stage.kind !== undefined) return stage.kind;
  if (stage.things !== undefined) return 'scene';
  return stage.places === undefined ? 'sketch' : 'map';
}

/** A sketch is asked for in words. What else the reply says about it belongs to whoever draws it. */
const tidySketch = ({ sheet, words, thread }: Fields, beats: readonly Json[]): Json => ({
  kind: 'sketch',
  sheet,
  words,
  thread: thread === true,
  beats: beats.map((beat) =>
    isFields(beat)
      ? { p: beat.p, shows: beat.shows, ...(beat.number === undefined ? {} : { number: beat.number }) }
      : beat,
  ),
});

/** "1846", "about 1846" and "490 BC" are years too. */
function yearOf(given: Json): Json {
  if (typeof given !== 'string') return given;
  const year = Number(/\d{1,4}/u.exec(given)?.[0]);
  return Number.isNaN(year) ? given : /BC/u.test(given) || given.startsWith('-') ? -year : year;
}

export function tidyStage(stage: Json, text: TextOfStory): Json {
  if (!isFields(stage)) return stage;
  const kind = kindOf(stage);
  const beats = listOf(stage.beats).map((beat) => tidyWords(beat, text));
  if (kind === 'scene') {
    const given = isFields(stage.things) ? stage.things : {};
    const year = yearOf(stage.year);
    const things = Object.fromEntries(Object.entries(given).map(([id, thing]) => [id, tidyThing(thing, year)]));
    const ids = Object.keys(things);
    const onStage = new Map(ids.map((id) => [id, nameIn(things[id])]));
    const inPlace = (beat: Json): Json => (isFields(beat) ? tidyShot(beat, onStage) : beat);
    const pages = beats.map((beat) => (isFields(beat) ? text.paragraphs.get(String(beat.p)) : '')).join('\n');
    const moon = moonOf(stage.moon, pages, text.whole);
    return {
      ...stage,
      ...(year === undefined ? {} : { year }),
      ...(moon === undefined ? {} : { moon }),
      kind,
      things,
      beats: beats.map((beat) => tidyNow(inPlace(beat), given)),
    };
  }
  return kind === 'sketch' ? tidySketch(stage, beats) : { ...stage, kind, beats };
}

/** What a reader reads, or what names a paragraph, is never an id of a thing. */
const NO_IDS: ReadonlySet<string> = new Set(['text', 'sign', 'name', 'words', 'shows', 'number', 'when', 'p']);
const keysOf = (value: Json): readonly string[] => (isFields(value) ? Object.keys(value) : []);
const plainId = (id: string): string =>
  id
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^[^a-z]+/u, '')
    .slice(0, 24)
    .replace(/-$/u, '');

/** Writes the ids that a model chose the way ids are written: a watch called "H4" becomes "h4" wherever it is meant. */
export function withPlainIds(reply: Json): Json {
  if (!isFields(reply)) return reply;
  const chosen = listOf(reply.stages).flatMap((stage) =>
    isFields(stage) ? [...keysOf(stage.things), ...keysOf(stage.places)] : [],
  );
  const renamed = new Map([...chosen, ...keysOf(reply.make)].map((id) => [id, plainId(id)]));
  const write = (value: Json): Json => {
    if (typeof value === 'string') return renamed.get(value) ?? value;
    if (Array.isArray(value)) return value.map(write);
    if (!isFields(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, each]) =>
        NO_IDS.has(key) ? [key, each] : [renamed.get(key) ?? key, write(each)],
      ),
    );
  };
  const { thread } = reply;
  const plain = write(reply);
  // The thread is an id, also when nothing has it: "water column" is written as one, and then the story looks for what it can mean.
  return isFields(plain) && typeof thread === 'string'
    ? { ...plain, thread: renamed.get(thread) ?? plainId(thread) }
    : plain;
}
