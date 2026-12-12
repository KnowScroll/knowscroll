import { describe, expect, it } from 'vitest';
import { fixtureSnapshot, planSnapshot } from '../../content/public.js';
import { RESIDENT_COLOURS } from '@knowscroll/contracts';
import { checkCast } from '../domain/residents/cast.js';
import { LIBRARY_CAST, libraryRoomSeeds } from './library-rooms.js';

describe('one room for each servable system of the catalogue (D-419)', () => {
  it('seeds the six rooms of the library plan, named from the catalogue', () => {
    const seeds = libraryRoomSeeds(planSnapshot());
    expect(seeds.map((seed) => seed.slug)).toEqual(
      planSnapshot()
        .systems()
        .map((system) => system.id),
    );
    expect(seeds).toHaveLength(6);
    expect(seeds.find((seed) => seed.slug === 'machine-learning')).toMatchObject({
      name: 'Machine learning room',
      topic: { kind: 'system', id: 'machine-learning' },
    });
  });

  it('gives every library room exactly Nova the Explainer (r1) and Halley the Skeptic (r2), and the cast passes the same check an engine room does', () => {
    expect(LIBRARY_CAST.map((member) => [member.residentId, member.role, member.name])).toEqual([
      ['r1', 'explainer', 'Nova'],
      ['r2', 'skeptic', 'Halley'],
    ]);
    expect(checkCast({ residents: LIBRARY_CAST }, { memberHandles: [], colours: RESIDENT_COLOURS })).toEqual({
      ok: true,
      cast: LIBRARY_CAST,
    });
    for (const seed of libraryRoomSeeds(planSnapshot())) expect(seed.cast).toBe(LIBRARY_CAST);
  });

  it('seeds no room for a system that has no servable topic yet, and one for a system that has', () => {
    const empty = fixtureSnapshot([{ id: 'geology', parent: null }]);
    expect(libraryRoomSeeds(empty)).toEqual([]);
    const served = fixtureSnapshot([
      { id: 'geology', parent: null },
      { id: 'geology.rocks', parent: 'geology', facets: ['geology.rocks.igneous', 'geology.rocks.sediment'] },
    ]);
    expect(libraryRoomSeeds(served).map((seed) => seed.slug)).toEqual(['geology']);
  });
});
