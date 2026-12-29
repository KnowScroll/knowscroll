import { THINGS } from '@knowscroll/scroll-model/stage';
import { describe, expect, it } from 'vitest';
import { DARK_TONES } from '../../pen/tones.js';
import { CheckingPen } from '../../test-support/checking-pen.js';
import { drawPerson } from './index.js';

/** The room a figure has in a crowd, and as much again at each side as a sleeper's pillow takes. */
const BOX = { left: -34, top: -68, width: 68, height: 72 };
const CASES = ['soldier-1800s', 'lady-1800s'].flatMap((look) =>
  THINGS.person.states.map((state) => [look, state] as const),
);

describe('the figures of the nineteenth century', () => {
  it.each(CASES)('keeps %s in the box while %s', (look, state) => {
    for (const share of [1, 0.4]) {
      const pen = new CheckingPen();
      pen.sprite(`${look} ${state} ${String(share)}`, BOX, 1, (sheet) =>
        drawPerson(sheet, {
          look,
          is: (asked) => (asked === state ? share : asked === 'standing' ? 1 - share : 0),
          time: 0.7,
          travelled: 11,
          seed: 0,
          tones: DARK_TONES,
        }),
      );
      expect(pen.finish()).toEqual([]);
    }
  });
});
