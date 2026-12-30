import { describe, expect, it } from 'vitest';
import { CheckingPen } from '../test-support/checking-pen.js';
import { crowd } from '../things/crowd.js';
import { DARK_TONES } from '../pen/tones.js';
import { castOfYear, fits } from './cast-of-year.js';
import { drawShare } from './share/draw-share.js';

const EVERYBODY = ['man', 'woman', 'worker', 'lady', 'boy', 'gentleman', 'old-man'];

/** Who was drawn, read from the names of the sprites. */
const drawnAs = (marks: readonly string[], before: string): ReadonlySet<string> =>
  new Set(
    marks.flatMap((mark) => (mark.startsWith(`sprite ${before} `) ? [mark.split(before)[1]!.split(' ')[1]!] : [])),
  );

function hundred(year?: number): ReadonlySet<string> {
  const pen = new CheckingPen();
  const share = { part: { from: 40, to: 40, share: 0 }, inside: 'light' as const, alpha: 1 };
  drawShare(pen, share, { above: 364, titleEnds: null, time: 0, more: null }, { year, ofToday: false, titled: 0 });
  expect(pen.finish()).toEqual([]);
  return drawnAs(pen.marks, 'one of a hundred');
}

function mix(look: string, year?: number, count = 40): ReadonlySet<string> {
  const pen = new CheckingPen();
  crowd(pen, {
    time: 0,
    is: (state) => (state === 'standing' ? 1 : 0),
    look,
    count,
    sign: '',
    thread: false,
    moving: 0,
    travelled: 0,
    detail: 1,
    tones: DARK_TONES,
    seed: 0,
    year,
  });
  expect(pen.finish()).toEqual([]);
  return drawnAs(pen.marks, 'crowd');
}

describe('the people nobody names', () => {
  it('are there in every year a stage may give, and each is of it', () => {
    for (let year = -10_000; year <= 2100; year += 1) {
      const cast = castOfYear(EVERYBODY, { year, ofToday: false });
      expect(cast.length, String(year)).toBeGreaterThan(0);
      expect(
        cast.filter((look) => !fits(look, year)),
        String(year),
      ).toEqual([]);
    }
  });

  it('dress the hundred for the year', () => {
    expect(hundred(1840)).toContain('lady-1800s');
    expect(hundred(1780)).toContain('man-1700s');
    expect(hundred(1780)).not.toContain('gentleman');
    expect(hundred(1880)).toContain('lady');
    expect([...hundred(2005)].every((who) => who.startsWith('modern-'))).toBe(true);
    expect(hundred()).toContain('lady');
  });

  it('leave out of a mixed crowd whoever is not of the year', () => {
    expect(mix('people', 1855)).not.toContain('lady');
    expect(mix('women', 1855)).not.toContain('lady');
    expect(mix('women', 1900)).toContain('lady');
    expect(mix('women')).toContain('lady');
  });

  it('make gentlemen of any time men of one standing, never a draw from the street', () => {
    for (const year of [-200, 100, 1200, 1760, 1860, 1945, 2000])
      expect(mix('gentlemen', year).size, String(year)).toBe(1);
    expect([...mix('gentlemen', 1760)]).toEqual(['man-1700s']);
    expect([...mix('gentlemen')]).toEqual(['gentleman']);
  });

  it('make two of a street a man and a woman, so that the words of the crowd hold for a few', () => {
    expect([...mix('people', undefined, 2)]).toEqual(['man', 'woman']);
  });

  it('keep a mix whole that the year would leave empty', () => {
    expect(mix('people-1700s', 1845)).toEqual(mix('people-1700s'));
  });
});
