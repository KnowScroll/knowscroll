import { describe, expect, it } from 'vitest';
import { nextKeepRevision, positionForTarget } from './keep-place.js';
describe('Keep revision and immutable target rules (synthetic unit fixtures)', () => {
  it('increments safely and refuses exhaustion or an invalid counter', () => {
    expect(nextKeepRevision(0)).toBe(1);
    expect(nextKeepRevision(Number.MAX_SAFE_INTEGER - 1)).toBe(Number.MAX_SAFE_INTEGER);
    for (const value of [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1, -1, 0.5, Infinity, NaN])
      expect(nextKeepRevision(value)).toBeUndefined();
  });
  it('uses actual duration with fractions and only actual top-level anchors, without server geometry', () => {
    expect(positionForTarget({ kind: 'reel', positionMs: 12.75 }, { kind: 'reel', durationMs: 25001 })).toEqual({
      kind: 'reel',
      positionMs: 12.75,
    });
    expect(positionForTarget({ kind: 'reel', positionMs: 900000 }, { kind: 'reel', durationMs: 25001 })).toEqual({
      kind: 'reel',
      positionMs: 25001,
    });
    expect(
      positionForTarget(
        { kind: 'scroll', blockId: 'parent', offsetWithinBlock: 12345.75 },
        { kind: 'scroll', topLevelBlockIds: ['parent'] },
      ),
    ).toEqual({ kind: 'scroll', blockId: 'parent', offsetWithinBlock: 12345.75 });
    expect(
      positionForTarget(
        { kind: 'scroll', blockId: 'child', offsetWithinBlock: 1 },
        { kind: 'scroll', topLevelBlockIds: ['parent'] },
      ),
    ).toBeUndefined();
    expect(
      positionForTarget({ kind: 'reel', positionMs: 1 }, { kind: 'scroll', topLevelBlockIds: ['parent'] }),
    ).toBeUndefined();
  });
  it('follows a place into the Scroll that replaced its own: to what tells the same now, or to the start', () => {
    const target = {
      kind: 'scroll' as const,
      topLevelBlockIds: ['p1', 'p2', 'b3'],
      earlierPlaces: { b1: 'p2', b2: null, b3: 'p1', p2: 'p2' },
    };
    const placed = (blockId: string) => positionForTarget({ kind: 'scroll', blockId, offsetWithinBlock: 40 }, target);
    expect(placed('b1')).toEqual({ kind: 'scroll', blockId: 'p2', offsetWithinBlock: 0 });
    expect(placed('b2')).toEqual({ kind: 'scroll', blockId: 'p1', offsetWithinBlock: 0 });
    // An id both of them use, for two different things.
    expect(placed('b3')).toEqual({ kind: 'scroll', blockId: 'p1', offsetWithinBlock: 0 });
    expect(placed('p2')).toEqual({ kind: 'scroll', blockId: 'p2', offsetWithinBlock: 40 });
  });
});
