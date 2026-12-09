import { describe, expect, it } from 'vitest';
import { FIND_PAGES_WORST_SECONDS } from '../content/public.js';
import { briefGapClaimSeconds, briefGapQueue, briefGapQueueFor } from './gap-events.js';

describe('the claim of the gap loop’s brief queue', () => {
  it('is what it always was for a world that does not search the web: 2040 seconds', () => {
    // Three gaps, each one request and one repair at 300 s plus 20 s of waits, and a margin of 120 s.
    expect(briefGapClaimSeconds(false)).toBe(3 * 2 * (300 + 20) + 120);
    expect(briefGapClaimSeconds(false)).toBe(2040);
    expect(briefGapQueue.policy.expireInSeconds).toBe(2040);
    expect(briefGapQueueFor(false)).toEqual(briefGapQueue);
  });

  it('adds the most one look for pages takes for each of the three gaps where the world searches the web (#895)', () => {
    expect(FIND_PAGES_WORST_SECONDS).toBe(270);
    expect(briefGapClaimSeconds(true)).toBe(2040 + 3 * FIND_PAGES_WORST_SECONDS);
    expect(briefGapClaimSeconds(true)).toBe(2850);
    expect(briefGapQueueFor(true).policy.expireInSeconds).toBe(2850);
  });

  it('changes nothing else about the queue', () => {
    const searching = briefGapQueueFor(true);
    expect(searching.name).toBe(briefGapQueue.name);
    expect(searching.schedule).toEqual(briefGapQueue.schedule);
    expect(searching.consumer).toEqual(briefGapQueue.consumer);
    expect(searching.payload).toBe(briefGapQueue.payload);
    expect({ ...searching.policy, expireInSeconds: 0 }).toEqual({ ...briefGapQueue.policy, expireInSeconds: 0 });
  });
});
