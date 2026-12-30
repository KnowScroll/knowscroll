import { pictureAt, prepareStaging, Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { drawPicture } from '../frame/draw-picture.js';
import { CheckingPen } from '../test-support/checking-pen.js';

describe('a port', () => {
  it.each([
    ['at the sea', 'coast-north', 3],
    ['inland', 'inland', 0],
  ] as const)('is drawn %s', (_, land, ships) => {
    const marksOf = (as: 'port' | 'town'): readonly string[] => {
      const staging = Staging.parse({
        language: 'stage-language.v1',
        thread: 'one',
        drawings: [],
        stages: [
          {
            kind: 'map',
            land,
            light: 'day',
            places: { one: { name: 'Alexandria', where: 'north', as } },
            beats: [{ p: 'p1', show: ['one'] }],
          },
        ],
      });
      const pen = new CheckingPen();
      drawPicture(pen, pictureAt(prepareStaging(staging), 1), { above: 380, titleEnds: 300, time: 0, more: null });
      expect(pen.finish()).toEqual([]);
      return pen.marks;
    };
    // A town of the same land has the same houses and no ships. A ship is a hull and a sail.
    const fills = (marks: readonly string[]): number => marks.filter((mark) => mark.startsWith('fill ')).length;
    expect(fills(marksOf('port')) - fills(marksOf('town'))).toBe(ships * 2);
  });
});
