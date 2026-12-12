import { describe, expect, it } from 'vitest';
import { admission } from './admission.js';

const none = new Set<string>();

describe('who is let into a room that opens or is open', () => {
  it('lets in everyone who said yes when nobody is in a block with the person whose scope decides', () => {
    expect(admission({ me: 'b', waiting: ['a', 'b'], members: [], blockedWithMe: none })).toEqual({
      accepted: ['a', 'b'],
      meIn: true,
    });
  });

  it('keeps out the person whose scope decides when a member is in a block with them, either way', () => {
    expect(admission({ me: 'c', waiting: ['c'], members: ['a', 'b'], blockedWithMe: new Set(['b']) })).toEqual({
      accepted: [],
      meIn: false,
    });
  });

  it('keeps out whoever answered later when two yes-sayers are in a block, so the pair never sits together', () => {
    // `me` answered after `a`: `a` is in already, so `me` is not.
    expect(admission({ me: 'b', waiting: ['a', 'b'], members: [], blockedWithMe: new Set(['a']) })).toEqual({
      accepted: ['a'],
      meIn: false,
    });
    // `me` answered first: the later yes-sayer is the one kept out.
    expect(admission({ me: 'a', waiting: ['a', 'b'], members: [], blockedWithMe: new Set(['b']) })).toEqual({
      accepted: ['a'],
      meIn: true,
    });
  });

  it('keeps out a yes-sayer who is in a block with the person who is already a member', () => {
    expect(admission({ me: 'a', waiting: ['b'], members: ['a'], blockedWithMe: new Set(['b']) })).toEqual({
      accepted: [],
      meIn: false,
    });
  });

  it('judges only the pairs the deciding person is in: others it cannot see are let in', () => {
    expect(admission({ me: 'c', waiting: ['a', 'b', 'c'], members: [], blockedWithMe: none })).toEqual({
      accepted: ['a', 'b', 'c'],
      meIn: true,
    });
  });
});
