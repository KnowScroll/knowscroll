import { createAccountScope, memoryStore } from '@knowscroll/client-core';
import { AWAY_MS, awayTitle, markAwayShown, quietLine, readAway } from './universe-away';
import { ABSENCE_MS, saveUniverseMemory } from './universe-memory';
import { fixtureAccount } from './universe.fixture';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 30, 12);

function scopeSeenAt(seenAt: number | undefined) {
  const scope = createAccountScope({
    account: fixtureAccount,
    baseUrl: 'https://away.fixture.test',
    store: memoryStore(),
    authorization: () => undefined,
    fetch: () => Promise.resolve(new Response('{}')),
  });
  if (seenAt !== undefined)
    saveUniverseMemory(scope, {
      focusId: null,
      landed: false,
      frame: { x: 0, y: 0, scale: 1 },
      lately: false,
      simple: false,
      lastPlace: undefined,
      seenAt,
    });
  return scope;
}

describe('a return after two weeks or more away', () => {
  it('is its own rule, apart from the three days that frame everything', () => {
    expect(AWAY_MS).toBe(14 * DAY);
    expect(ABSENCE_MS).toBe(3 * DAY);
  });

  it('reads the stored seenAt: nothing before two weeks, a return from then on', () => {
    expect(readAway(scopeSeenAt(NOW - 13 * DAY), NOW)).toBeUndefined();
    expect(readAway(scopeSeenAt(NOW - 14 * DAY), NOW)).toEqual({ seenAt: NOW - 14 * DAY, awayMs: 14 * DAY });
    expect(readAway(scopeSeenAt(NOW + DAY), NOW)).toBeUndefined();
  });

  it('is nothing for an account that has never opened the Universe', () => {
    expect(readAway(scopeSeenAt(undefined), NOW)).toBeUndefined();
  });

  it('is greeted once per return, and never twice in a day', () => {
    const scope = scopeSeenAt(NOW - 20 * DAY);
    const away = readAway(scope, NOW)!;
    markAwayShown(scope, away, NOW);
    // The same return (the camera has not moved, so seenAt is as it was), the same day and a later one.
    expect(readAway(scope, NOW + 1000)).toBeUndefined();
    expect(readAway(scope, NOW + DAY)).toBeUndefined();
    // A later return after the Universe was seen again is a new one.
    saveUniverseMemory(scope, {
      focusId: null,
      landed: false,
      frame: { x: 0, y: 0, scale: 1 },
      lately: false,
      simple: false,
      lastPlace: undefined,
      seenAt: NOW + 2 * DAY,
    });
    expect(readAway(scope, NOW + 2 * DAY + 14 * DAY)).toBeDefined();
  });

  it('survives a corrupt marker', () => {
    const scope = scopeSeenAt(NOW - 20 * DAY);
    scope.storage.set('universe.away.v1', '{not json');
    expect(readAway(scope, NOW)).toBeDefined();
    scope.storage.set('universe.away.v1', '[1]');
    expect(readAway(scope, NOW)).toBeDefined();
  });
});

describe('what the card says', () => {
  it('says how long in whole weeks, then months, from the real time', () => {
    expect(awayTitle(14 * DAY)).toBe('It has been two weeks');
    expect(awayTitle(21 * DAY + 5)).toBe('It has been three weeks');
    expect(awayTitle(34 * DAY)).toBe('It has been four weeks');
    expect(awayTitle(91 * DAY)).toBe('It has been three months');
    expect(awayTitle(200 * DAY)).toBe('It has been six months');
    expect(awayTitle(400 * DAY)).toBe('It has been over a year');
  });

  it('names the quiet stars as they are now, and no more than two before it counts the rest', () => {
    expect(quietLine([])).toBeUndefined();
    expect(quietLine(['Tides'])).toBe('Tides is quiet now');
    expect(quietLine(['Tides', 'Sleep'])).toBe('Tides and Sleep are quiet now');
    expect(quietLine(['Tides', 'Sleep', 'Rain'])).toBe('Tides, Sleep and Rain are quiet now');
    expect(quietLine(['Tides', 'Sleep', 'Rain', 'Salt', 'Ash'])).toBe('Tides, Sleep and 3 more are quiet now');
  });
});
