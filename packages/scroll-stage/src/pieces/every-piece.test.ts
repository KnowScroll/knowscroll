import { PIECE_NAMES, PIECES, type PieceName } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { YELLOW, YELLOW_LIGHT } from '../pen/tones.js';
import { CheckingPen, type KnownSprites } from '../test-support/checking-pen.js';
import { PIECE_ART } from './index.js';
import type { PieceLook } from './look.js';

const drawn = PIECE_NAMES.filter((name) => PIECE_ART[name] !== undefined);
const TIMES = [0, 0.7, 3.3, 41.9];
/** Long, tall, square, large and a speck: the boxes a writer may give a piece without a shape of its own. */
const BOXES = [
  [200, 40],
  [40, 200],
  [90, 90],
  [300, 140],
  [24, 24],
] as const;

function boxesOf(name: PieceName): readonly (readonly [number, number])[] {
  const { ratio } = PIECES[name];
  return ratio === undefined ? BOXES : [24, 90, 260].map((height) => [height * ratio, height] as const);
}

/** Every box, in every state and on the way to the next, as the thread and not. */
function* asked(name: PieceName): Generator<PieceLook> {
  const { states } = PIECES[name];
  let index = 0;
  for (const [width, height] of boxesOf(name))
    for (const [at, state] of states.entries())
      for (const share of [1, 0.4])
        for (const thread of [false, true]) {
          const next = states[at + 1] ?? states[0];
          index += 1;
          yield {
            width,
            height,
            time: TIMES[index % TIMES.length] ?? 0,
            is: (asking) => (asking === state ? share : 0) + (asking === next ? 1 - share : 0),
            thread,
            seed: index % 14,
          };
        }
}

const isYellow = (mark: string): boolean =>
  mark.includes(YELLOW) || mark.includes(YELLOW_LIGHT) || (mark.startsWith('glow') && mark.includes('255 216 58'));

describe('the drawings of the pieces of a bench', () => {
  const known: KnownSprites = new Map();

  it.each(drawn)('draws %s in every state and box, yellow only as the thread', (name) => {
    for (const look of asked(name)) {
      const pen = new CheckingPen(known);
      PIECE_ART[name]?.(pen, look);
      expect(pen.finish()).toEqual([]);
      expect(pen.marks.length).toBeGreaterThan(0);
      expect(pen.marks.some(isYellow)).toBe(look.thread);
    }
  });
});
