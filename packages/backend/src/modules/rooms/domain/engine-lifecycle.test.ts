import { describe, expect, it } from 'vitest';
import { DAY_MS, deleteRestedDue, quietSince, restDue, seatsLeft } from './engine-lifecycle.js';

const day = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * DAY_MS);

describe('when an engine room rests', () => {
  it('counts quiet days from the later of its opening and the last message by a person', () => {
    expect(quietSince(day(0), undefined)).toEqual(day(0));
    expect(quietSince(day(0), day(5))).toEqual(day(5));
    // A message from before the room opened is not possible, but the opening still wins if the clock says so.
    expect(quietSince(day(5), day(2))).toEqual(day(5));
  });

  it('rests after 21 quiet days and not a moment before', () => {
    const facts = { openedAt: day(0), lastPersonMessageAt: undefined, restAfterDays: 21 };
    expect(restDue({ ...facts, now: new Date(day(21).getTime() - 1) })).toBe(false);
    expect(restDue({ ...facts, now: day(21) })).toBe(true);
  });

  it('is kept awake by a message, which starts the count again', () => {
    const facts = { openedAt: day(0), lastPersonMessageAt: day(20), restAfterDays: 21 };
    expect(restDue({ ...facts, now: day(30) })).toBe(false);
    expect(restDue({ ...facts, now: day(41) })).toBe(true);
  });

  it('never rests a kind that has no rest', () => {
    expect(restDue({ openedAt: day(0), lastPersonMessageAt: undefined, restAfterDays: null, now: day(500) })).toBe(
      false,
    );
  });
});

describe('when a rested engine room is deleted', () => {
  it('is 60 days after it began to rest', () => {
    const facts = { restedAt: day(0), deleteAfterDays: 60 };
    expect(deleteRestedDue({ ...facts, now: new Date(day(60).getTime() - 1) })).toBe(false);
    expect(deleteRestedDue({ ...facts, now: day(60) })).toBe(true);
  });
});

describe('the seats of a room', () => {
  it('leaves the room for the most the kind holds, and none when it has no limit to fill', () => {
    expect(seatsLeft({ members: 5, maxMembers: 8 })).toBe(3);
    expect(seatsLeft({ members: 8, maxMembers: 8 })).toBe(0);
    expect(seatsLeft({ members: 9, maxMembers: 8 })).toBe(0);
    expect(seatsLeft({ members: 5, maxMembers: null })).toBe(Number.POSITIVE_INFINITY);
  });
});
