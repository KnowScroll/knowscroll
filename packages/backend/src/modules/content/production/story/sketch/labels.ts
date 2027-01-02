import { boxAround, type Box, type Spot } from './box.js';
import type { DrawnPicture, Mark, Word } from './replay.js';

/**
 * The slips of paper that a program draws behind its names, although it is told not to. We set every name on a slip of our own, so a drawn one
 * is a second slip, and an empty box as soon as its name is left out.
 */
const HIGHEST_SLIP = 40;
const ROOM_BESIDE = 48;
/** About how wide a drawn letter is. */
const LETTER_WIDE = 10;
const NEAR = 5;

const holds = ({ left, right, top, bottom }: Box, [x, y]: Spot, room = 0): boolean =>
  x >= left - room && x <= right + room && y >= top - room && y <= bottom + room;

const isSlipOf = ({ paths }: Mark, { text, at }: Word): boolean => {
  if (paths.length !== 1) return false;
  const box = boxAround(paths.flat());
  return (
    holds(box, at) &&
    box.bottom - box.top <= HIGHEST_SLIP &&
    box.right - box.left <= text.length * LETTER_WIDE + ROOM_BESIDE
  );
};

/** The line from a name to its part: short, and one of its ends is at the name. */
const pointsFrom = ({ ink, paths }: Mark, slip: Box): boolean => {
  const [path] = paths;
  const [first, last] = [path?.[0], path?.at(-1)];
  if (ink !== 'line' || paths.length !== 1 || path === undefined || path.length > 4 || !first || !last) return false;
  return holds(slip, first, NEAR) !== holds(slip, last, NEAR);
};

const slipOf = ({ text, at: [x, y] }: Word): Box => {
  const half = (text.length * LETTER_WIDE) / 2;
  return { left: x - half, right: x + half, top: y - HIGHEST_SLIP / 3, bottom: y + HIGHEST_SLIP / 3 };
};

/** The picture with the names that `stays` lets stand, without any drawn slip, and without the lines that led to a name that goes. */
export function withNames({ marks, words }: DrawnPicture, stays: (word: Word) => boolean): DrawnPicture {
  const gone = words.filter((word) => !stays(word));
  const slips = gone.map((word) => {
    const drawn = marks.find((mark) => isSlipOf(mark, word));
    return drawn === undefined ? slipOf(word) : boxAround(drawn.paths.flat());
  });
  return {
    words: words.filter(stays),
    marks: marks.filter(
      (mark) => !words.some((word) => isSlipOf(mark, word)) && !slips.some((slip) => pointsFrom(mark, slip)),
    ),
  };
}
