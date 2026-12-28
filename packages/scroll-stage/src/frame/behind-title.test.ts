import { pictureAt, prepareStaging, Staging } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { isPaleBehindTitle } from './behind-title.js';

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

describe('what lies behind the title of a cover', () => {
  it('is pale by day and at dawn, indoors and out', () => {
    for (const [place, light] of [
      ['road', 'day'],
      ['road', 'dawn'],
      ['study', 'day'],
    ] as const)
      expect(isPaleBehindTitle(cover(place, light)), `${place} by ${light}`).toBe(true);
  });
  it('is dark in the evening, at night and under smoke', () => {
    expect(isPaleBehindTitle(cover('road', 'dusk'))).toBe(false);
    expect(isPaleBehindTitle(cover('study', 'night'))).toBe(false);
    expect(isPaleBehindTitle(cover('street', 'day', 'smoke'))).toBe(false);
  });
});
