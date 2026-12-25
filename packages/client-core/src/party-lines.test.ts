import { describe, expect, it } from 'vitest';
import { joinNames, placeDay, placeWords } from './party-lines';

describe('the words of a place', () => {
  it('says on a part, or finished it, and never watching', () => {
    expect(placeWords({ part: 2, state: 'on' }, 3)).toBe('On Part 2');
    expect(placeWords({ part: 1, state: 'finished' }, 3)).toBe('Finished Part 1');
    expect(placeWords({ part: 3, state: 'finished' }, 3)).toBe('Finished all 3 parts');
    for (const part of [1, 2, 3])
      for (const state of ['on', 'finished'] as const) expect(placeWords({ part, state }, 3)).not.toMatch(/watch/i);
  });

  it('dates a place by its day alone, the same in every time zone, with no relative word', () => {
    const now = new Date('2026-10-31T23:30:00Z');
    expect(placeDay('2026-10-24', now, 'en-GB')).toBe('Sat 24 Oct');
    expect(placeDay('2026-10-31', now, 'en-GB')).toBe('Sat 31 Oct');
    expect(placeDay('2025-12-31', now, 'en-GB')).toBe('Wed 31 Dec 2025');
    expect(placeDay('2026-10-24', now, 'en-GB')).not.toMatch(/\d:\d|today|yesterday/i);
  });

  it('joins names the way a sentence does', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Ravi'])).toBe('Ravi');
    expect(joinNames(['Asha', 'Kenji'])).toBe('Asha and Kenji');
    expect(joinNames(['Asha', 'Kenji', 'Meera'])).toBe('Asha, Kenji and Meera');
  });
});
