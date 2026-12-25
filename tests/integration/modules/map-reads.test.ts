/**
 * What the two small map reads ask the database for (#1069): only the places' outline and the qualified
 * counts, in the same number of statements however large the map is.
 */
import { randomUUID } from 'node:crypto';
import type { KyselyPlugin } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope } from '@knowscroll/backend/infrastructure/postgres';
import {
  READ_OWN_EMERGING,
  READ_OWN_PLACE_CONCEPTS,
  type ReadOwnEmerging,
  type ReadOwnPlaceConcepts,
} from '@knowscroll/backend/modules/geography';
import { GEOGRAPHY_PORTS, geographyProviders } from '@knowscroll/backend/modules/geography/nest-providers';
import { READ_TOPIC_UNITS } from '@knowscroll/backend/modules/personal-context';
import { personalContextProviders } from '@knowscroll/backend/modules/personal-context/nest-providers';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { geographyWorld, topic, type GeographyWorld } from '../support/geography-world.js';
import { buildFromProviders } from '../support/providers.js';

describe('the outline map reads (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  const statements: string[] = [];
  let emerging: ReadOwnEmerging;
  let placeConcepts: ReadOwnPlaceConcepts;

  beforeAll(async () => {
    world = await geographyWorld('map_reads');
    const names: KyselyPlugin = {
      transformQuery: ({ node }) => {
        statements.push(JSON.stringify(node));
        return node;
      },
      transformResult: ({ result }) => Promise.resolve(result),
    };
    const providers = geographyProviders({ withPersonalScope: Symbol('scope'), enqueueJob: Symbol('enqueue') });
    const values = new Map<symbol, unknown>([
      [
        GEOGRAPHY_PORTS,
        {
          ...world.base,
          withScope: makeWithPersonalScope(world.database.db.withPlugin(names), { lockTimeoutMs: 5000 }),
        },
      ],
      [READ_TOPIC_UNITS, buildFromProviders(personalContextProviders(), READ_TOPIC_UNITS, new Map())],
    ]);
    emerging = buildFromProviders(providers, READ_OWN_EMERGING, values) as ReadOwnEmerging;
    placeConcepts = buildFromProviders(providers, READ_OWN_PLACE_CONCEPTS, values) as ReadOwnPlaceConcepts;
  });
  afterAll(() => world?.close());

  async function place(person: FixturePerson, n: number, storedId?: string) {
    const id = randomUUID();
    await world.database.db
      .insertInto('geography.objects')
      .values({
        universe_id: person.universeId,
        privacy_epoch: 1,
        id: storedId ?? id,
        semantic_key: `planet:${topic}:${String(n)}`,
        payload: { id, key: `planet:${topic}:${String(n)}`, kind: 'planet', truthStatus: 'factual', conceptId: topic },
        support_refs: JSON.stringify([]),
      })
      .execute();
    return id;
  }
  async function reading(person: FixturePerson, places: number) {
    for (let n = 0; n < places; n++) await place(person, n);
    statements.length = 0;
    const concepts = await placeConcepts(person.authority, {});
    const conceptStatements = statements.splice(0);
    const cues = await emerging(person.authority, {});
    const cueStatements = statements.splice(0);
    return { concepts, conceptStatements, cues, cueStatements };
  }

  it('asks the same number of questions for two places as for sixty, and none about routes, activity or history', async () => {
    const small = await reading(await seedPerson(world.database.db), 2);
    const large = await reading(await seedPerson(world.database.db), 60);
    if (large.concepts.kind !== 'read' || large.cues.kind !== 'read') throw new Error('expected reads');
    expect(large.concepts.concepts.planets).toHaveLength(60);
    expect(large.conceptStatements).toHaveLength(small.conceptStatements.length);
    expect(large.cueStatements).toHaveLength(small.cueStatements.length);
    const asked = [...large.conceptStatements, ...large.cueStatements].join('\n');
    expect(asked).toContain('geography.objects');
    expect(asked).not.toMatch(/geography\.relations|evidence\.|experience\./);
  });

  it('still refuses to read a stored place whose identity disagrees with its row', async () => {
    const person = await seedPerson(world.database.db);
    await place(person, 0, randomUUID());
    await expect(placeConcepts(person.authority, {})).rejects.toThrow('GEOGRAPHY_STORED_IDENTITY');
    await expect(emerging(person.authority, {})).rejects.toThrow('GEOGRAPHY_STORED_IDENTITY');
  });
});
