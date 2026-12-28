import { describe, expect, it } from 'vitest';
import type { BenchBeat, BenchPart } from '../language.js';
import { checkStaging } from './index.js';

const TUBE: BenchPart = { id: 'barrel', is: 'tube', at: [50, 50], size: [50, 80] };
const PLATE: BenchPart = { id: 'plunger', is: 'piston', at: [50, 40], size: [38, 40] };

/** The faults of a bench with these parts and these beats; the plunger is the thread. */
function faultsOf(parts: readonly BenchPart[], moves: readonly BenchBeat['moves'][] = [undefined]): readonly string[] {
  const beats = moves.map((each, index) => ({
    p: `p${String(index)}`,
    ...(each === undefined ? {} : { moves: each }),
  }));
  const checked = checkStaging(
    {
      language: 'stage-language.v1',
      thread: 'plunger',
      drawings: [],
      stages: [{ kind: 'bench', sheet: 'paper', words: 'a pump', parts, beats }],
    },
    'A pump',
    beats.map(({ p }) => ({ id: p, text: 'It moves.', quote: false })),
  );
  return checked.ok ? [] : checked.faults.map(({ at, problem }) => `${at}: ${problem}`);
}

describe('a bench of ready pieces', () => {
  it('passes when all can be seen', () => {
    expect(faultsOf([TUBE, PLATE], [undefined, [{ do: 'slide', part: 'plunger', right: 0, down: 20 }]])).toEqual([]);
  });

  it('names the states a piece does have', () => {
    const [fault] = faultsOf([TUBE, PLATE], [undefined, [{ do: 'become', part: 'barrel', state: 'broken' }]]);
    expect(fault).toContain('"tube" has no state "broken"');
  });

  it('refuses a piece that is hidden behind a solid one, and says how to put it right', () => {
    const block: BenchPart = { id: 'housing', is: 'block', at: [50, 50], size: [80, 80] };
    expect(faultsOf([PLATE, block])).toEqual([
      'stages.0.beats.0: "plunger" lies wholly behind "housing" and cannot be seen: list it after "housing", or move it',
    ]);
    expect(faultsOf([block, PLATE])).toEqual([]);
  });

  it('refuses a piece that the edge cuts off, and one that is a speck', () => {
    expect(faultsOf([TUBE, { ...PLATE, at: [95, 40] }]).join()).toContain('cut off by the edge');
    const speck: BenchPart = { id: 'pin', is: 'cog', at: [50, 50], size: [40, 4] };
    expect(faultsOf([TUBE, PLATE, speck]).join()).toContain('too small to see');
  });

  it('lets only a ready piece grow, and only a drawn part bend', () => {
    const wire: BenchPart = {
      id: 'wire',
      strokes: [
        {
          draw: 'line',
          points: [
            [10, 10],
            [90, 90],
          ],
          width: 2,
          tone: 'ink',
        },
      ],
    };
    const faults = faultsOf(
      [TUBE, PLATE, wire],
      [
        undefined,
        [
          { do: 'grow', part: 'wire', size: [10, 10] },
          {
            do: 'bend',
            part: 'plunger',
            points: [
              [1, 1],
              [2, 2],
            ],
          },
        ],
      ],
    ).join();
    expect(faults).toContain('only a ready piece can');
    expect(faults).toContain('only a part you drew with exactly one line or shape can bend');
  });
});
