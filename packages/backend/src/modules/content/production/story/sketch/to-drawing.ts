import type { Course, SketchDrawing, SketchMark, SketchName, StillMark } from '@knowscroll/scroll-model/stage';
import { withFewCorners } from './few-corners.js';
import type { Path } from './box.js';
import type { DrawnPicture, Mark } from './replay.js';
import { tracksOf, type Track } from './same-part.js';

/** Everything on a sheet is kept in halves of a unit; what is far outside does not have to be exact. */
const FAR = 2000;
const inHalves = (value: number): number => Math.min(FAR, Math.max(-FAR, Math.round(value * 2)));
const flat = (path: Path): number[] => path.flatMap(([x, y]) => [inHalves(x), inHalves(y)]);

/** The course of a part in every picture. One that lies as it did before says so, and holds no points again. */
function coursesOf(track: Track): Course[] {
  const there = track.flatMap((mark) => (mark === null ? [] : [mark]));
  const lines = (there[0]?.paths ?? []).map((_, line) => withFewCorners(there.map((mark) => mark.paths[line] ?? [])));
  const seen = new Map<string, number>();
  let time = -1;
  return track.map((mark, picture) => {
    if (mark === null) return null;
    time += 1;
    const course = lines.map((line) => flat(line[time] ?? []));
    const key = JSON.stringify(course);
    const earlier = seen.get(key);
    if (earlier !== undefined) return earlier;
    seen.set(key, picture);
    return course;
  });
}

/** The looks of a mark, without the place where it lies. */
function looksOf({ ink, colour, width, dashed }: Mark) {
  const look = {
    tone: colour.tone,
    ...(colour.alpha > 0.95 ? {} : { light: Math.max(0.05, Math.round(colour.alpha * 100) / 100) }),
  };
  if (ink === 'fill') return { ink, ...look };
  const wide = Math.min(60, Math.max(1.4, Math.round(width * 10) / 10));
  return { ink, width: wide, ...(dashed ? { dashed } : {}), ...look };
}

function markOf(track: Track): SketchMark[] {
  const first = track.find((mark) => mark !== null);
  return first === undefined || first === null ? [] : [{ ...looksOf(first), courses: coursesOf(track) }];
}

/** One picture that stands still: a thing. */
export const toStillMarks = ({ marks }: DrawnPicture): readonly StillMark[] =>
  marks.map((mark) => ({ ...looksOf(mark), paths: mark.paths.flatMap((path) => withFewCorners([path]).map(flat)) }));

const isLetter = (sign: string | undefined): boolean => sign !== undefined && /[\p{L}\p{N}]/u.test(sign);
/** A word as the text writes it. The program may shout it; null when the text does not hold it, or only as a part of another word. */
export function asWritten(word: string, text: string): string | null {
  const [low, wanted] = [text.toLowerCase(), word.toLowerCase()];
  if (wanted === '') return null;
  for (let at = low.indexOf(wanted); at >= 0; at = low.indexOf(wanted, at + 1)) {
    const end = at + wanted.length;
    if (!isLetter(low[at - 1]) && !isLetter(low[end])) return text.slice(at, end);
  }
  return null;
}

/** The pictures as they are kept: every part once, with its course in each paragraph, and the names that are words of the text. */
export function toDrawing(pictures: readonly DrawnPicture[], text: string): SketchDrawing {
  return {
    marks: tracksOf(pictures).flatMap(markOf),
    names: pictures.map(({ words }) =>
      words.flatMap(({ text: word, at }): SketchName[] => {
        const written = asWritten(word, text);
        return written === null ? [] : [{ text: written, at: [inHalves(at[0]), inHalves(at[1])] }];
      }),
    ),
  };
}
