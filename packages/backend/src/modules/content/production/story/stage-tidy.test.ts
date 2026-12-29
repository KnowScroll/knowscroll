import { describe, expect, it } from 'vitest';
import { tidyStage } from './stage-tidy.js';

const TEXT = { whole: 'The chain.', paragraphs: new Map([['p1', 'The chain.']]) };

describe('tidying a bench', () => {
  it.each([
    [
      {
        points: [
          [1, 1],
          [9, 9],
        ],
        width: 3,
      },
      'line',
    ],
    [
      {
        points: [
          [1, 1],
          [9, 9],
          [1, 9],
        ],
      },
      'shape',
    ],
    [{ from: [1, 1], to: [9, 9] }, 'bar'],
    [{ at: [5, 5], r: 4 }, 'circle'],
    [{ at: [5, 5], r: 4, width: 1 }, 'ring'],
    [{ draw: 'cut', from: [1, 1], to: [9, 9] }, 'cut'],
  ])('reads what a stroke is from its fields: %j', (stroke, draw) => {
    const bench = { kind: 'bench', parts: [{ id: 'chain', strokes: [stroke] }], beats: [{ p: 'p1' }] };
    expect(tidyStage(bench, TEXT)).toMatchObject({ parts: [{ strokes: [{ draw }] }] });
  });
});
