import type { FormationPresentationFact } from '@knowscroll/contracts';
import type { Bodies } from './birth-hold';
import { createBirthHolder, type BirthSync } from './birth-holder';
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
