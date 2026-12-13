import { describe, expect, it } from 'vitest';
import { RULES, isRoomKind, kindsWithResidents } from './kinds.js';

describe('the rule set of each room kind', () => {
  it('is exactly the design table', () => {
    expect(RULES).toEqual({
      engine: {
        join: 'engine',
        invite: 'none',
        residents: true,
        care: 'operator',
        maxMembers: 8,
        restAfterDays: 21,
        wakeOnMessage: true,
        perPerson: 3,
      },
      private: {
        join: 'invite',
        invite: 'members',
        residents: false,
        care: 'maker',
        maxMembers: 20,
        restAfterDays: null,
        wakeOnMessage: false,
        perMaker: 5,
      },
      library: {
        join: 'open',
        invite: 'none',
        residents: true,
        care: 'moderator',
        maxMembers: null,
        restAfterDays: null,
        wakeOnMessage: false,
      },
    });
  });

  it('gives residents to every kind but a private room', () => {
    expect(kindsWithResidents()).toEqual(['engine', 'library']);
  });

  it('knows its own words and no others', () => {
    expect(['engine', 'private', 'library'].every(isRoomKind)).toBe(true);
    expect(isRoomKind('public')).toBe(false);
    expect(isRoomKind(undefined)).toBe(false);
  });
});
