import type { SketchBeat, SketchStage } from '../language.js';
import { SKETCH_SHEET } from '../marks.js';
import { pathsAt, type SketchMark, type SketchName } from '../sketch.js';
import type { PlacedWords, SketchFrame, SketchMarkFrame } from './frame.js';
import { clamp, ease, mix, STAGE_WIDTH } from './measure.js';
import { wayBetween, type Path, type Way } from './sketch-way.js';
import { bigNumber, LABEL_SIZE, NAME_SIDE, nameWidth, swap } from './words.js';

/** The upper edge of the sheet in the picture. */
const TOP = -346;
/** What reaches the edge of the sheet goes on past the edge of the picture: water, skin and ground have no end there. */
const PAST = { side: 60, above: 900, below: 20 } as const;
const NEAR_EDGE = 1;
/** Something this small has its own end, even at the edge: a star is a star and not the foot of a long line. */
const DOT = 6;
/** Half the height of the small sheet a name stands on, and from its middle to the foot of the letters. */
const NAME_HALF = 13.5;
const FOOT_OF_WORD = 6;
const NAMES_APART = 4;

interface MarkInTime {
  readonly mark: SketchMark;
  /** Its paths in each paragraph, on the stage. */
  readonly paths: readonly (readonly Path[] | null)[];
  /** How it goes on from each paragraph to the next, while it is there in both. */
  readonly ways: readonly (Way | null)[];
}
interface Moment {
  readonly beat: SketchBeat;
  readonly names: readonly PlacedWords[];
}
export interface PreparedSketch {
  readonly sheet: SketchStage['sheet'];
  readonly marks: readonly MarkInTime[];
  readonly moments: readonly Moment[];
  readonly height: number;
}

const across = (x: number): number =>
  x <= NEAR_EDGE ? -PAST.side : x >= SKETCH_SHEET.width - NEAR_EDGE ? STAGE_WIDTH + PAST.side : x;
const down = (y: number): number =>
  y <= NEAR_EDGE ? TOP - PAST.above : y >= SKETCH_SHEET.height - NEAR_EDGE ? PAST.below : TOP + y;

function onStage(path: readonly number[]): Path {
  const spots = Array.from(
    { length: Math.floor(path.length / 2) },
    (_, index) => [(path[index * 2] ?? 0) / 2, (path[index * 2 + 1] ?? 0) / 2] as const,
  );
  const extent = (of: readonly number[]): number => Math.max(...of) - Math.min(...of);
  if (extent(spots.map(([x]) => x)) <= DOT && extent(spots.map(([, y]) => y)) <= DOT)
    return spots.map(([x, y]) => [x, TOP + y]);
  return spots.map(([x, y]) => [across(x), down(y)]);
}

/** What has no end still goes on past both sides when the drawing is made smaller under a long title. */
export function pastTheSides(paths: readonly Path[], size: number): readonly Path[] {
  const past = STAGE_WIDTH / 2 / size - STAGE_WIDTH / 2 + 1;
  if (past <= PAST.side) return paths;
  const further = (x: number): number =>
    x <= -PAST.side ? -past : x >= STAGE_WIDTH + PAST.side ? STAGE_WIDTH + past : x;
  return paths.map((path) => path.map(([x, y]) => [further(x), y]));
}

interface PlacedName {
  readonly text: string;
  readonly half: number;
  readonly x: number;
  readonly y: number;
}
const cover = (one: PlacedName, other: PlacedName): boolean =>
  Math.abs(one.x - other.x) < one.half + other.half + NAMES_APART &&
  Math.abs(one.y - other.y) < 2 * NAME_HALF + NAMES_APART;

/** The names of one paragraph: inside the picture, and none over another. One that is in the way goes down, or up at the foot of the sheet. */
function placeNames(names: readonly SketchName[]): readonly PlacedWords[] {
  const placed: PlacedName[] = [];
  for (const { text, at } of names) {
    const half = nameWidth(text) / 2;
    const x = clamp(at[0] / 2, NAME_SIDE + half, STAGE_WIDTH - NAME_SIDE - half);
    const y = clamp(TOP + at[1] / 2, TOP + NAME_HALF, -NAME_HALF - NAMES_APART);
    const step = 2 * NAME_HALF + NAMES_APART;
    const tries = [0, 1, -1, 2, -2, 3, -3].map((times) => ({ text, half, x, y: y + times * step }));
    const free = tries.find(
      (name) => name.y >= TOP && name.y <= -NAME_HALF && !placed.some((other) => cover(name, other)),
    );
    if (free !== undefined) placed.push(free);
  }
  return placed.map(({ text, x, y }) => ({ text, x, y: y + FOOT_OF_WORD, size: LABEL_SIZE, alpha: 1 }));
}

/** How high the first picture reaches above the ground. What goes on past the upper edge, a wall or a cord, has no top of its own. */
function heightOf(marks: readonly MarkInTime[]): number {
  const heights = marks.flatMap(({ mark, paths }) =>
    (paths[0] ?? []).map((path) => {
      const top = path.reduce((highest, [, y]) => Math.min(highest, y), 0);
      return top < TOP ? 0 : -top + (mark.ink === 'line' ? mark.width / 2 : 0);
    }),
  );
  return heights.reduce((one, other) => Math.max(one, other), 1);
}

export function prepareSketch(stage: SketchStage): PreparedSketch {
  const marks = stage.drawing.marks.map((mark): MarkInTime => {
    const paths = stage.beats.map((_, beat) => pathsAt(mark, beat)?.map(onStage) ?? null);
    const ways = paths.map((from, beat) => wayBetween(from, paths[beat + 1] ?? null));
    return { mark, paths, ways };
  });
  const moments = stage.beats.map((beat, index) => ({ beat, names: placeNames(stage.drawing.names[index] ?? []) }));
  return { sheet: stage.sheet, marks, moments, height: heightOf(marks) };
}

/** One mark on its way. What leaves is gone before what comes is whole, so that two states of one part are never seen as two parts. */
function markAt(
  { mark, paths, ways }: MarkInTime,
  order: number,
  index: number,
  share: number,
): SketchMarkFrame | null {
  const [from, to] = [paths[index] ?? null, paths[index + 1] ?? null];
  const way = ways[index] ?? null;
  const drawn = (now: readonly Path[], alpha: number): SketchMarkFrame | null =>
    alpha <= 0.01
      ? null
      : {
          tone: mark.tone,
          alpha: alpha * (mark.light ?? 1),
          line: mark.ink === 'line' ? { width: mark.width, dashed: mark.dashed === true } : null,
          paths: now,
          seed: order + 1,
        };
  if (share === 0 || (from !== null && to !== null && way === null)) {
    if (from === null) return null;
    return drawn(share < 0.5 ? from : (to ?? from), 1);
  }
  if (way !== null) return drawn(way(share), 1);
  if (from !== null) return drawn(from, 1 - clamp(share / 0.6, 0, 1));
  if (to !== null) return drawn(to, clamp((share - 0.4) / 0.6, 0, 1));
  return null;
}

/** `titled` is 1 while the title of a cover stands over it, and 0 when the title has gone. */
export function sketchAt(sketch: PreparedSketch, position: number, titled = 0): SketchFrame {
  const last = sketch.moments.length - 1;
  const inside = clamp(position, 0, last);
  const index = Math.min(Math.floor(inside), last);
  const before = sketch.moments[index];
  const after = sketch.moments[Math.min(index + 1, last)];
  if (before === undefined || after === undefined) throw new Error('a sketch without beats');
  const share = ease((inside - index - 0.12) / 0.76);
  return {
    kind: 'sketch',
    sheet: sketch.sheet,
    marks: sketch.marks.flatMap((mark, order) => markAt(mark, order, index, share) ?? []),
    names: namesBetween(before.names, after.names, before === after ? 0 : share),
    number: swap(before, after, share, ({ beat }, alpha) => bigNumber(beat.number, alpha)),
    titled,
    height: sketch.height,
  };
}

/** A name that stays goes along with its part. The others leave before new ones come. */
function namesBetween(
  before: readonly PlacedWords[],
  after: readonly PlacedWords[],
  share: number,
): readonly PlacedWords[] {
  const stays = before.flatMap((name) => {
    const later = after.find(({ text }) => text === name.text);
    return later === undefined ? [] : [{ ...name, x: mix(name.x, later.x, share), y: mix(name.y, later.y, share) }];
  });
  const kept = new Set(stays.map(({ text }) => text));
  const others = share < 0.5 ? before : after;
  const alpha = share < 0.5 ? 1 - share * 2 : share * 2 - 1;
  return [...stays, ...others.flatMap((name) => (kept.has(name.text) || alpha <= 0.01 ? [] : [{ ...name, alpha }]))];
}
