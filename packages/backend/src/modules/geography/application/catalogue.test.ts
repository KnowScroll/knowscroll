import { describe, expect, it } from 'vitest';
import { fixtureSnapshot } from '../../content/public.js';
import { planetsRequired } from '../domain/galaxy.js';
import { pinCatalogue } from './catalogue.js';

describe('what the galaxy rule reads of a pinned release (D-492)', () => {
  it('counts the servable topics: four give N = 3 and three give never', () => {
    // Authored fixture shaped like release 1 (the plan in code has grown past it, D-481): a four-topic and a three-topic subject.
    const topics = (system: string, ids: readonly string[]) =>
      ids.map((id) => ({ id: `${system}.${id}`, parent: system, facets: [`${system}.${id}.x`, `${system}.${id}.y`] }));
    const pinned = pinCatalogue(
      fixtureSnapshot([
        { id: 'big', parent: null },
        ...topics('big', ['a', 'b', 'c', 'd']),
        { id: 'small', parent: null },
        ...topics('small', ['a', 'b', 'c']),
      ]),
    );
    const basis = pinned.galaxyBasis('big');
    expect(basis).toEqual({ servableTopics: 4, galaxyPlanets: null });
    expect(planetsRequired(basis)).toBe(3);
    expect(planetsRequired(pinned.galaxyBasis('small'))).toBeNull();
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
