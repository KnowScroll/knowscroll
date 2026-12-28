import { describe, expect, it } from 'vitest';
import type { BenchStage } from '../language.js';
import { benchAt, prepareBench } from './bench.js';

const TANK: BenchStage = {
  kind: 'bench',
  sheet: 'paper',
  words: 'a tank',
  parts: [
    { id: 'water', is: 'water', at: [50, 80], size: [60, 20] },
    { id: 'cog', is: 'cog', at: [50, 20], size: [60, 30], turn: 10 },
  ],
  beats: [
    { p: 'p1' },
    {
      p: 'p2',
      moves: [
        { do: 'grow', part: 'water', size: [60, 60] },
        { do: 'become', part: 'water', state: 'boiling' },
        { do: 'turn', part: 'cog', degrees: 90 },
      ],
    },
  ],
};

describe('a ready piece on a bench', () => {
  const partsAt = (position: number) =>
    benchAt(prepareBench(TANK, 'water'), position).parts.map((part) => {
      if (part.kind !== 'piece') throw new Error('these are all pieces');
      return part;
    });

  it('lets water rise from its foot', () => {
    const foot = (position: number) => {
      const water = partsAt(position)[0];
      if (water === undefined) throw new Error('no water');
      return water.pivot.y + water.dy + water.height / 2;
    };
    expect(foot(0)).toBe(90);
    expect(foot(0.5)).toBeCloseTo(90);
    expect(foot(1)).toBe(90);
    expect(partsAt(1)[0]).toMatchObject({ height: 60, state: { from: 'boiling', to: 'boiling' } });
  });

  it('keeps a wheel round in any box, and counts its turns from how it was put', () => {
    expect(partsAt(0)[1]).toMatchObject({ width: 30, height: 30, turn: 10 });
    expect(partsAt(1)[1]).toMatchObject({ turn: 100 });
  });
});
