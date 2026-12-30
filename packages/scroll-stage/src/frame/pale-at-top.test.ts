import { pictureAt, prepareStaging, Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { isPaleAtTop } from './pale-at-top.js';

const cover = (place: string, light: string, weather = 'clear') =>
  pictureAt(
    prepareStaging(
      Staging.parse({
        language: 'stage-language.v1',
        thread: 'lamp',
        drawings: [],
        stages: [
          {
            kind: 'scene',
            place,
            light,
            weather,
            things: { lamp: { is: 'lamp' } },
            beats: [{ p: 'p1', shot: 'alone', main: 'lamp' }],
          },
        ],
      }),
    ),
    0,
    0,
  );

describe('the top of a picture, where the title of a cover and the clock of a phone stand', () => {
  it('is pale by day and at dawn, indoors and out', () => {
    for (const [place, light] of [
      ['road', 'day'],
      ['road', 'dawn'],
      ['study', 'day'],
    ] as const)
      expect(isPaleAtTop(cover(place, light)), `${place} by ${light}`).toBe(true);
  });
  it('is dark in the evening, at night and under smoke', () => {
    expect(isPaleAtTop(cover('road', 'dusk'))).toBe(false);
    expect(isPaleAtTop(cover('study', 'night'))).toBe(false);
    expect(isPaleAtTop(cover('street', 'day', 'smoke'))).toBe(false);
  });
  it('is dark behind a quotation by day, and pale at night where a hundred people stand on paper', () => {
    const told = prepareStaging(
      Staging.parse({
        language: 'stage-language.v1',
        thread: 'lamp',
        drawings: [],
        stages: ['day', 'night'].map((light) => ({
          kind: 'scene',
          place: 'road',
          light,
          things: { lamp: { is: 'lamp' } },
          beats: [
            { p: `${light}1`, shot: 'alone', main: 'lamp' },
            { p: `${light}2`, ...(light === 'day' ? { shot: 'quote' } : { shot: 'share', part: 17, inside: 'town' }) },
          ],
        })),
      }),
    );
    expect([1, 2, 3, 4].map((position) => isPaleAtTop(pictureAt(told, position)))).toEqual([true, false, false, true]);
  });
});
