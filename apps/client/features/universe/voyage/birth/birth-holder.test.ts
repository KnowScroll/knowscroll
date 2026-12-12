import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { Bodies } from './birth-hold';
import { createBirthHolder, type BirthSync } from './birth-holder';
import { indexGroups } from '../groups/group-view';
import { canPlayAt } from './use-birth-hold';

const bodies = (stars: readonly string[], planets: readonly (readonly [string, string])[] = []): Bodies => ({
  stars,
  planets: planets.map(([id, star]) => ({ id, star })),
  loaded: new Set(stars),
});
const sync = (input: Partial<BirthSync>): BirthSync => ({
  bodies: null,
  holding: true,
  status: 'reading',
  mode: null,
  play: null,
  ...input,
});

const target = (objectId: string, parentId: string, kind: 'system' | 'star' | 'planet') => ({
  objectId,
  parentId,
  kind,
  objectRevision: 1,
  label: objectId,
  truthStatus: 'factual' as const,
});
const starFact = {
  transitionId: 't1',
  recordedAt: '2026-11-30T00:00:00.000Z',
  geography: { revision: 1, structureRevision: 1, activityRevision: 0 },
  targets: [target('s9', 'u', 'system'), target('k9', 's9', 'star'), target('p9', 's9', 'planet')],
  sequence: { kind: 'planet', planetId: 'p9', newSystem: { systemId: 's9', starId: 'k9' }, durationMs: 2400 },
} as FormationPresentationFact;
const planetFact = {
  ...starFact,
  targets: [target('p2', 's0', 'planet')],
  sequence: { kind: 'planet', planetId: 'p2', durationMs: 2400 },
} as FormationPresentationFact;

describe('the stage’s hold', () => {
  it('holds a new star out of sight, until the scene says it can draw it only as a far point', () => {
    const holder = createBirthHolder();
    holder.sync(sync({ bodies: bodies(['s0']) }));
    holder.sync(sync({ bodies: bodies(['s0', 's9'], [['p9', 's9']]) }));
    expect(holder.holds('s9')).toBe(true);
    expect(holder.holds('p9')).toBe(true);
    expect(holder.unnamed('s9')).toBe(true);
    expect(holder.frame(performance.now()).grow).toEqual(
      expect.arrayContaining([
        ['s9', 0],
        ['p9', 0],
      ]),
    );
    holder.placeFar(new Set(['s9']));
    expect(holder.holds('s9')).toBe(false);
  });

  it('keeps nothing while the map is still being read', () => {
    const holder = createBirthHolder();
    holder.sync(sync({ bodies: null }));
    holder.sync(sync({ bodies: bodies(['s0']) }));
    expect(holder.holds('s0')).toBe(false);
  });
});

describe('what the stage tells of the places it holds', () => {
  it('names the held places to a listener, when they change and not otherwise, and says none once they are let go', () => {
    const holder = createBirthHolder();
    const heard: ReadonlySet<string>[] = [];
    holder.subscribeHeld((held) => heard.push(held));
    // At once: nothing is held.
    expect(heard.map((held) => [...held])).toEqual([[]]);
    holder.sync(sync({ bodies: bodies(['s0']) }));
    expect(heard).toHaveLength(1);
    holder.sync(sync({ bodies: bodies(['s0', 's9'], [['p9', 's9']]) }));
    expect(heard).toHaveLength(2);
    expect([...heard[1]!].sort()).toEqual(['p9', 's9']);
    expect([...holder.held()].sort()).toEqual(['p9', 's9']);
    // The same places on the next frame are not told again.
    holder.frame(performance.now());
    expect(heard).toHaveLength(2);
    // Let go, by a story that ends as the card: the listener hears there is none.
    holder.sync(sync({ bodies: bodies(['s0', 's9'], [['p9', 's9']]), status: 'idle', mode: 'card' }));
    expect([...heard.at(-1)!]).toEqual([]);
    expect(holder.held().size).toBe(0);
  });

  it('shows a held place as 0 of itself, a place no birth touches as whole, and a growing one as its last frame drew it', () => {
    const holder = createBirthHolder();
    holder.sync(sync({ bodies: bodies(['s0']) }));
    holder.sync(sync({ bodies: bodies(['s0', 's9'], [['p9', 's9']]) }));
    expect(holder.shown('s9')).toBe(0);
    expect(holder.shown('s0')).toBe(1);
    holder.sync(sync({ bodies: bodies(['s0', 's9'], [['p9', 's9']]), status: 'idle', mode: 'card' }));
    const frame = holder.frame(performance.now());
    const scale = frame.grow.find(([id]) => id === 's9')![1];
    expect(holder.shown('s9')).toBe(scale);
    expect(scale).toBeLessThan(1);
  });
});

describe('where a birth can be seen', () => {
  const holds = (ids: readonly string[]) => (id: string) => ids.includes(id);
  it('plays a new star only from the whole universe, and only if the stage holds it', () => {
    expect(canPlayAt(starFact, holds(['s9']), { stop: 'universe', systemId: null })).toBe(true);
    expect(canPlayAt(starFact, holds([]), { stop: 'universe', systemId: null })).toBe(false);
    expect(canPlayAt(starFact, holds(['s9']), { stop: 'star', systemId: 's0' })).toBe(false);
    expect(canPlayAt(starFact, holds(['s9']), { stop: 'outer', systemId: null })).toBe(false);
  });

  it('plays a planet alone from the whole universe or its own star, never from another', () => {
    expect(canPlayAt(planetFact, holds(['p2']), { stop: 'universe', systemId: null })).toBe(true);
    expect(canPlayAt(planetFact, holds(['p2']), { stop: 'star', systemId: 's0' })).toBe(true);
    expect(canPlayAt(planetFact, holds(['p2']), { stop: 'star', systemId: 's1' })).toBe(false);
    expect(canPlayAt(planetFact, holds(['p2']), { stop: 'planet', systemId: 's0' })).toBe(false);
  });

  it('never plays a still (a story with no planet)', () => {
    const still = { ...planetFact, sequence: { kind: 'final_still' } } as FormationPresentationFact;
    expect(canPlayAt(still, holds(['p2']), { stop: 'universe', systemId: null })).toBe(false);
  });
});

describe('where a birth can be seen when the stars have groups (#871)', () => {
  const holds = (ids: readonly string[]) => (id: string) => ids.includes(id);
  // s9 is the new star, in cluster c9 of supercluster S9; s0 is in c0 of S0; p2 is a planet of s0.
  const groups = indexGroups({
    superclusters: [
      { id: 'S0', name: 'Old' },
      { id: 'S9', name: 'New' },
    ],
    clusters: [
      { id: 'c0', name: 'Old cluster', superclusterId: 'S0' },
      { id: 'c9', name: 'New cluster', superclusterId: 'S9' },
    ],
    stars: [
      { systemId: 's0', clusterId: 'c0' },
      { systemId: 's9', clusterId: 'c9' },
    ],
    galaxies: [],
  });
  const at = (stop: 'cluster' | 'supercluster', groupId: string) => ({ stop, systemId: null, groupId });

  it('plays a new star at the cluster or supercluster it is in, and nowhere else', () => {
    expect(canPlayAt(starFact, holds(['s9']), at('cluster', 'c9'), groups)).toBe(true);
    expect(canPlayAt(starFact, holds(['s9']), at('supercluster', 'S9'), groups)).toBe(true);
    expect(canPlayAt(starFact, holds(['s9']), at('cluster', 'c0'), groups)).toBe(false);
    expect(canPlayAt(starFact, holds(['s9']), at('supercluster', 'S0'), groups)).toBe(false);
    // A cluster id at a supercluster stop (or the other way round) is not a match.
    expect(canPlayAt(starFact, holds(['s9']), at('supercluster', 'c9'), groups)).toBe(false);
    expect(canPlayAt(starFact, holds(['s9']), at('cluster', 'S9'), groups)).toBe(false);
  });

  it('waits for a star the read does not hold yet while it may, and gives it the card once the wait is over', () => {
    const late = {
      ...starFact,
      targets: [target('s10', 'u', 'system'), target('k10', 's10', 'star')],
      sequence: { kind: 'planet', planetId: 'p10', newSystem: { systemId: 's10', starId: 'k10' }, durationMs: 2400 },
    } as FormationPresentationFact;
    expect(canPlayAt(late, holds(['s10']), at('cluster', 'c9'), groups, true)).toBe('wait');
    expect(canPlayAt(late, holds(['s10']), at('supercluster', 'S9'), groups, true)).toBe('wait');
    expect(canPlayAt(late, holds(['s10']), at('cluster', 'c9'), groups, false)).toBe(false);
    // A star the read holds is never waited for, and a star in another group is not played.
    expect(canPlayAt(starFact, holds(['s9']), at('cluster', 'c9'), groups, true)).toBe(true);
    expect(canPlayAt(starFact, holds(['s9']), at('cluster', 'c0'), groups, true)).toBe(false);
    // A planet of a star the read lacks waits too.
    const orphan = {
      ...planetFact,
      targets: [target('p3', 's77', 'planet')],
      sequence: { kind: 'planet', planetId: 'p3', durationMs: 2400 },
    } as FormationPresentationFact;
    expect(canPlayAt(orphan, holds(['p3']), at('cluster', 'c0'), groups, true)).toBe('wait');
  });

  it('does not play a star the read does not hold yet: it would stand at a spare spot out of sight', () => {
    const late = {
      ...starFact,
      targets: [target('s10', 'u', 'system'), target('k10', 's10', 'star')],
    } as FormationPresentationFact;
    const lateFact = {
      ...late,
      sequence: { kind: 'planet', planetId: 'p10', newSystem: { systemId: 's10', starId: 'k10' }, durationMs: 2400 },
    } as FormationPresentationFact;
    expect(canPlayAt(lateFact, holds(['s10']), at('cluster', 'c9'), groups)).toBe(false);
    expect(canPlayAt(starFact, holds(['s9']), at('cluster', 'c9'), null)).toBe(false);
  });

  it('plays a planet at the cluster or supercluster of its star', () => {
    expect(canPlayAt(planetFact, holds(['p2']), at('cluster', 'c0'), groups)).toBe(true);
    expect(canPlayAt(planetFact, holds(['p2']), at('supercluster', 'S0'), groups)).toBe(true);
    expect(canPlayAt(planetFact, holds(['p2']), at('cluster', 'c9'), groups)).toBe(false);
  });

  it('still plays at the whole universe, which an account without groups is at', () => {
    expect(canPlayAt(starFact, holds(['s9']), { stop: 'universe', systemId: null }, null)).toBe(true);
  });
});
