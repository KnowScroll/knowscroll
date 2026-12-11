import { describe, expect, it } from 'vitest';
import { fixtureSnapshot, planSnapshot } from '../../content/public.js';
import { planetsRequired } from '../domain/galaxy.js';
import { pinCatalogue } from './catalogue.js';

describe('what the galaxy rule reads of a pinned release (D-489)', () => {
  it('counts the servable topics of release 1: Machine learning has 4, so N is 3', () => {
    const basis = pinCatalogue(planSnapshot()).galaxyBasis('machine-learning');
    expect(basis).toEqual({ servableTopics: 4, galaxyPlanets: null });
    expect(planetsRequired(basis)).toBe(3);
    expect(planetsRequired(pinCatalogue(planSnapshot()).galaxyBasis('earth'))).toBeNull();
  });

  it('leaves out retired and waiting topics, and reads the override of the release', () => {
    const topics = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
      id: `s.${id}`,
      parent: 's',
      facets: [`s.${id}.x`, `s.${id}.y`],
    }));
    const concepts = [{ id: 's', parent: null }, ...topics];
    const pinned = pinCatalogue(
      fixtureSnapshot(concepts, 2, { retired: ['s.a'], waiting: ['s.b'] }, { s: { galaxyPlanets: 2 } }),
    );
    expect(pinned.galaxyBasis('s')).toEqual({ servableTopics: 4, galaxyPlanets: 2 });
    // A topic carries no override, and an id that is not held has no topics.
    expect(pinned.galaxyBasis('s.c')).toEqual({ servableTopics: 0, galaxyPlanets: null });
    expect(pinned.galaxyBasis('nowhere')).toEqual({ servableTopics: 0, galaxyPlanets: null });
  });

  it('keeps the override out of the thresholds a run freezes, so a release that sets it changes no context', () => {
    const concepts = [
      { id: 's', parent: null },
      { id: 's.a', parent: 's', facets: ['s.a.x', 's.a.y'] },
    ];
    const withOverride = pinCatalogue(fixtureSnapshot(concepts, 2, {}, { s: { galaxyPlanets: 3 } }));
    const without = pinCatalogue(fixtureSnapshot(concepts, 2));
    expect(withOverride.topic('s')?.policy).toEqual(without.topic('s')?.policy);
    expect(withOverride.topic('s')?.policy).toBeUndefined();
  });
});
