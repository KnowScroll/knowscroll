import { pictureAt, prepareStaging, SKETCH_TONES, Staging, type SketchTone } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { YELLOW } from '../pen/tones.js';
import { CheckingPen } from '../test-support/checking-pen.js';
import { drawPicture } from './draw-picture.js';

const VIEW = { above: 380, titleEnds: 300, time: 1.3, more: null };
/** A block that goes down between two paragraphs, a dashed line, and a name. */
const staged = (tone: SketchTone, sheet: string) =>
  prepareStaging(
    Staging.parse({
      language: 'stage-language.v1',
      thread: 'plate',
      drawings: [],
      stages: [
        {
          kind: 'sketch',
          sheet,
          words: 'a pump, cut open',
          thread: tone === 'thread',
          beats: [
            { p: 'p1', shows: 'The plate stands high.' },
            { p: 'p2', shows: 'The plate has gone down.', number: '5 seconds' },
          ],
          drawing: {
            marks: [
              {
                ink: 'fill',
                tone,
                courses: [[[200, 80, 600, 80, 600, 280, 200, 280]], [[200, 280, 600, 280, 600, 480, 200, 480]]],
              },
              { ink: 'line', tone, width: 3, courses: [[[0, 500, 824, 500]], 0] },
              { ink: 'line', tone, width: 2, dashed: true, courses: [null, [[100, 100, 300, 120]]] },
            ],
            names: [[{ text: 'plate', at: [650, 180] }], []],
          },
        },
      ],
    }),
  );

describe('the drawing of a sketch', () => {
  it.each(SKETCH_TONES)('is whole in %s, at rest and on the way, yellow only as the thread', (tone) => {
    for (const sheet of ['paper', 'water', 'flesh', 'night'])
      for (const position of [1, 1.4, 1.9, 2]) {
        const pen = new CheckingPen();
        drawPicture(pen, pictureAt(staged(tone, sheet), position, 0), VIEW);
        expect(pen.finish()).toEqual([]);
        expect(pen.marks.some((mark) => mark.includes(YELLOW))).toBe(tone === 'thread');
      }
  });
  it('keeps its lines out of the title of a cover', () => {
    const drawn = (position: number) => {
      const pen = new CheckingPen();
      drawPicture(pen, pictureAt(staged('ink', 'paper'), position, 0), VIEW);
      expect(pen.finish()).toEqual([]);
      return pen.marks.filter((mark) => mark.startsWith('haze')).length;
    };
    expect([drawn(0), drawn(0.75), drawn(1)]).toEqual([1, 1, 0]);
  });
  it('shows as much of itself under the title as the title leaves', () => {
    const paperUnder = (titleEnds: number | null) => {
      const pen = new CheckingPen();
      drawPicture(pen, pictureAt(staged('ink', 'paper'), 0, 0), { ...VIEW, titleEnds });
      return pen.marks.filter((mark) => mark.startsWith('haze'));
    };
    expect(paperUnder(null)).toEqual([]);
    expect(paperUnder(330)).not.toEqual(paperUnder(286));
  });
  it('draws a cover smaller, names and all, when its drawing would reach into the title', () => {
    const drawn = (position: number) => {
      const pen = new CheckingPen();
      const { under, ...rest } = pictureAt(staged('ink', 'paper'), position, 0);
      if (under.kind !== 'sketch') throw new Error('no sketch');
      drawPicture(pen, { under, ...rest }, VIEW);
      const [x, y] =
        pen.marks
          .find((mark) => mark.startsWith('text plate'))
          ?.split(' ')
          .slice(2)
          .map(Number) ?? [];
      const size = pen.marks.find((mark) => mark.startsWith('scale'))?.split(' ')[1];
      return { size: Number(size), x: x ?? 0, y: y ?? 0 };
    };
    const [cover, first] = [drawn(0), drawn(1)];
    expect(cover.size).toBeLessThan(1);
    expect(first.size).toBe(1);
    // The pen writes a size down with two decimals.
    expect(cover.x - 206).toBeCloseTo((first.x - 206) * cover.size, -1);
    expect(cover.y).toBeCloseTo(first.y * cover.size, -1);
  });
  it('keeps all of its drawing under a title that is longer than most', () => {
    /** The upper edge of the block, which is the highest thing of the picture, and where the title ends. */
    const topUnder = (titleEnds: number) => {
      const pen = new CheckingPen();
      drawPicture(pen, pictureAt(staged('ink', 'paper'), 0, 0), { ...VIEW, titleEnds });
      const size = Number(
        pen.marks
          .find((mark) => mark.startsWith('scale'))
          ?.split(' ')
          .at(1),
      );
      return size * (346 - 40);
    };
    expect(topUnder(300)).toBeCloseTo(274, -1);
    for (const titleEnds of [280, 256, 230]) expect(topUnder(titleEnds)).toBeLessThan(titleEnds - 10);
    // In very large letters it ends below the middle of the picture. The drawing gets no smaller than somebody can make out.
    expect(topUnder(20)).toBeGreaterThan(130);
  });
  it('keeps the size of a low drawing, however long the title is', () => {
    const low = staged('ink', 'paper');
    const sizeAt = (titleEnds: number, position: number) => {
      const pen = new CheckingPen();
      const { under, ...rest } = pictureAt(low, position, 0);
      if (under.kind !== 'sketch') throw new Error('no sketch');
      drawPicture(pen, { under: { ...under, height: 150 }, ...rest }, { ...VIEW, titleEnds });
      return Number(pen.marks.find((mark) => mark.startsWith('scale'))?.split(' ')[1]);
    };
    expect([300, 230, 180].map((titleEnds) => sizeAt(titleEnds, 0))).toEqual([1, 1, 1]);
    expect(sizeAt(130, 0)).toBeLessThan(1);
  });
  it('puts the colour of the story in the place of yellow', () => {
    const pen = new CheckingPen();
    drawPicture(pen, { ...pictureAt(staged('thread', 'paper'), 1, 0), colour: 'red' }, VIEW);
    expect(pen.finish()).toEqual([]);
    expect(pen.marks.some((mark) => mark.includes(YELLOW))).toBe(false);
    expect(pen.marks.some((mark) => mark.includes('#D2412B'))).toBe(true);
  });
  it('writes the names of its parts, and the number of its paragraph', () => {
    const written = (position: number) => {
      const pen = new CheckingPen();
      drawPicture(pen, pictureAt(staged('ink', 'paper'), position, 0), VIEW);
      return pen.marks.filter((mark) => mark.startsWith('text')).map((mark) => mark.split(' ')[1]);
    };
    expect(written(1)).toEqual(['plate']);
    expect(written(2)).toEqual(['5']);
  });
});
