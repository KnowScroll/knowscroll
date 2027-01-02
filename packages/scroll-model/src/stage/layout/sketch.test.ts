import { describe, expect, it } from 'vitest';
import type { SketchStage } from '../language.js';
import { SKETCH_SHEET } from '../marks.js';
import type { SketchDrawing } from '../sketch.js';
import { STAGE_WIDTH } from './measure.js';
import { pictureAt, prepareStaging } from './picture.js';
import { pastTheSides } from './sketch.js';
import { prepareSketch, sketchAt } from './sketch.js';
import { wayBetween, type Path } from './sketch-way.js';

const sketch = (drawing: SketchDrawing): SketchStage => ({
  kind: 'sketch',
  sheet: 'paper',
  words: 'a pump, cut open',
  thread: false,
  beats: drawing.names.map((_, index) => ({ p: `p${String(index + 1)}`, shows: 'The plate goes down.' })),
  drawing,
});
const framesOf = (drawing: SketchDrawing) => {
  const prepared = prepareSketch(sketch(drawing));
  return (position: number) => sketchAt(prepared, position);
};
/** A box of 100 by 40 at 100 from the left, this far down, in halves of a unit. */
const box = (top: number): number[] => [200, top, 400, top, 400, top + 80, 200, top + 80];

describe('a sketch while somebody reads', () => {
  const at = framesOf({
    marks: [
      { ink: 'fill', tone: 'ink', courses: [[box(100)], [box(300)], 0] },
      { ink: 'line', tone: 'thread', width: 3, courses: [null, [[0, 200, 300, 200]], null] },
    ],
    names: [[{ text: 'plate', at: [300, 60] }], [{ text: 'plate', at: [300, 260] }], []],
  });

  it('moves a part from its place in one paragraph to its place in the next, and back', () => {
    const top = (position: number) => at(position).marks[0]?.paths[0]?.[0]?.[1];
    expect(top(0)).toBe(-346 + 50);
    expect(top(0.5)).toBe(-346 + 100);
    expect(top(1)).toBe(-346 + 150);
    expect(top(2)).toBe(top(0));
  });

  it('lets a part come and go, and draws no part that is not there', () => {
    expect(at(0).marks).toHaveLength(1);
    expect(at(1).marks).toHaveLength(2);
    expect(at(0.75).marks[1]?.alpha).toBeLessThan(1);
    expect(at(2).marks).toHaveLength(1);
  });

  it('carries a name along with its part', () => {
    const [first, half, second] = [at(0), at(0.5), at(1)].map(({ names }) => names[0]?.y ?? 0);
    expect(half).toBeCloseTo(((first ?? 0) + (second ?? 0)) / 2);
    expect(at(0.5).names).toHaveLength(1);
  });

  it('lets what reaches the edge of the sheet go on past the edge of the picture', () => {
    expect(at(1).marks[1]?.paths[0]?.[0]?.[0]).toBeLessThan(-20);
  });

  it('leaves a star at the edge as small as it is', () => {
    const star = [560, 1, 569, 1, 569, 10, 560, 10];
    const [path] =
      framesOf({ marks: [{ ink: 'fill', tone: 'pale', courses: [[star]] }], names: [[]] })(0).marks[0]?.paths ?? [];
    const heights = (path ?? []).map(([, y]) => y);
    expect(Math.max(...heights) - Math.min(...heights)).toBe(4.5);
  });
});

describe('a sketch on the cover', () => {
  const coversOf = (marks: SketchDrawing['marks']) => {
    const staging = prepareStaging({
      language: 'stage-language.v1',
      thread: 'plate',
      colour: 'yellow',
      drawings: [],
      stages: [sketch({ marks, names: [[]] })],
    });
    return [0, 0.75, 1].map((position) => {
      const { under } = pictureAt(staging, position);
      if (under.kind !== 'sketch') throw new Error('no sketch');
      return under;
    });
  };
  const boxAt = (top: number): SketchDrawing['marks'][number] => ({ ink: 'fill', tone: 'ink', courses: [[box(top)]] });

  it('leaves the place of the title free until the title has gone', () => {
    expect(coversOf([boxAt(100)]).map(({ titled }) => titled)).toEqual([1, expect.closeTo(0.5), 0]);
  });

  it('says how high it reaches, and counts no wall that goes on past the upper edge', () => {
    const wall: SketchDrawing['marks'][number] = { ink: 'fill', tone: 'sand', courses: [[box(0)]] };
    // The box begins 10 under the upper edge of the sheet, which is 346 above the ground.
    expect(coversOf([boxAt(20), wall])[0]?.height).toBeCloseTo(336);
    expect(coversOf([boxAt(200), wall])[0]?.height).toBeCloseTo(246);
  });

  it('still reaches both sides of the picture, however small it is drawn', () => {
    const ground: SketchDrawing['marks'][number] = {
      ink: 'line',
      tone: 'ink',
      width: 3,
      courses: [[[0, 3, 2 * SKETCH_SHEET.width, 3]]],
    };
    const paths = coversOf([ground])[0]?.marks[0]?.paths ?? [];
    expect(pastTheSides(paths, 1)).toBe(paths);
    for (const size of [1, 0.8, 0.6, 0.4]) {
      const ends = pastTheSides(paths, size)[0]?.map(([x]) => STAGE_WIDTH / 2 + (x - STAGE_WIDTH / 2) * size) ?? [];
      expect(ends[0]).toBeLessThan(0);
      expect(ends[1]).toBeGreaterThan(STAGE_WIDTH);
    }
  });
});

describe('the names on a sketch', () => {
  it('stay inside the picture and never lie over each other', () => {
    const names = ['outside air', 'cold chamber', 'piston'].map((text) => ({
      text,
      at: [800, 100] as [number, number],
    }));
    const [one, two, three] = framesOf({ marks: [{ ink: 'fill', tone: 'ink', courses: [[box(0)]] }], names: [names] })(
      0,
    ).names;
    expect([one, two, three].every((name) => name !== undefined && name.x < 412)).toBe(true);
    const heights = [one, two, three].map((name) => name?.y ?? 0).sort((a, b) => a - b);
    expect((heights[1] ?? 0) - (heights[0] ?? 0)).toBeGreaterThanOrEqual(27);
    expect((heights[2] ?? 0) - (heights[1] ?? 0)).toBeGreaterThanOrEqual(27);
  });
});

describe('the way from one course to the next', () => {
  const spoke: Path = [
    [100, 100],
    [140, 100],
  ];
  const turnedAbout = (angle: number): Path =>
    spoke.map(([x]) => [100 + (x - 100) * Math.cos(angle), 100 + (x - 100) * Math.sin(angle)]);

  it('turns what was turned, so that a wheel stays as large as it is', () => {
    const way = wayBetween([spoke], [turnedAbout(Math.PI / 2)]);
    const [[start, end] = []] = way?.(0.5) ?? [];
    expect(start?.[0]).toBeCloseTo(100);
    expect(Math.hypot((end?.[0] ?? 0) - 100, (end?.[1] ?? 0) - 100)).toBeCloseTo(40);
  });

  it('is none between two courses with other corners', () => {
    expect(wayBetween([spoke], [[...spoke, [150, 90]]])).toBeNull();
  });
});
