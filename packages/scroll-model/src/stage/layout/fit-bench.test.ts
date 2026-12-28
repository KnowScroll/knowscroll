import { describe, expect, it } from 'vitest';
import type { BenchStage } from '../language.js';
import { fitBench } from './fit-bench.js';

const bench = (size: number): BenchStage => ({
  kind: 'bench',
  sheet: 'paper',
  words: 'a pump',
  parts: [
    { id: 'barrel', is: 'tube', at: [30, 30], size: [size, size] },
    {
      id: 'wire',
      strokes: [
        {
          draw: 'line',
          points: [
            [20, 30],
            [40, 30],
          ],
          width: 2,
          tone: 'thread',
        },
      ],
    },
  ],
  beats: [
    {
      p: 'p1',
      moves: [
        { do: 'slide', part: 'barrel', right: 0, down: 10 },
        {
          do: 'bend',
          part: 'wire',
          points: [
            [20, 30],
            [30, 20],
          ],
        },
        { do: 'turn', part: 'barrel', degrees: 90 },
      ],
    },
  ],
});

describe('fitting a bench to its sheet', () => {
  it('draws a small object larger in the middle, with everything it does', () => {
    expect(fitBench(bench(44))).toMatchObject({
      parts: [
        { at: [50, 50], size: [88, 88] },
        {
          strokes: [
            {
              points: [
                [30, 50],
                [70, 50],
              ],
              width: 2,
            },
          ],
        },
      ],
      beats: [
        {
          moves: [
            { right: 0, down: 20 },
            {
              points: [
                [30, 50],
                [50, 30],
              ],
            },
            { degrees: 90 },
          ],
        },
      ],
    });
  });
  it('leaves an object alone that fills the sheet', () => {
    const large = bench(90);
    expect(fitBench(large)).toBe(large);
  });
});
