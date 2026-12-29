import { saysNumber, saysWords } from '@knowscroll/scroll-model/admission';
import {
  isThingName,
  PIECE_NAMES,
  PIECES,
  STAGE_LIMITS,
  THINGS,
  type ThingEntry,
} from '@knowscroll/scroll-model/stage';

/**
 * Reads a slip that can only mean one thing as that thing: a line without a width, "left 20" for "right -20", a wide view that does not
 * list what the stage holds. What only decorates (a number or a label the text does not say, a state a thing does not have) is left out. Asking a model to put such a slip right costs its one repair, which the real mistakes need.
 */
type Json = unknown;
type Fields = Readonly<Record<string, Json>>;

const isFields = (value: Json): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (value: Json): readonly Json[] => (Array.isArray(value) ? value : []);
const without = (fields: Fields, ...keys: readonly string[]): Fields =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !keys.includes(key)));

/** How thick a stroke is when nothing is said, on the sheet of 100. */
const USUAL_WIDTH: Readonly<Record<string, number>> = { line: 2, ring: 3, bar: 4 };

/** The kind of a stroke that does not name it: its fields belong to one kind only. */
function kindOfStroke({ draw, points, from, r, width }: Fields): Json {
  if (draw !== undefined) return draw;
  if (points !== undefined) return width === undefined ? 'shape' : 'line';
  if (from !== undefined) return 'bar';
  return r === undefined || width === undefined ? 'circle' : 'ring';
}

function tidyStroke(stroke: Json): Json {
  if (!isFields(stroke)) return stroke;
  const draw = kindOfStroke(stroke);
  const width = USUAL_WIDTH[String(draw)];
  const known: Fields = { ...without(stroke, 'hidden'), draw };
  return width === undefined || known.width !== undefined ? known : { ...known, width };
}

/** A box given as one number is a square. A state the piece does not have is left out: it then starts in its first. */
function tidyPiece(part: Fields): Json {
  const { size, state } = part;
  const known = PIECE_NAMES.find((name) => name === part.is);
  const states: readonly string[] = known === undefined ? [] : PIECES[known].states;
  const strange = known !== undefined && typeof state === 'string' && !states.includes(state);
  return without(
    { ...part, ...(typeof size === 'number' ? { size: [size, size] } : {}) },
    ...(strange ? ['state'] : []),
  );
}

function tidyPart(part: Json): Json {
  if (!isFields(part)) return part;
  if (part.is !== undefined) return tidyPiece(without(part, 'strokes'));
  const strokes = listOf(part.strokes);
  const allHidden = strokes.length > 0 && strokes.every((stroke) => isFields(stroke) && stroke.hidden === true);
  return { ...part, strokes: strokes.map(tidyStroke), ...(allHidden ? { hidden: true } : {}) };
}

/** The way along one axis, from whichever of its two names was used. */
const along = (move: Fields, forward: string, back: string): Json => {
  if (move[forward] !== undefined) return move[forward];
  return typeof move[back] === 'number' ? -move[back] : 0;
};

function tidyMove(move: Json): Json {
  if (!isFields(move)) return move;
  const { part, points, degrees } = move;
  switch (move.do) {
    case 'slide':
      return { do: 'slide', part, right: along(move, 'right', 'left'), down: along(move, 'down', 'up') };
    case 'turn':
      return { do: 'turn', part, degrees };
    case 'bend':
      return { do: 'bend', part, points };
    case 'grow': {
      const { size } = move;
      return { do: 'grow', part, size: typeof size === 'number' ? [size, size] : size };
    }
    case 'become':
      return { do: 'become', part, state: move.state };
    case 'show':
    case 'hide':
      return { do: move.do, part };
    default:
      return move;
  }
}

const MOST_IN_VIEW = { wide: 5, 'line-up': 6 } as const;

/** Two that meet stand left and right. Whoever names one of them "main" means the side that is still free. */
function tidyMeeting(beat: Fields): Json {
  const others = [beat.main, beat.from, beat.small].filter((each) => typeof each === 'string');
  const left = beat.left ?? others.shift();
  const right = beat.right ?? others.shift();
  return left === undefined || right === undefined ? beat : { ...without(beat, 'main', 'from', 'small'), left, right };
}

function tidySceneBeat(beat: Json, things: readonly string[]): Json {
  if (isFields(beat) && beat.shot === 'meet') return tidyMeeting(beat);
  if (!isFields(beat) || (beat.shot !== 'wide' && beat.shot !== 'line-up') || beat.things !== undefined) return beat;
  const named = [beat.main, beat.small, beat.left, beat.right, beat.from].filter((each) => typeof each === 'string');
  const inView = named.length >= 2 ? named : things;
  return inView.length <= MOST_IN_VIEW[beat.shot]
    ? { ...without(beat, 'main', 'small', 'left', 'right', 'from'), things: inView }
    : beat;
}

/** A state that a thing does not have says nothing, so the thing stays as it was. */
const hasState = (thing: Json, state: Json): boolean =>
  !isFields(thing) ||
  typeof thing.is !== 'string' ||
  !isThingName(thing.is) ||
  typeof state !== 'string' ||
  THINGS[thing.is].states.includes(state);

/** A crowd of "scientists" looks like a "scientist". Any other look that a thing does not have is for the writer to choose again. */
function lookOf({ is, look }: Fields): Json {
  if (typeof is !== 'string' || !isThingName(is) || typeof look !== 'string') return look;
  const entry: ThingEntry = THINGS[is];
  const looks = entry.looks ?? [];
  return looks.find((each) => `${each}s` === look || each === `${look}s`) ?? look;
}

function tidyThing(thing: Json): Json {
  if (!isFields(thing)) return thing;
  const look = lookOf(thing);
  const known = look === undefined ? thing : { ...thing, look };
  return hasState(thing, thing.state) ? known : without(known, 'state');
}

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
  if (stage.parts !== undefined) return 'bench';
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

export function tidyStage(stage: Json, text: TextOfStory): Json {
  if (!isFields(stage)) return stage;
  const kind = kindOf(stage);
  const beats = listOf(stage.beats).map((beat) => tidyWords(beat, text));
  if (kind === 'scene') {
    const given = isFields(stage.things) ? stage.things : {};
    const things = Object.fromEntries(Object.entries(given).map(([id, thing]) => [id, tidyThing(thing)]));
    return {
      ...stage,
      kind,
      things,
      beats: beats.map((beat) => tidyNow(tidySceneBeat(beat, Object.keys(things)), given)),
    };
  }
  if (kind === 'sketch') return tidySketch(stage, beats);
  if (kind !== 'bench') return { ...stage, kind, beats };
  return {
    ...stage,
    kind,
    parts: listOf(stage.parts).map(tidyPart),
    beats: beats.map((beat) =>
      isFields(beat) && beat.moves !== undefined ? { ...beat, moves: listOf(beat.moves).map(tidyMove) } : beat,
    ),
  };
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
    isFields(stage)
      ? [
          ...keysOf(stage.things),
          ...keysOf(stage.places),
          ...listOf(stage.parts).map((part) => (isFields(part) ? String(part.id) : '')),
        ]
      : [],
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
  return write(reply);
}
