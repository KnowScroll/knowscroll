import { describe, expect, it } from 'vitest';
import { readThing } from '../thing-maker.js';
import { CANVAS, Recorded, recordProgram } from './record-program.js';
import { replay, type DrawnPicture } from './replay.js';
import { readSketch, type SketchToDraw } from './sketch-writer.js';
import { toDrawing } from './to-drawing.js';

const run = (body: string, pictures = 1): Recorded =>
  Recorded.parse(recordProgram({ program: `function draw(ctx, u) { ${body} }`, pictures, canvas: CANVAS }));
function drawn(body: string, pictures = 1): readonly DrawnPicture[] {
  const recorded = run(body, pictures);
  if (recorded.kind === 'stopped') throw new Error(recorded.why);
  return recorded.pictures.map(replay);
}
const pathsOf = (body: string) =>
  drawn(body).flatMap(({ marks }) =>
    marks.flatMap(({ paths }) => paths.map((path) => path.map((spot) => spot.map((value) => Math.round(value) + 0)))),
  );
const wanted: SketchToDraw = {
  stage: {
    kind: 'sketch',
    sheet: 'paper',
    words: 'a net of dots',
    thread: false,
    beats: [{ p: 'p1', shows: 'A net.' }],
  },
  story: {
    title: 'The net',
    pages: [{ id: 'p1', text: 'A net.', see: 'A net.', quote: false }],
    thread: { object: 'the net', opens: '', closes: '' },
  },
  before: null,
  bytes: 60_000,
};

describe('a shape that reaches over the sheet', () => {
  it('is kept as far as the sheet goes, when all its corners lie outside', () => {
    const ground = [
      [0, 220],
      [412, 220],
      [412, 340],
      [0, 340],
    ];
    expect(pathsOf('ctx.fillRect(-10, 220, 432, 130);')).toEqual([ground]);
    expect(pathsOf('ctx.fillRect(-9000, 220, 18000, 9000);')).toEqual([ground]);
  });
  it('keeps its slope', () => {
    expect(pathsOf('ctx.beginPath(); ctx.moveTo(-588, 0); ctx.lineTo(1412, 400); ctx.stroke();')).toEqual([
      [
        [0, 118],
        [412, 200],
      ],
    ]);
  });
  it('is not there when only its box touches the sheet, or when it runs all round it', () => {
    expect(pathsOf('ctx.beginPath(); ctx.moveTo(-100, 50); ctx.lineTo(50, -100); ctx.stroke();')).toEqual([]);
    expect(pathsOf('ctx.strokeRect(-5, -5, 422, 350);')).toEqual([]);
  });
  it('comes as more than one mark when it crosses the sheet more often than a mark holds lines', () => {
    const [picture] = drawn(
      'ctx.beginPath(); for (let i = 0; i < 31; i++) ctx.lineTo(i % 2 ? 422 : -10, i * 10); ctx.stroke();',
    );
    expect(picture?.marks.map(({ paths }) => paths.length)).toEqual([24, 6]);
    expect(new Set(picture?.marks.map(({ key }) => key)).size).toBe(2);
  });
  it('moves on as one part in the next picture', () => {
    const { marks } = toDrawing(drawn('ctx.fillRect(-10, [220, 180][u], 432, 200);', 2), '');
    expect(marks.map(({ courses }) => courses)).toEqual([
      [[[0, 440, 824, 440, 824, 680, 0, 680]], [[0, 360, 824, 360, 824, 680, 0, 680]]],
    ]);
  });
});

describe('the place in the program that made a mark', () => {
  it('is never longer than we can use, whatever the program makes of its own stack', () => {
    const recorded = run(`const before = Error.prepareStackTrace;
      Error.prepareStackTrace = () => '<anonymous>:' + '1'.repeat(50000) + ':1';
      ctx.fillRect(20, 20, 30, 30);
      Error.prepareStackTrace = before;`);
    expect(JSON.stringify(recorded).length).toBeLessThan(400);
  });
  it('is not read when it is longer than that', () => {
    const from = (place: string) =>
      Recorded.safeParse({ kind: 'drawn', pictures: [[['fillRect', place, 1, 2, 3, 4]]] });
    expect(from('12:34<5:6').success).toBe(true);
    expect(from('1'.repeat(50_000)).success).toBe(false);
  });
});

describe('a program that draws far too much', () => {
  /** Every mark asks where in the program it was made, which is slow in a test: so there are only a few more than the limits allow. */
  const dots = (more: string, count: number): string => `for (let i = 0; i < ${String(count)}; i++) { ${more} }`;
  const oneDot = 'ctx.moveTo(23 + i % 380, 20); ctx.arc(20 + i % 380, 20 + i % 300, 3, 0, 7);';
  const TOO_MUCH = {
    'one shape of many dots': `ctx.beginPath(); ${dots(oneDot, 1200)} ctx.fill();`,
    'a shape filled again and again': `ctx.beginPath(); ${dots(oneDot, 900)} ${dots('ctx.fill();', 50)}`,
    'many small boxes': dots('ctx.fillRect(20 + i % 380, 20 + i % 300, 4, 4);', 1100),
    'one line without an end': `ctx.beginPath(); ${dots('ctx.lineTo(200 + Math.cos(i) * i / 50, 170 + Math.sin(i) * i / 50);', 4100)} ctx.stroke();`,
  };
  it.each(Object.entries(TOO_MUCH))('is told so for a sketch and for a thing: %s', (_, body) => {
    const sketch = readSketch(run(body), wanted);
    expect(sketch.ok ? '' : sketch.faults[0]?.problem).toMatch(/more than \d+/u);
    const lamp = { id: 'lamp.v1', thing: { words: 'an oil lamp', height: 14, rest: 'table' as const }, thread: false };
    expect(readThing(run(body), lamp).ok).toBe(false);
  });
});
