import { pictureAt, prepareStaging, Staging, STAGE_LANGUAGE_VERSION, type Stage } from '@knowscroll/scroll-model/stage';
import { expect, test } from 'vitest';
import { SvgPen } from '../pen/svg-pen.js';
import { CheckingPen } from '../test-support/checking-pen.js';
import { MORE_ART } from '../things/more.js';
import { needsMoreThings } from '../things/more-names.js';
import { canDrawPicture, drawPicture } from './draw-picture.js';

/** First a coach alone on the road, then a table with a lamp in a room. */
const stagingOf = (...kinds: ('coach' | 'table')[]) =>
  Staging.parse({
    language: STAGE_LANGUAGE_VERSION,
    thread: 'it',
    drawings: [],
    stages: kinds.map((is) => ({
      kind: 'scene',
      place: is === 'coach' ? 'road' : 'room',
      light: 'day',
      things: { it: { is } },
      beats: [{ shot: 'alone', p: `about-${is}`, main: 'it' }],
    })),
  });
const both = prepareStaging(stagingOf('coach', 'table'));
const COACH = 1;
const TABLE = 2;
const HALF_TORN = 1.5;
const draw = (position: number, more: typeof MORE_ART | null) => {
  const pen = new SvgPen({ display: 'display', text: 'text' });
  drawPicture(pen, pictureAt(both, position), { above: 380, titleEnds: null, time: 0, more });
  return pen.toString(390, 440, 380);
};

test.each(['office', 'workshop', 'factory', 'room'])(
  'no edge of the ceiling runs through the title of a cover in the %s',
  (place) => {
    const room = prepareStaging({
      ...stagingOf('coach'),
      stages: stagingOf('coach').stages.map((stage) => ({ ...stage, place }) as Stage),
    });
    const paper = (position: number) => {
      const pen = new CheckingPen();
      drawPicture(pen, pictureAt(room, position), { above: 480, titleEnds: 300, time: 0, more: MORE_ART });
      expect(pen.finish()).toEqual([]);
      return pen.marks.filter((mark) => mark.startsWith('haze') && mark.includes('-300.00')).length;
    };
    expect([paper(0), paper(0.75), paper(1)]).toEqual([1, 1, 0]);
  },
);

test('a number in a room is one drawing with its border, and outside it has none', () => {
  const sheetsOfNumbers = (is: 'coach' | 'table') => {
    const staging = stagingOf(is);
    const [stage] = staging.stages;
    if (stage?.kind !== 'scene') throw new Error('a scene was asked for');
    const numbered = { ...stage, beats: stage.beats.map((beat) => ({ ...beat, number: '38,100' })) };
    const pen = new CheckingPen();
    drawPicture(pen, pictureAt(prepareStaging({ ...staging, stages: [numbered] }), 1), {
      above: 480,
      titleEnds: null,
      time: 0,
      more: MORE_ART,
    });
    expect(pen.finish()).toEqual([]);
    return pen.marks.filter((mark) => mark.startsWith('sprite') && mark.includes('number 38,100')).length;
  };
  expect(sheetsOfNumbers('table')).toBe(1);
  expect(sheetsOfNumbers('coach')).toBe(0);
});

test('only a staging with an object or a machine in it needs their file', () => {
  expect(needsMoreThings(stagingOf('coach'))).toBe(false);
  expect(needsMoreThings(stagingOf('coach', 'table'))).toBe(true);
});

test('without that file a picture can be drawn that shows none of them, and it is the same picture', () => {
  expect(canDrawPicture(pictureAt(both, COACH), null)).toBe(true);
  expect(draw(COACH, null)).toBe(draw(COACH, MORE_ART));
});

test('a picture that shows one is never drawn without it, not even while it tears in', () => {
  for (const position of [HALF_TORN, TABLE]) {
    expect(canDrawPicture(pictureAt(both, position), null)).toBe(false);
    expect(() => draw(position, null)).toThrow('the drawing of a table is not loaded');
    expect(canDrawPicture(pictureAt(both, position), MORE_ART)).toBe(true);
    expect(() => draw(position, MORE_ART)).not.toThrow();
  }
});
