import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope } from '@knowscroll/backend/infrastructure/postgres';
import { appendRelease, readCatalogueIn } from '@knowscroll/backend/modules/content/nest-providers';
import { geographyStore } from '@knowscroll/backend/modules/geography/nest-providers';
import { PlaceGroupsSchema, PlaceGroupsV2Schema } from '@knowscroll/contracts';
import { signal } from '../support/fixture-model.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { geographyWorld, type GeographyWorld } from '../support/geography-world.js';
import { releaseOneSnapshot } from '../support/release-one.js';
import { befriend, seedFriend, type Friend } from '../support/talk.js';
import { expectAccepted, setVisibility, visit, visitCases } from '../support/visit-world.js';

/**
 * Galaxies (#975, D-492) on real PostgreSQL: a subject becomes a galaxy for one person when their planets under it reach the
 * number the catalogue release asks of it, once, in the Cartographer's apply transaction, and nothing else changes. Sources are
 * authored CI fixtures over release 1 of the catalogue, which the test database seeds: Machine learning has 4 servable topics, so
 * by the rule its number is 3, and Earth has 3, so it never becomes a galaxy.
 */
const CONCEPTS = releaseOneSnapshot();
const LEARNING = CONCEPTS.children('machine-learning').map((topic) => ({
  topic: topic.id,
  facets: [topic.facets[0]!.id, topic.facets[1]!.id] as const,
}));
const EARTH = CONCEPTS.children('earth')[0]!;
const EARTH_FACETS = [EARTH.facets[0]!.id, EARTH.facets[1]!.id] as const;

describe('Galaxies (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  let cases: ReturnType<typeof visitCases>;
  const db = () => world.database.db;
  beforeAll(async () => {
    world = await geographyWorld('galaxies');
    cases = visitCases(db());
  });
  afterAll(() => world.close());

  /** Three units over two facets of a topic: a planet forms, and with its first two units its system. */
  async function readPlanet(person: FixturePerson, topic: { topic: string; facets: readonly [string, string] }) {
    for (const facet of [topic.facets[0], topic.facets[1], topic.facets[0]])
      await world.observe(person, await world.fixture(undefined, topic.topic, [facet]));
  }
  /** Two units over two facets of Earth's first topic: its system and star form and no planet does. */
  async function readEarthSystem(person: FixturePerson) {
    for (const facet of EARTH_FACETS) await world.observe(person, await world.fixture(undefined, EARTH.id, [facet]));
  }
  /** Runs the person's active run once; the model names no group, so the rules alone decide what forms. */
  async function cartograph(person: FixturePerson) {
    const runId = (await world.state(person)).activeRunId;
    if (!runId) throw new Error('CI expected an active Cartographer run');
    const run = world.runner(person, () => ({ kind: 'malformed' }));
    await run.run(await world.job(person, runId), signal());
  }
  async function galaxiesOf(person: FixturePerson) {
    return (
      await sql<{
        system_id: string;
        formed_at: Date;
        revision: number;
        rule_version: string;
        planets_required: number;
        planets_at_formation: number;
      }>`select system_id, formed_at, revision, rule_version, planets_required, planets_at_formation
        from geography.galaxies where universe_id = ${person.universeId}::uuid order by formed_at, system_id`.execute(
        db(),
      )
    ).rows;
  }
  async function systemIdOf(person: FixturePerson, system: string) {
    const row = await sql<{ id: string }>`select id from geography.objects
      where universe_id = ${person.universeId}::uuid and semantic_key = ${`system:${system}:factual`}`.execute(db());
    return row.rows[0]!.id;
  }
  async function planetCount(person: FixturePerson) {
    const row = await sql<{ n: number }>`select count(*)::int n from geography.objects
      where universe_id = ${person.universeId}::uuid and semantic_key like 'planet:%'`.execute(db());
    return row.rows[0]!.n;
  }
  /** Every table of Geography that holds the person's places, as plain rows. */
  async function mapOf(person: FixturePerson) {
    const out: Record<string, unknown[]> = {};
    for (const table of ['objects', 'relations', 'deltas', 'state', 'place_groups', 'group_members'])
      out[table] = (
        await sql`select * from ${sql.table(`geography.${table}`)} where universe_id = ${person.universeId}::uuid order by 1, 2, 3`.execute(
          db(),
        )
      ).rows;
    return JSON.parse(JSON.stringify(out)) as Record<string, unknown[]>;
  }
  const v2 = async (person: FixturePerson) => {
    const result = await world.placeGroups(person.authority, { version: 'universe-place-groups.v2' });
    if (result.kind !== 'read') throw new Error('CI groups read refused');
    return PlaceGroupsV2Schema.parse(result.groups);
  };

  it('writes one galaxy when the planets reach the number, with the numbers in force, and reads it back in formed order', async () => {
    const person = await seedPerson(db());
    for (const topic of LEARNING.slice(0, 2)) {
      await readPlanet(person, topic);
      await cartograph(person);
    }
    expect(await planetCount(person)).toBe(2);
    expect(await galaxiesOf(person)).toEqual([]);
    expect((await v2(person)).galaxies).toEqual([]);

    await readPlanet(person, LEARNING[2]!);
    await cartograph(person);
    expect(await planetCount(person)).toBe(3);
    const stored = await galaxiesOf(person);
    const system = await systemIdOf(person, 'machine-learning');
    const state = await world.state(person);
    expect(stored[0]!.formed_at).toBeInstanceOf(Date);
    expect(stored).toEqual([
      {
        system_id: system,
        formed_at: stored[0]!.formed_at,
        revision: state.revision,
        rule_version: 'galaxy-rule.v1',
        planets_required: 3,
        planets_at_formation: 3,
      },
    ]);
    expect((await v2(person)).galaxies).toEqual([{ systemId: system, formedAt: stored[0]!.formed_at.toISOString() }]);

    // The version 1 answer is exactly what it was: no galaxies list, so a client built before galaxies still parses it.
    const old = await world.placeGroups(person.authority, {});
    if (old.kind !== 'read') throw new Error('CI groups read refused');
    expect(old.groups.version).toBe('universe-place-groups.v1');
    expect('galaxies' in old.groups).toBe(false);
    expect(PlaceGroupsSchema.safeParse(old.groups).success).toBe(true);
  });

  it('never rewrites, and never writes a second, however much is read afterwards', async () => {
    const person = await seedPerson(db());
    for (const topic of LEARNING.slice(0, 3)) await readPlanet(person, topic);
    await cartograph(person);
    const written = await galaxiesOf(person);
    expect(written).toHaveLength(1);
    // Reading on forms the fourth planet (a later delta): the galaxy is the same row.
    await readPlanet(person, LEARNING[3]!);
    await cartograph(person);
    expect(await planetCount(person)).toBe(4);
    expect(await galaxiesOf(person)).toEqual(written);
    // The database refuses an update of any column, whoever asks.
    for (const change of [
      'planets_required = 2',
      'planets_at_formation = 9',
      'formed_at = now()',
      'revision = revision + 1',
    ])
      await expect(
        sql
          .raw(`update geography.galaxies set ${change} where universe_id = '${person.universeId}'::uuid`)
          .execute(db()),
      ).rejects.toThrow('GEOGRAPHY_GALAXY_IMMUTABLE');
    expect(await galaxiesOf(person)).toEqual(written);
  });

  it('writes nothing but the galaxy: no place, route, delta, state, group or membership changes', async () => {
    const person = await seedPerson(db());
    for (const topic of LEARNING.slice(0, 2)) await readPlanet(person, topic);
    await readEarthSystem(person);
    await cartograph(person);
    expect(await galaxiesOf(person)).toEqual([]);
    const before = await mapOf(person);
    expect(before['objects']!.length).toBeGreaterThan(4);

    const system = await systemIdOf(person, 'machine-learning');
    const scope = makeWithPersonalScope(db(), { lockTimeoutMs: 5000 });
    const written = await scope(person.authority, (own) =>
      geographyStore.saveGalaxies(own, [
        {
          systemObjectId: system,
          formedAt: new Date().toISOString(),
          revision: 1,
          ruleVersion: 'galaxy-rule.v1',
          planetsRequired: 2,
          planetsAtFormation: 2,
        },
      ]),
    );
    expect(written.kind).toBe('entered');
    expect(await galaxiesOf(person)).toHaveLength(1);
    expect(await mapOf(person)).toEqual(before);
  });

  it('refuses a galaxy that holds fewer planets than it asked for, and one for a system that is not stored', async () => {
    const person = await seedPerson(db());
    await readEarthSystem(person);
    await cartograph(person);
    const system = await systemIdOf(person, 'earth');
    const insert = (id: string, required: number, held: number) =>
      sql`insert into geography.galaxies(universe_id, privacy_epoch, system_id, formed_at, revision, rule_version, planets_required, planets_at_formation)
        values (${person.universeId}::uuid, 1, ${id}::uuid, now(), 1, 'galaxy-rule.v1', ${required}, ${held})`.execute(
        db(),
      );
    await expect(insert(system, 3, 2)).rejects.toThrow();
    await expect(insert('0199a000-0000-7000-8000-00000000f00d', 3, 3)).rejects.toThrow();
    await expect(insert(system, 13, 13)).rejects.toThrow();
    expect(await galaxiesOf(person)).toEqual([]);
  });

  it('takes a lowered number at the next structural delta, and the friend visit copy is the same before and after', async () => {
    const person = await seedPerson(db());
    for (const topic of LEARNING.slice(0, 2)) {
      await readPlanet(person, topic);
      await cartograph(person);
    }
    expect(await planetCount(person)).toBe(2);
    const owner: Friend = await seedFriend(db(), cases.friends, { person });
    const friend = await seedFriend(db(), cases.friends);
    await befriend(cases.friends, owner, friend);
    const learning = await systemIdOf(person, 'machine-learning');
    expectAccepted(await setVisibility(cases, owner, { mode: 'all_friends' }, [learning]));

    // Every column the copy holds, except the Geography revision it was last drawn from: that moves with every applied delta
    // (the Earth delta below too), says nothing a visitor reads, and is not what a promotion changes.
    const copyOf = async () => {
      const out: Record<string, unknown[]> = {};
      for (const table of ['visit_publications', 'visit_systems', 'visit_planets'])
        out[table] = (
          await sql`select * from ${sql.table(`social.${table}`)} where universe_id = ${person.universeId}::uuid order by 1, 2`.execute(
            db(),
          )
        ).rows.map((row) => {
          const { geography_revision: _drawnFrom, ...rest } = row as Record<string, unknown>;
          return rest;
        });
      return JSON.parse(JSON.stringify(out)) as Record<string, unknown[]>;
    };
    const visitOf = async () => {
      const result = await visit(cases, friend, { kind: 'person', personId: owner.person.personId });
      if (result.kind !== 'ok') throw new Error('CI visit refused');
      return result.value;
    };
    const copyBefore = await copyOf();
    const visitBefore = await visitOf();
    expect(copyBefore['visit_systems']).toHaveLength(1);
    expect(copyBefore['visit_planets']).toHaveLength(2);
    expect(visitBefore.status).toBe('available');

    // The catalogue release that lowers Machine learning's number to 2 changes nothing by itself: no delta has been applied.
    const system = (await readCatalogueIn(db())).concept('machine-learning')!;
    expect(
      await appendRelease(
        db(),
        [
          {
            kind: 'revise',
            draft: {
              id: system.id,
              kind: 'system',
              parentId: null,
              label: system.label,
              meaning: system.meaning,
              question: system.question,
              sceneFamily: system.sceneFamily,
              haze: system.haze,
              sameMeaningAs: [],
              galaxyPlanets: 2,
            },
          },
        ],
        'operator',
      ),
    ).toMatchObject({ kind: 'appended' });
    expect(await galaxiesOf(person)).toEqual([]);

    // The next delta the person applies (here, Earth's system, which is not shared) promotes Machine learning.
    await readEarthSystem(person);
    await cartograph(person);
    const stored = await galaxiesOf(person);
    expect(stored).toEqual([
      expect.objectContaining({ system_id: learning, planets_required: 2, planets_at_formation: 2 }),
    ]);

    // Whatever else the worker does for the copy, it holds the same rows and a visitor receives the same answer.
    expect(await cases.refresh({ universeId: person.universeId, privacyEpoch: 1 })).toBe('unchanged');
    expect(await copyOf()).toEqual(copyBefore);
    expect(await visitOf()).toEqual(visitBefore);
    expect(JSON.stringify(await visitOf())).not.toMatch(/galax/i);
  });

  it('never takes a galaxy away when the number is set to never and a topic is retired', async () => {
    const person = await seedPerson(db());
    for (const topic of LEARNING.slice(0, 3)) await readPlanet(person, topic);
    await cartograph(person);
    const written = await galaxiesOf(person);
    expect(written).toHaveLength(1);
    // The fourth topic is read while the catalogue is as it was (a retired release changes what a coverage is admitted against),
    // then a release sets the number to never and retires another topic, and the delta that forms the fourth planet is applied under it.
    await readPlanet(person, LEARNING[3]!);
    const system = (await readCatalogueIn(db())).concept('machine-learning')!;
    const outcome = await appendRelease(
      db(),
      [
        {
          kind: 'revise',
          draft: {
            id: system.id,
            kind: 'system',
            parentId: null,
            label: system.label,
            meaning: system.meaning,
            question: system.question,
            sceneFamily: system.sceneFamily,
            haze: system.haze,
            sameMeaningAs: [],
            galaxyPlanets: 0,
          },
        },
        { kind: 'retire', nodeId: LEARNING[0]!.topic },
      ],
      'operator',
    );
    expect(outcome).toMatchObject({ kind: 'appended' });
    await cartograph(person);
    expect(await planetCount(person)).toBe(4);
    expect(await galaxiesOf(person)).toEqual(written);
  });

  describe('the catalogue column', () => {
    it('refuses a galaxy override outside 0 to 12 and on a topic, and takes one on a system', async () => {
      const revision = (node: string, galaxy: number) =>
        sql`insert into content.concept_node_revisions(node_id, revision, introduced_in, label, meaning, meaning_sha256, galaxy_planets)
          values (${node}, 90, 99, 'Fixture', 'A fixture meaning, long enough for the check.', ${'a'.repeat(64)}, ${galaxy})`;
      const inRolledBackRelease = async (node: string, galaxy: number) => {
        const attempt = db()
          .transaction()
          .execute(async (trx) => {
            await sql`insert into content.concept_releases(release_id, digest, source) values (99, ${'b'.repeat(64)}, 'operator')`.execute(
              trx,
            );
            await revision(node, galaxy).execute(trx);
            throw new Error('ROLLED_BACK_ON_PURPOSE');
          });
        return attempt;
      };
      await expect(inRolledBackRelease('machine-learning', 3)).rejects.toThrow('ROLLED_BACK_ON_PURPOSE');
      await expect(inRolledBackRelease('machine-learning', 13)).rejects.toThrow(/galaxy_planets_check/);
      await expect(inRolledBackRelease(LEARNING[0]!.topic, 3)).rejects.toThrow('CONTENT_GALAXY_PLANETS_NOT_A_SYSTEM');
    });
  });
});
