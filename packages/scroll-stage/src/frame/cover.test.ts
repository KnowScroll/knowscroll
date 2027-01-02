import { pictureAt, prepareStaging, Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { CheckingPen } from '../test-support/checking-pen.js';
import { MORE_ART } from '../things/more.js';
import { drawPicture } from './draw-picture.js';

const TITLE_ENDS = 300;
const staged = (stage: object) =>
  prepareStaging(Staging.parse({ language: 'stage-language.v1', thread: 'one', drawings: [], stages: [stage] }));
const SHARE = staged({
  kind: 'scene',
  place: 'field',
  light: 'day',
  things: { one: { is: 'person' } },
  beats: [{ p: 'p1', shot: 'share', part: 17, inside: 'town' }],
});
const MAP = staged({
  kind: 'map',
  land: 'inland',
  light: 'day',
  places: { one: { name: 'London', where: 'north', as: 'city' }, two: { name: 'Dover', where: 'south', as: 'port' } },
  beats: [{ p: 'p1', show: ['one', 'two'] }],
});
/** Everything the picture is made of at this reading position, in words. 0 is the cover, at 1 its title has gone. */
function drawn(staging: ReturnType<typeof staged>, position: number, titleEnds = TITLE_ENDS): readonly string[] {
  const pen = new CheckingPen();
  drawPicture(pen, pictureAt(staging, position), { above: 480, titleEnds, time: 0, more: MORE_ART });
  expect(pen.finish()).toEqual([]);
  return pen.marks;
}
const isPaperOverTitle = (mark: string): boolean =>
  mark.startsWith('haze') && mark.includes(`-${String(TITLE_ENDS)}.00`);

describe('what stands under the title of a cover', () => {
  it.each([
    ['a share', SHARE],
    ['a map', MAP],
  ])('is %s under plain paper until the title goes', (_, staging) => {
    expect([0, 0.75, 1].map((at) => drawn(staging, at).filter(isPaperOverTitle).length)).toEqual([1, 1, 0]);
  });
  it('writes the percentage of a share when the title has gone, as it does with every large number', () => {
    const written = (at: number): boolean => drawn(SHARE, at).some((mark) => mark.startsWith('text 17%'));
    expect([written(0), written(0.75), written(1)]).toEqual([false, true, true]);
  });
  it('draws a share smaller from the middle of the ground, and at its full size when the title has gone', () => {
    const sizeAt = (at: number, titleEnds?: number): number =>
      Number(
        drawn(SHARE, at, titleEnds)
          .find((mark) => mark.startsWith('scale'))
          ?.split(' ')[1],
      );
    expect(sizeAt(0)).toBeLessThan(sizeAt(0.75));
    expect(sizeAt(0.75)).toBeLessThan(1);
    expect(sizeAt(1)).toBe(1);
    // And smaller again under a title that is longer than most.
    expect(sizeAt(0, 256)).toBeLessThan(sizeAt(0));
    expect(sizeAt(1, 256)).toBe(1);
  });
  it('draws all of a map under a title that is longer than most', () => {
    const north = MAP.stages[0]?.stage;
    if (north?.kind !== 'map') throw new Error('no map');
    const highestUnder = (titleEnds: number): number => {
      const [move, zoom, back] = drawn(MAP, 0, titleEnds)
        .filter((mark) => /^(translate|scale) /.test(mark))
        .map((mark) => Number(mark.split(' ').at(-1)));
      const spot = north.map.spots.get('one')?.y ?? NaN;
      // The houses of a city stand about this high above its spot, for the place that the story is about.
      return -((move ?? NaN) + (spot - 58 + (back ?? NaN)) * (zoom ?? NaN));
    };
    expect(highestUnder(300)).toBeLessThan(290);
    for (const titleEnds of [270, 256, 240]) expect(highestUnder(titleEnds)).toBeLessThan(titleEnds);
    expect(highestUnder(240)).toBeLessThan(highestUnder(300));
  });
});
