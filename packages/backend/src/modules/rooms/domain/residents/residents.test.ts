import { describe, expect, it } from 'vitest';
import { FEED_RULES } from './feed.js';
import { nextPostAfter } from './residents.js';

const HOUR = 3_600_000;
const NOW = new Date('2026-11-04T12:00:00.000Z');

describe('when a resident may next post (D-277)', () => {
  it('is its last find plus the rest, and only while that is still ahead', () => {
    const last = new Date(NOW.getTime() - 2 * HOUR);
    expect(nextPostAfter(last, NOW)?.toISOString()).toBe(
      new Date(last.getTime() + FEED_RULES.residentRestMs).toISOString(),
    );
    expect(nextPostAfter(new Date(NOW.getTime() - FEED_RULES.residentRestMs), NOW)).toBeUndefined();
    expect(nextPostAfter(new Date(NOW.getTime() - 7 * HOUR), NOW)).toBeUndefined();
  });

  it('is nothing for a resident that has not posted', () => {
    expect(nextPostAfter(undefined, NOW)).toBeUndefined();
  });
});
