import { describe, expect, it } from 'vitest';
import { CheckingPen } from '../../test-support/checking-pen.js';
import { drawShare } from './draw-share.js';
import { MIDDLE, PEOPLE, placesFor, reachOf, type Spot } from './places.js';

const isIn = ({ x, y }: Spot, part: number): boolean => {
  const { rx, ry } = reachOf(part);
  return Math.hypot((x - MIDDLE.x) / rx, (y - MIDDLE.y) / ry) < 1;
};
/** A story that gives no year. */
const UNDATED = { year: undefined, ofToday: false, titled: 0 };

const SHARES = [
  [17, 54],
  [1, 99],
  [80, 30],
  [50, 50],
  [0, 100],
] as const;

describe('a hundred people', () => {
  it.each(SHARES)('shows exactly the share it says, from %i to %i', (from, to) => {
    const places = placesFor(from, to);
    expect(places).toHaveLength(PEOPLE);
    const insideAt = (part: number): number =>
      places.filter(({ index, inside, outside }) => isIn(index < part ? inside : outside, part)).length;
    expect([insideAt(from), insideAt(to)]).toEqual([from, to]);
  });
  it.each(SHARES)('walks from %i to %i without a flaw in the drawing', (from, to) => {
    for (const share of [0, 0.31, 0.5, 0.82, 1])
      for (const inside of ['town', 'light'] as const) {
        const pen = new CheckingPen();
        drawShare(
          pen,
          { part: { from, to, share }, inside, alpha: 1 },
          { above: 364, titleEnds: null, time: 2, more: null },
          UNDATED,
        );
        expect(pen.finish()).toEqual([]);
      }
  });
  it('writes only numbers that are true', () => {
    const numbersAt = (share: number): readonly string[] => {
      const pen = new CheckingPen();
      drawShare(
        pen,
        { part: { from: 17, to: 54, share }, inside: 'town', alpha: 1 },
        { above: 364, titleEnds: null, time: 0, more: null },
        UNDATED,
      );
      return pen.marks.filter((mark) => mark.startsWith('text')).map((mark) => mark.split(' ')[1] ?? '');
    };
    expect([numbersAt(0), numbersAt(0.5), numbersAt(1)]).toEqual([['17%'], [], ['54%']]);
  });
});
