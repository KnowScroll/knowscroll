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
