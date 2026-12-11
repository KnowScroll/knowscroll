import { describe, expect, it } from 'vitest';
import { catalogueOf, type CatalogueTopic } from './catalogue.js';
import { GALAXY, galaxiesToForm, planetsRequired } from './galaxy.js';

const rule = (servableTopics: number, galaxyPlanets: number | null = null) =>
  planetsRequired({ servableTopics, galaxyPlanets });

describe('the galaxy rule (D-489)', () => {
  it('never promotes a subject with fewer than 4 servable topics', () => {
    expect(rule(0)).toBeNull();
    expect(rule(1)).toBeNull();
    expect(rule(3)).toBeNull();
  });

  it('asks for the servable topics less one, from 3 to 6', () => {
    expect(rule(4)).toBe(3);
    expect(rule(5)).toBe(4);
    expect(rule(6)).toBe(5);
    expect(rule(7)).toBe(6);
    expect(rule(9)).toBe(6);
    expect(rule(40)).toBe(GALAXY.mostPlanets);
  });

  it('lets an override of 0 mean never, even for a large subject', () => {
    expect(rule(9, 0)).toBeNull();
    expect(rule(4, 0)).toBeNull();
  });

  it('lets an override of 1 to 12 name the number, and skips the four-topic minimum', () => {
    expect(rule(9, 2)).toBe(2);
    expect(rule(5, 12)).toBe(12);
    expect(rule(1, 2)).toBe(2);
    expect(rule(0, 1)).toBe(1);
  });

  it('reads an override that cannot be stored as never', () => {
    expect(rule(9, 13)).toBeNull();
    expect(rule(9, -1)).toBeNull();
    expect(rule(9, 2.5)).toBeNull();
  });
});

describe('which galaxies a person calls for', () => {
  const topic = (id: string, parent: string | null, galaxyPlanets?: number): CatalogueTopic => ({
    id,
    parent,
    meaning: `Fixture ${id}.`,
    facets: [],
    ...(galaxyPlanets === undefined ? {} : { galaxyPlanets }),
  });
  const entries = [
    topic('big', null),
    ...['a', 'b', 'c', 'd', 'e'].map((x) => topic(`big.${x}`, 'big')),
    topic('small', null),
    ...['a', 'b', 'c'].map((x) => topic(`small.${x}`, 'small')),
    topic('chosen', null, 2),
    ...['a', 'b'].map((x) => topic(`chosen.${x}`, 'chosen')),
    topic('never', null, 0),
    ...['a', 'b', 'c', 'd', 'e'].map((x) => topic(`never.${x}`, 'never')),
    topic('waiting', null),
    ...['a', 'b', 'c', 'd', 'e'].map((x) => topic(`waiting.${x}`, 'waiting')),
    topic('six', null),
    ...['a', 'b', 'c', 'd', 'e', 'f'].map((x) => topic(`six.${x}`, 'six')),
    topic('retiring', null),
    ...['a', 'b', 'c', 'd', 'e'].map((x) => topic(`retiring.${x}`, 'retiring')),
  ];
  const catalogue = catalogueOf(entries, {
    waiting: new Set(['waiting.d', 'waiting.e']),
    retired: new Set(['retiring.d', 'retiring.e', 'six.f']),
  });
  const at = (systemId: string, planets: number) => ({ objectId: `object-${systemId}`, systemId, planets });

  it('forms a galaxy at exactly N planets and not before', () => {
    // 5 servable topics: N = 4.
    expect(galaxiesToForm([at('big', 3)], new Set(), catalogue)).toEqual([]);
    expect(galaxiesToForm([at('big', 4)], new Set(), catalogue)).toEqual([
      { systemObjectId: 'object-big', planetsRequired: 4, planetsAtFormation: 4 },
    ]);
    expect(galaxiesToForm([at('big', 5)], new Set(), catalogue)[0]).toMatchObject({ planetsAtFormation: 5 });
  });

  it('works N out from servable topics only: a retired topic and a waiting one do not count', () => {
    // retiring: 5 topics, 2 retired, so 3 servable: never, however many planets the person holds.
    // waiting: 5 topics, 2 waiting for supply, so 3 servable: never.
    expect(galaxiesToForm([at('retiring', 5), at('waiting', 5)], new Set(), catalogue)).toEqual([]);
    // six: 6 topics, 1 retired, so 5 servable and N = 4, not 5.
    expect(galaxiesToForm([at('six', 4)], new Set(), catalogue)[0]).toMatchObject({ planetsRequired: 4 });
  });

  it('counts the planets the person holds whatever became of their topics', () => {
    // The person formed 5 planets, 2 of them of topics a later release retired: the count is theirs, and nothing is taken away.
    expect(galaxiesToForm([at('six', 5)], new Set(), catalogue)[0]).toMatchObject({ planetsAtFormation: 5 });
  });

  it('never promotes a small subject, and honours the override and a never', () => {
    expect(galaxiesToForm([at('small', 3)], new Set(), catalogue)).toEqual([]);
    expect(galaxiesToForm([at('chosen', 2)], new Set(), catalogue)).toEqual([
      { systemObjectId: 'object-chosen', planetsRequired: 2, planetsAtFormation: 2 },
    ]);
    expect(galaxiesToForm([at('never', 5)], new Set(), catalogue)).toEqual([]);
  });

  it('never writes a second galaxy for a system, and leaves an unknown system alone', () => {
    expect(galaxiesToForm([at('big', 5)], new Set(['object-big']), catalogue)).toEqual([]);
    expect(galaxiesToForm([at('nowhere', 9)], new Set(), catalogue)).toEqual([]);
  });

  it('keeps the order the systems are given', () => {
    const order = galaxiesToForm([at('chosen', 2), at('big', 4)], new Set(), catalogue).map((g) => g.systemObjectId);
    expect(order).toEqual(['object-chosen', 'object-big']);
  });
});
