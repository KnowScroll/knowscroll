import { describe, expect, it } from 'vitest';
import {
  REEL_MAKING_PATIENCE_MS,
  REEL_QUEUE_PATIENCE_MS,
  capOf,
  countsAgainstLimits,
  isLive,
  limitRefusal,
  reelDayOf,
  runsOutOfPatience,
  type ReelCaps,
} from './reels.js';

const caps: ReelCaps = { personDailyCap: 2, roomDailyCap: 3, worldDailyCap: 20 };
const none = { person: 0, room: 0, world: 0 };

describe('the UTC day an ask is counted on', () => {
  it('is the UTC date, whatever the local clock says', () => {
    expect(reelDayOf(new Date('2026-12-12T23:59:59.999Z'))).toBe('2026-12-12');
    expect(reelDayOf(new Date('2026-12-13T00:00:00.000Z'))).toBe('2026-12-13');
    // 01:30 in India on the 13th is still the 12th in UTC.
    expect(reelDayOf(new Date('2026-12-13T01:30:00+05:30'))).toBe('2026-12-12');
  });
});

describe('which limit turns an ask away', () => {
  it('lets an ask through below every limit', () => {
    expect(limitRefusal({ person: 1, room: 2, world: 19 }, caps)).toBeUndefined();
  });

  it('names the person’s limit first, then the room’s, then the world’s', () => {
    expect(limitRefusal({ person: 2, room: 3, world: 20 }, caps)).toBe('person_limit');
    expect(limitRefusal({ person: 1, room: 3, world: 20 }, caps)).toBe('room_limit');
    expect(limitRefusal({ person: 1, room: 2, world: 20 }, caps)).toBe('world_limit');
  });

  it('treats a cap of zero as resting that bound', () => {
    expect(limitRefusal(none, { ...caps, worldDailyCap: 0 })).toBe('world_limit');
    expect(limitRefusal(none, { ...caps, personDailyCap: 0 })).toBe('person_limit');
  });

  it('counts a joined ask against the person and the room, and none against the world (it costs the engine nothing)', () => {
    expect(limitRefusal({ person: 0, room: 0, world: 20 }, caps, { joined: true })).toBeUndefined();
    expect(limitRefusal({ person: 2, room: 0, world: 0 }, caps, { joined: true })).toBe('person_limit');
  });
});

describe('what a request costs', () => {
  it('counts a queued, a made and a ready request, and never a refused one', () => {
    expect(countsAgainstLimits('queued', false)).toBe(true);
    expect(countsAgainstLimits('making', false)).toBe(true);
    expect(countsAgainstLimits('ready', false)).toBe(true);
    expect(countsAgainstLimits('refused', false)).toBe(false);
    expect(countsAgainstLimits('refused', true)).toBe(false);
  });

  it('counts a failure only when the engine had run and finished: that job was paid for, and the one before it was not', () => {
    expect(countsAgainstLimits('failed', false)).toBe(false);
    expect(countsAgainstLimits('failed', true)).toBe(true);
  });

  it('names the size of the limit that turned an ask away', () => {
    expect(capOf('person_limit', caps)).toBe(2);
    expect(capOf('room_limit', caps)).toBe(3);
    expect(capOf('world_limit', caps)).toBe(20);
  });

  it('is live only while it waits for the engine or is at it', () => {
    expect(isLive('queued')).toBe(true);
    expect(isLive('making')).toBe(true);
    for (const state of ['ready', 'failed', 'refused'] as const) expect(isLive(state)).toBe(false);
  });
});

describe('how long a request waits before it is given up on', () => {
  const asked = new Date('2026-12-12T10:00:00Z');
  it('lets a queued request wait for the engine for hours, and a made one for longer than a job takes', () => {
    expect(REEL_MAKING_PATIENCE_MS).toBeGreaterThan(25 * 60_000);
    expect(REEL_QUEUE_PATIENCE_MS).toBeGreaterThan(REEL_MAKING_PATIENCE_MS);
    const justBefore = new Date(asked.getTime() + REEL_QUEUE_PATIENCE_MS - 1);
    expect(runsOutOfPatience('queued', asked, justBefore)).toBe(false);
    expect(runsOutOfPatience('queued', asked, new Date(asked.getTime() + REEL_QUEUE_PATIENCE_MS))).toBe(true);
    expect(runsOutOfPatience('making', asked, new Date(asked.getTime() + REEL_MAKING_PATIENCE_MS - 1))).toBe(false);
    expect(runsOutOfPatience('making', asked, new Date(asked.getTime() + REEL_MAKING_PATIENCE_MS))).toBe(true);
  });

  it('never gives up on a request that is already settled', () => {
    for (const state of ['ready', 'failed', 'refused'] as const)
      expect(runsOutOfPatience(state, asked, new Date(asked.getTime() + 10 * REEL_QUEUE_PATIENCE_MS))).toBe(false);
  });
});
