import { describe, expect, it } from 'vitest';
import { tidyShot, type OnStage } from './stage-shot.js';

const ON_STAGE: OnStage = new Map([
  ['lamp', 'lamp'],
  ['keeper', 'person'],
  ['boat', 'boat'],
]);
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
    const six: OnStage = new Map(['1', '2', '3', '4', '5', '6'].map((id) => [id, undefined]));
    expect(tidied({ shot: 'beside', main: 'lamp' })).toEqual(alone);
    expect(tidyShot({ p: 'p1', shot: 'wide', main: 'lamp' }, six)).toEqual(alone);
  });
  it('lets a wide view that lists nothing show the whole stage', () => {
    expect(tidied({ shot: 'wide' })).toEqual({ p: 'p1', shot: 'wide', things: ['lamp', 'keeper', 'boat'] });
  });
  it('takes the wide view of a row in which something would have the wrong size', () => {
    const row = (...things: string[]) => ({ p: 'p1', shot: 'line-up', things });
    expect(tidied(row('keeper', 'boat'))).toEqual({ ...row('keeper', 'boat'), shot: 'wide' });
    expect(tidied(row('lamp', 'boat'))).toEqual(row('lamp', 'boat'));
    expect(tidied(row('lamp', 'keeper'))).toEqual(row('lamp', 'keeper'));
    expect(tidyShot(row('lamp', 'men'), new Map([...ON_STAGE, ['men', 'crowd']]))).toMatchObject({ shot: 'wide' });
    expect(tidyShot(row('keeper', 'cot'), new Map([...ON_STAGE, ['cot', 'bed']]))).toMatchObject({ shot: 'wide' });
  });
  it('leaves a row that is too long for the wide view to the writer', () => {
    const things = ['lamp', 'keeper', 'boat', 'a', 'b', 'c'];
    expect(tidied({ shot: 'line-up', things })).toEqual({ p: 'p1', shot: 'line-up', things });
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
