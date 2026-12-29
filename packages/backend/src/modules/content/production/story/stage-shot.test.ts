import { describe, expect, it } from 'vitest';
import { tidyShot } from './stage-shot.js';

const ON_STAGE = ['lamp', 'keeper', 'boat'];
const tidied = (beat: object) => tidyShot({ p: 'p1', ...beat }, ON_STAGE);

describe('a shot whose things stand in the wrong places', () => {
  it('puts two that meet left and right', () => {
    const both = { p: 'p1', shot: 'meet', left: 'larva', right: 'man' };
    expect(tidied({ shot: 'meet', main: 'larva', right: 'man' })).toEqual(both);
    expect(tidied({ shot: 'meet', left: 'larva', main: 'man' })).toEqual(both);
    expect(tidied({ shot: 'meet', things: ['larva', 'man'] })).toEqual(both);
  });
  it('shows alone what nothing stands beside', () => {
    const alone = { p: 'p1', shot: 'alone', main: 'lamp' };
    expect(tidied({ shot: 'beside', main: 'lamp' })).toEqual(alone);
    expect(tidyShot({ p: 'p1', shot: 'wide', main: 'lamp' }, ['1', '2', '3', '4', '5', '6'])).toEqual(alone);
  });
  it('lets a wide view that lists nothing show the whole stage', () => {
    expect(tidied({ shot: 'wide' })).toEqual({ p: 'p1', shot: 'wide', things: ON_STAGE });
  });
  it('takes the wide view of a row with a crowd in it', () => {
    const row = { p: 'p1', shot: 'line-up', things: ['keeper', 'boat'] };
    expect(tidyShot(row, ON_STAGE, ['boat'])).toEqual({ ...row, shot: 'wide' });
    expect(tidyShot(row, ON_STAGE, ['lamp'])).toEqual(row);
  });
  it('leaves a right shot, and one it cannot read, as they are', () => {
    for (const beat of [
      { shot: 'close', main: 'lamp', part: 'flame' },
      { shot: 'alone' },
      { shot: 'hold' },
      { shot: 'zoom' },
    ])
      expect(tidied(beat)).toEqual({ p: 'p1', ...beat });
  });
});
