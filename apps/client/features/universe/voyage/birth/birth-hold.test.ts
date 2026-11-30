import {
  coreOf,
  grownIds,
  HOLD_CAP_MS,
  IDLE_GRACE_MS,
  NO_HOLD,
  RELEASE_GROW_MS,
  scaleOf,
  settle,
  withBodies,
  type BirthPlay,
  type Bodies,
} from './birth-hold';

/** A map of these stars, each with the planets listed after it, every star's planets read unless `unread` says not. */
function map(stars: Record<string, readonly string[]>, unread: readonly string[] = []): Bodies {
  return {
    stars: Object.keys(stars),
    planets: Object.entries(stars).flatMap(([star, planets]) => planets.map((id) => ({ id, star }))),
    loaded: new Set(Object.keys(stars).filter((star) => !unread.includes(star))),
  };
}

const empty = withBodies(NO_HOLD, map({}), 0, true);
const firstStar = withBodies(empty, map({ s1: ['p1'] }), 100, true);
const play: BirthPlay = { transitionId: 't', kind: 'star', systemId: 's1', planetId: 'p1', startedAt: 1000 };

describe('withBodies', () => {
  it('holds nothing in the first scene a stage draws: it cannot tell new from old', () => {
    const first = withBodies(NO_HOLD, map({ s1: ['p1'] }), 0, true);
    expect(first.held.size).toBe(0);
  });

  it('holds what a later scene adds, and says when the empty universe was what it was drawn over', () => {
    expect([...firstStar.held.keys()]).toEqual(['s1', 'p1']);
    expect(firstStar.fromEmpty).toBe(true);
    const more = withBodies(withBodies(NO_HOLD, map({ s1: [] }), 0, true), map({ s1: ['p2'] }), 5, true);
    expect([...more.held.keys()]).toEqual(['p2']);
    expect(more.fromEmpty).toBe(false);
  });

  it('never holds the planets of a star whose planets have only now been read: they are not new', () => {
    const far = withBodies(NO_HOLD, map({ s0: [], s1: [] }, ['s1']), 0, true);
    const near = withBodies(far, map({ s0: [], s1: ['p1', 'p2'] }), 5, true);
    expect(near.held.size).toBe(0);
    // Once read, a planet that then appears in it is new.
    expect([...withBodies(near, map({ s0: [], s1: ['p1', 'p2', 'p3'] }), 9, true).held.keys()]).toEqual(['p3']);
  });

  it('holds a star new to the whole map even before its planets are read, and not one merely read late', () => {
    const before = withBodies(NO_HOLD, map({ s0: [] }, []), 0, true);
    expect([...withBodies(before, map({ s0: [], s9: [] }, ['s9']), 5, true).held.keys()]).toEqual(['s9']);
  });

  it('holds nothing where no story is told in the sky', () => {
    expect(withBodies(empty, map({ s1: [] }), 0, false).held.size).toBe(0);
  });

  it('forgets a held place that leaves the scene, and never holds again what a birth played', () => {
    expect(withBodies(firstStar, map({}), 200, true).held.size).toBe(0);
    const played = settle(firstStar, { status: 'presenting', mode: 'sky' }, play, 1000);
    const gone = withBodies(played, map({}), 1100, true);
    expect(withBodies(gone, map({ s1: ['p1'] }), 1200, true).held.size).toBe(0);
  });
});

describe('settle', () => {
  it('keeps holding while the story is read and claimed, up to the cap', () => {
    for (const status of ['reading', 'claiming', 'waiting', 'ready'] as const)
      expect(settle(firstStar, { status, mode: null }, null, 100 + HOLD_CAP_MS - 1).held.size).toBe(2);
    const late = settle(firstStar, { status: 'claiming', mode: null }, null, 100 + HOLD_CAP_MS);
    expect(late.held.size).toBe(0);
    expect([...late.growing.keys()]).toEqual(['s1', 'p1']);
  });

  it('gives a read that has not started a short grace, then lets go', () => {
    expect(settle(firstStar, { status: 'idle', mode: null }, null, 100 + IDLE_GRACE_MS - 1).held.size).toBe(2);
    expect(settle(firstStar, { status: 'idle', mode: null }, null, 100 + IDLE_GRACE_MS).held.size).toBe(0);
  });

  it('lets go at once when the story ends without a birth, or is told as the card', () => {
    for (const status of ['final', 'unavailable', 'ended', 'claim_unknown'] as const)
      expect(settle(firstStar, { status, mode: null }, null, 150).held.size).toBe(0);
    expect(settle(firstStar, { status: 'ready', mode: 'card' }, null, 150).held.size).toBe(0);
  });

  it('hands a played place to its birth, which draws it from then on', () => {
    const played = settle(firstStar, { status: 'presenting', mode: 'sky' }, play, 1000);
    expect(played.held.size).toBe(0);
    expect(played.growing.size).toBe(0);
    expect([...played.played]).toEqual(['s1', 'p1']);
  });

  it('forgets a let-go place once it has grown in', () => {
    const released = settle(firstStar, { status: 'final', mode: null }, null, 200);
    expect(settle(released, { status: 'final', mode: null }, null, 200 + RELEASE_GROW_MS).growing.size).toBe(0);
  });

  it('returns the same state when nothing changes', () => {
    expect(settle(firstStar, { status: 'reading', mode: null }, null, 150)).toBe(firstStar);
  });
});

describe('scaleOf, grownIds and coreOf', () => {
  it('draws a held place not at all, a let-go one growing in, and the rest as built', () => {
    expect(scaleOf(firstStar, null, 's1', 150)).toBe(0);
    const released = settle(firstStar, { status: 'final', mode: null }, null, 200);
    expect(scaleOf(released, null, 's1', 200)).toBe(0);
    expect(scaleOf(released, null, 's1', 200 + RELEASE_GROW_MS / 2)).toBeGreaterThan(0.5);
    expect(scaleOf(released, null, 's1', 200 + RELEASE_GROW_MS)).toBe(1);
    expect(scaleOf(firstStar, null, 'other', 150)).toBe(1);
  });

  it('grows the star from 1.25 s of its birth and its planet after it', () => {
    expect(scaleOf(firstStar, play, 's1', 1000 + 1200)).toBe(0);
    expect(scaleOf(firstStar, play, 's1', 1000 + 5200)).toBeCloseTo(1, 5);
    expect(scaleOf(firstStar, play, 'p1', 1000 + 1500)).toBe(0);
    expect(scaleOf(firstStar, play, 'p1', 1000 + 5200)).toBeCloseTo(1, 5);
  });

  it('lists every place whose scale is not simply 1', () => {
    expect(grownIds(firstStar, null)).toEqual(['s1', 'p1']);
    expect(grownIds(NO_HOLD, play)).toEqual(['s1', 'p1']);
  });

  it('puts the core where the empty universe’s first star is held, and where a star is being born', () => {
    expect(coreOf(firstStar, null, new Set(['s1']), 150)).toEqual({ systemId: 's1', t: 0 });
    expect(coreOf(firstStar, play, new Set(['s1']), 1500)).toEqual({ systemId: 's1', t: 0.5 });
    expect(coreOf(firstStar, { ...play, kind: 'planet' }, new Set(['s1']), 1500)).toBeNull();
    const later = withBodies(withBodies(NO_HOLD, map({ s0: [] }), 0, true), map({ s0: [], s1: [] }), 5, true);
    expect(coreOf(later, null, new Set(['s0', 's1']), 10)).toBeNull();
  });
});
