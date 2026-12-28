import { PIECES, type PieceName } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { CheckingPen } from '../../test-support/checking-pen.js';
import type { PieceLook } from '../look.js';
import { MACHINE_PIECE_ART } from './index.js';

/** The smallest and the largest box a writer can give, a lying one, a standing one and a usual one, in stage units. */
const BOXES = [
  [7, 7],
  [7, 396],
  [396, 7],
  [396, 396],
  [130, 90],
  [40, 170],
] as const;

/** Every state, and half way from each to the next. */
function moments(states: readonly string[]): readonly PieceLook['is'][] {
  return states.flatMap((state, index) => {
    const next = states[(index + 1) % states.length]!;
    const half = (name: string): number => (name === state ? 0.5 : 0) + (name === next ? 0.5 : 0);
    return [(name: string) => (name === state ? 1 : 0), half];
  });
}

describe('the pieces of machines', () => {
  for (const [name, draw] of Object.entries(MACHINE_PIECE_ART)) {
    it(`draws ${name} in every box and state`, () => {
      const pen = new CheckingPen();
      const { states, ratio } = PIECES[name as PieceName];
      for (const [wide, high] of BOXES) {
        const width = ratio === undefined ? wide : Math.min(wide, high * ratio);
        const height = ratio === undefined ? high : width / ratio;
        for (const is of moments(states)) {
          for (const [time, thread] of [
            [0, false],
            [2.7, true],
          ] as const)
            draw(pen, { width, height, time, is, thread, seed: 3 });
        }
      }
      expect(pen.finish()).toEqual([]);
    });
  }
});
