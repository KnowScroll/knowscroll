import { describe, expect, it } from 'vitest';
import type { BenchBeat, BenchPart, BenchStage } from '../language.js';
import { camerasOf, MIDDLE_OF_BENCH, onStage } from './bench-camera.js';
import { posesOf } from './bench-pose.js';
import { STAGE_WIDTH } from './measure.js';

const bench = (parts: readonly BenchPart[], beats: readonly BenchBeat[]): BenchStage => ({
  kind: 'bench',
  sheet: 'paper',
  words: 'a tank beside a colder one',
  parts: [...parts],
  beats: [...beats],
});
const cameras = (stage: BenchStage) => camerasOf(stage, posesOf(stage));
/** Where a point of the sheet is seen, in stage units from the left and up from the ground. */
const seen = (stage: BenchStage, beat: number, x: number, y: number) => {
  const camera = cameras(stage)[beat];
  if (camera === undefined) throw new Error('no such beat');
  const spot = onStage({ x, y });
  return {
    x: MIDDLE_OF_BENCH.x + (spot.x - camera.x) * camera.zoom,
    y: MIDDLE_OF_BENCH.y + (spot.y - camera.y) * camera.zoom,
  };
};
const TANK: BenchPart = { id: 'tank', is: 'block', at: [30, 55], size: [36, 60] };
const COLD: BenchPart = { id: 'cold', is: 'block', at: [84, 60], size: [22, 44], hidden: true };

describe('the camera of a bench', () => {
  it('fills the picture with what is there, and steps back when something comes in', () => {
    const stage = bench([TANK, COLD], [{ p: 'p1' }, { p: 'p2', moves: [{ do: 'show', part: 'cold' }] }]);
    const [alone, both] = cameras(stage);
    expect(alone?.zoom).toBeGreaterThan(1.5);
    expect(both?.zoom).toBeLessThan(1.4);
    expect(seen(stage, 0, 30, 55).x).toBeCloseTo(STAGE_WIDTH / 2);
    expect(seen(stage, 1, 12, 55).x).toBeCloseTo(18);
    expect(seen(stage, 1, 95, 55).x).toBeCloseTo(STAGE_WIDTH - 18);
  });

  it('stands still while the same parts move, with room for all they do', () => {
    const stage = bench([TANK], [{ p: 'p1' }, { p: 'p2', moves: [{ do: 'slide', part: 'tank', right: 40, down: 0 }] }]);
    const [first, second] = cameras(stage);
    expect(second).toEqual(first);
    expect(seen(stage, 1, 88, 55).x).toBeLessThanOrEqual(STAGE_WIDTH - 17.9);
  });

  it('lets a cloth run out of the picture, and shows what goes through it larger', () => {
    const cloth: BenchPart = { id: 'cloth', is: 'cloth', at: [50, 50], size: [90, 8] };
    const needle: BenchPart = { id: 'needle', is: 'needle', at: [50, 45], size: [6, 40] };
    expect(cameras(bench([cloth, needle], [{ p: 'p1' }]))[0]?.zoom).toBe(2);
    expect(cameras(bench([{ ...cloth, is: 'plate' }, needle], [{ p: 'p1' }]))[0]?.zoom).toBeLessThan(1.3);
  });

  it('does not step back for what still waits outside', () => {
    const key: BenchPart = { id: 'key', is: 'key', at: [130, 50], size: [24, 10] };
    const zoomOf = (parts: readonly BenchPart[]) => cameras(bench(parts, [{ p: 'p1' }]))[0]?.zoom;
    expect(zoomOf([TANK, key])).toBe(zoomOf([TANK]));
  });

  it('keeps everything under a big number', () => {
    const stage = bench([TANK], [{ p: 'p1', number: '40' }]);
    expect(seen(stage, 0, 30, 25).y).toBeGreaterThanOrEqual(-252.1);
    expect(seen(stage, 0, 30, 85).y).toBeLessThanOrEqual(-15.9);
  });

  it('comes closer to one part, and never so close that nothing else is to be seen', () => {
    const bolt: BenchPart = { id: 'bolt', is: 'block', at: [80, 80], size: [3, 3] };
    const [whole, close] = cameras(bench([TANK, bolt], [{ p: 'p1' }, { p: 'p2', close: 'bolt' }]));
    expect((close?.zoom ?? 0) / (whole?.zoom ?? 1)).toBeCloseTo(1.8);
  });
});
