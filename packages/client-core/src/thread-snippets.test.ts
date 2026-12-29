import { describe, expect, it } from 'vitest';
import { MIN_RANGE_MS, formatClock, formatRange, initialRange, nudgeRange, setRangeEnd } from './thread-snippets';

describe('writing a Reel range', () => {
  it('writes minutes and seconds', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(18_400)).toBe('0:18');
    expect(formatClock(61_000)).toBe('1:01');
    expect(formatClock(3_723_000)).toBe('1:02:03');
    expect(formatRange(18_000, 31_000)).toBe('0:18–0:31');
  });
});

describe('building a Reel range', () => {
  const duration = 30_000;
  it('starts where the person is, on a whole second, and stays in the Reel', () => {
    expect(initialRange(18_700, duration)).toEqual({ startMs: 18_000, endMs: 28_000 });
    expect(initialRange(27_000, duration)).toEqual({ startMs: 27_000, endMs: 30_000 });
    expect(initialRange(30_000, duration)).toEqual({ startMs: 29_000, endMs: 30_000 });
    expect(initialRange(0, 800)).toEqual({ startMs: 0, endMs: 800 });
  });
  it('moves an end by a step and never lets the range leave the Reel or shrink below the floor', () => {
    const range = { startMs: 10_000, endMs: 14_000 };
    expect(nudgeRange(range, 'start', -1_000, duration)).toEqual({ startMs: 9_000, endMs: 14_000 });
    expect(nudgeRange(range, 'start', 5_000, duration)).toEqual({ startMs: 13_000, endMs: 14_000 });
    expect(nudgeRange(range, 'start', -50_000, duration)).toEqual({ startMs: 0, endMs: 14_000 });
    expect(nudgeRange(range, 'end', -9_000, duration)).toEqual({ startMs: 10_000, endMs: 10_000 + MIN_RANGE_MS });
    expect(nudgeRange(range, 'end', 99_000, duration)).toEqual({ startMs: 10_000, endMs: duration });
  });
  it('sets an end from the player position under the same rules', () => {
    const range = { startMs: 10_000, endMs: 14_000 };
    expect(setRangeEnd(range, 'start', 12_900, duration)).toEqual({ startMs: 12_000, endMs: 14_000 });
    expect(setRangeEnd(range, 'end', 11_000, duration)).toEqual({ startMs: 10_000, endMs: 11_000 });
    expect(setRangeEnd(range, 'start', 20_000, duration)).toEqual({ startMs: 13_000, endMs: 14_000 });
  });
});
