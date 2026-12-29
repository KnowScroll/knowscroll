import { isOfYear, pictureAt, prepareStaging, Staging, yearsOf } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { CheckingPen } from '../test-support/checking-pen.js';
import { drawPassersBy, passersByOf } from './draw-passers-by.js';

/** A square with a tree, in a given year or in none. */
function square(year?: number, things: object = {}) {
  const staging = Staging.parse({
    language: 'stage-language.v1',
    thread: 'tree',
    drawings: [],
    stages: [
      {
        kind: 'scene',
        place: 'square',
        light: 'day',
        ...(year === undefined ? {} : { year }),
        things: { tree: { is: 'tree' }, ...things },
        beats: [{ p: 'p1', shot: 'alone', main: 'tree' }],
      },
    ],
  });
  const { under } = pictureAt(prepareStaging(staging), 1);
  if (under.kind !== 'scene') throw new Error('not a scene');
  return under;
}

function drawn(year?: number): string {
  const pen = new CheckingPen();
  drawPassersBy(pen, square(year), { above: 412, titleEnds: null, time: 3, more: null });
  expect(pen.finish()).toEqual([]);
  return pen.marks.join('\n');
}

describe('who passes by', () => {
  it('is dressed for the year the stage plays in', () => {
    expect(new Set([drawn(1780), drawn(1880), drawn(2005)]).size).toBe(3);
    expect(passersByOf(square(1780))).toEqual(['man-1700s', 'woman-1700s', 'man-1700s', 'woman-1700s', 'man-1700s']);
    expect(passersByOf(square(1880))).toEqual(['gentleman', 'woman', 'worker', 'lady', 'man']);
    expect(passersByOf(square(2005)).every((look) => look.startsWith('modern-'))).toBe(true);
    expect(passersByOf(square(1200))).toContain('villager');
    expect(passersByOf(square(1840))).toContain('lady-1800s');
  });

  it('is nobody of another time, in any year', () => {
    for (let year = -500; year <= 2030; year += 1) {
      const wrong = passersByOf(square(year)).filter((look) => !isOfYear(yearsOf('person', look), year));
      expect(wrong, String(year)).toEqual([]);
    }
  });

  it('is nobody at all before the time of the first villagers', () => {
    expect(passersByOf(square(-44))).toEqual([]);
    expect(drawn(-44)).not.toContain('sprite');
  });

  it('without a year is of the nineteenth century, unless something of today stands there', () => {
    expect(passersByOf(square())).toContain('gentleman');
    const withCar = square(undefined, { car: { is: 'car', look: 'modern' } });
    expect(passersByOf(withCar)).not.toContain('gentleman');
    expect(passersByOf(withCar)).toContain('modern-man');
  });
});
