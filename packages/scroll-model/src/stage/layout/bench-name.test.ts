import { describe, expect, it } from 'vitest';
import type { BenchPart, BenchStage } from '../language.js';
import { benchAt, prepareBench } from './bench.js';
import { wordWidth } from './measure.js';

const TUBE: BenchPart = { id: 'tube', is: 'tube', at: [50, 55], size: [30, 80], state: 'open' };
const STEAM: BenchPart = { id: 'steam', is: 'steam', at: [50, 60], size: [20, 50] };

const nameOn = (parts: readonly BenchPart[], on: string, text: string) => {
  const stage: BenchStage = {
    kind: 'bench',
    sheet: 'paper',
    words: 'an engine',
    parts: [...parts],
    beats: [{ p: 'p1', label: { on, text } }],
  };
  const { label } = benchAt(prepareBench(stage, 'steam'), 0);
  if (label === null) throw new Error('no name');
  return label;
};

describe('the name of a part on a bench', () => {
  it('stands beside its part, with its line on the edge', () => {
    const name = nameOn([TUBE, STEAM], 'tube', 'cylinder');
    expect(name.on).toBe('sheet');
    const left = name.x - (wordWidth('cylinder') * name.size) / 2;
    expect(left).toBeGreaterThan(name.to.x);
    expect(left - name.to.x).toBeLessThan(40);
  });

  it('stands outside what its part lies in', () => {
    const [tube, steam] = [nameOn([TUBE, STEAM], 'tube', 'steam'), nameOn([TUBE, STEAM], 'steam', 'steam')];
    expect(steam.x).toBeCloseTo(tube.x);
    expect(steam.to.x).toBeLessThan(tube.to.x);
  });

  it('gets room beside its part when the parts can stand aside', () => {
    const wide: BenchPart = { ...TUBE, size: [62, 80] };
    const name = nameOn([wide, { ...STEAM, at: [30, 60] }], 'steam', 'outside air');
    expect(name.on).toBe('sheet');
    expect(name.x).toBeLessThan(name.to.x);
  });

  it('goes to the dark ground when the parts leave no room', () => {
    const wide: BenchPart = { id: 'wide', is: 'block', at: [50, 50], size: [100, 100] };
    expect(nameOn([wide], 'wide', 'a wall')).toMatchObject({ on: 'ground', y: 30 });
  });

  it('touches a drawn line on the line itself', () => {
    const wire: BenchPart = {
      id: 'wire',
      strokes: [
        {
          draw: 'line',
          points: [
            [20, 20],
            [30, 80],
          ],
          width: 2,
          tone: 'ink',
        },
      ],
    };
    const [name, tube] = [nameOn([wire, TUBE], 'wire', 'wire'), nameOn([wire, TUBE], 'tube', 'tube')];
    expect(name.to.x).toBeLessThan(tube.to.x);
    expect(name.on).toBe('sheet');
  });
});
