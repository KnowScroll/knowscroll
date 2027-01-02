import { sql } from 'kysely';
import { planSnapshot } from '@knowscroll/backend/modules/content';
import { backfillGroupsQueue } from '@knowscroll/backend/modules/geography';
import { makeBackfillGroups, sendBackfillGroups } from '@knowscroll/backend/modules/geography/nest-providers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PlaceGroups } from '@knowscroll/contracts';
import { signal } from '../support/fixture-model.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { geographyWorld, type GeographyWorld } from '../support/geography-world.js';

/**
 * The operator's backfill of superclusters and clusters (#871, D-446) on real PostgreSQL: a person whose stars formed before
 * grouping existed is grouped at once, by the code a Cartographer run uses, with no model and no run. Sources are authored CI
 * fixtures; "formed before grouping existed" is made by deleting the groups a run wrote, as `place-groups.test.ts` does.
 */
const CONCEPTS = planSnapshot().all();
/** A planet topic of a system and two of its facets: two units on them form the system. */
function topicOf(system: string) {
  const planet = CONCEPTS.find((concept) => concept.parent === system && concept.facets.length >= 2)!;
  return { topic: planet.id, facets: [planet.facets[0]!.id, planet.facets[1]!.id] as const };
}
const EARTH = topicOf('earth');
const SPACE = topicOf('space');
const LEARNING = topicOf('machine-learning');
type Topic = ReturnType<typeof topicOf>;

describe('Backfilling groups for stars that formed before grouping existed (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  beforeAll(async () => {
    world = await geographyWorld('backfill_groups');
  });
  afterAll(() => world.close());
  const backfill = () => makeBackfillGroups(world.base);

  /** Two units on two facets of one planet topic: enough for its system and star. */
  async function readSystem(person: FixturePerson, { topic, facets }: Topic) {
    for (const facet of facets) await world.observe(person, await world.fixture(undefined, topic, [facet]));
  }
  /** Runs the person's active run once; the model answers garbage, so the rules alone form the places and name the groups. */
  async function cartograph(person: FixturePerson, names?: (asked: readonly { key: string }[]) => unknown[]) {
    const runId = (await world.state(person)).activeRunId;
    if (!runId) throw new Error('CI expected an active Cartographer run');
    const run = world.runner(person, (context) => {
      if (!names) return { kind: 'malformed' };
      const asked = (context.naming?.groups ?? []) as readonly { key: string }[];
      return {
        kind: 'success',
        text: JSON.stringify({ version: 'cartographer-proposal.v1', operations: [], groupNames: names(asked) }),
      };
    });
    await run.run(await world.job(person, runId), signal());
    return run.model.calls.length;
  }
  /** A person whose stars are all formed and grouped by live runs, in the order given. */
  async function grouped(topics: readonly Topic[]) {
    const person = await seedPerson(world.database.db);
    for (const topic of topics) {
      await readSystem(person, topic);
      await cartograph(person);
    }
    return person;
  }
  /** As if every star had formed before this release: no group holds any. */
  async function forgetGroups(person: FixturePerson) {
    await sql`delete from geography.group_members where universe_id = ${person.universeId}::uuid`.execute(
      world.database.db,
    );
    await sql`delete from geography.place_groups where universe_id = ${person.universeId}::uuid`.execute(
      world.database.db,
    );
  }
  async function groupsOf(person: FixturePerson): Promise<PlaceGroups> {
    const result = await world.placeGroups(person.authority, {});
    if (result.kind !== 'read') throw new Error('CI groups read refused');
    // A read that names no version is answered as it always was: version 1, which holds no galaxies.
    if (result.groups.version !== 'universe-place-groups.v1') throw new Error('CI expected version 1');
    return result.groups;
  }
  /** What a person's groups are, without the read's watermark: the ids are derived, so a regrouping gives the same ids. */
  async function shapeOf(person: FixturePerson) {
    const { superclusters, clusters, stars } = await groupsOf(person);
    return { superclusters, clusters, stars };
  }
  async function nameSources(person: FixturePerson) {
    const rows = await sql<{ level: string; name: string; name_source: string }>`
      select level, name, name_source from geography.place_groups
      where universe_id = ${person.universeId}::uuid order by formed_order`.execute(world.database.db);
    return rows.rows;
  }
  async function rootRevision(person: FixturePerson) {
    return (
      await world.database.db
        .selectFrom('identity.universes')
        .select('revision')
        .where('id', '=', person.universeId)
        .executeTakeFirstOrThrow()
    ).revision;
  }
  const jobFor = (person: FixturePerson, privacyEpoch = 1) => ({
    v: 1 as const,
    universeId: person.universeId,
    privacyEpoch,
  });

  it('groups every waiting star exactly as the runs did, once, naming each group after its first star, and changes nothing the second time', async () => {
    // Earth and Space are close (one cluster); machine learning is far from both (its own).
    const person = await grouped([EARTH, SPACE, LEARNING]);
    const live = await shapeOf(person);
    const liveNames = await nameSources(person);
    expect(live.clusters).toHaveLength(2);
    await forgetGroups(person);
    expect((await groupsOf(person)).stars).toEqual([]);

    const before = await rootRevision(person);
    expect(await backfill()(jobFor(person))).toEqual({ grouped: 3 });
    // The same groups, with the same ids, in the same clusters, as the runs made.
    expect(await shapeOf(person)).toEqual(live);
    // One settle forms every supercluster, then every cluster, so the order they formed in differs from the runs'; the groups do not.
    const byLevelAndName = (a: { level: string; name: string }, b: { level: string; name: string }) =>
      `${a.level}${a.name}`.localeCompare(`${b.level}${b.name}`);
    expect([...(await nameSources(person))].sort(byLevelAndName)).toEqual([...liveNames].sort(byLevelAndName));
    expect(await nameSources(person)).toEqual([
      { level: 'supercluster', name: 'Earth', name_source: 'first_star' },
      { level: 'supercluster', name: 'Machine learning', name_source: 'first_star' },
      { level: 'cluster', name: 'Earth', name_source: 'first_star' },
      { level: 'cluster', name: 'Machine learning', name_source: 'first_star' },
    ]);
    // It advances no revision, as the groups a run writes advance none either.
    expect(await rootRevision(person)).toBe(before);

    // A second job finds every star grouped and writes nothing.
    expect(await backfill()(jobFor(person))).toEqual({ grouped: 0 });
    expect(await shapeOf(person)).toEqual(live);
    expect(await rootRevision(person)).toBe(before);
  });

  it('leaves a person whose stars are all grouped as they are, and groups only the star that waits, moving nothing', async () => {
    const person = await grouped([EARTH, SPACE]);
    const live = await shapeOf(person);
    const names = await nameSources(person);
    expect(await backfill()(jobFor(person))).toEqual({ grouped: 0 });
    expect(await shapeOf(person)).toEqual(live);

    // Space formed before grouping existed and Earth did not: Space waits, joins Earth's cluster, and no group is renamed.
    const space = live.stars[1]!;
    await sql`delete from geography.group_members where universe_id = ${person.universeId}::uuid and system_id = ${space.systemId}::uuid`.execute(
      world.database.db,
    );
    expect((await groupsOf(person)).stars).toEqual([live.stars[0]]);
    expect(await backfill()(jobFor(person))).toEqual({ grouped: 1 });
    expect(await shapeOf(person)).toEqual(live);
    expect(await nameSources(person)).toEqual(names);
  });

  it('names a backfilled group by the model when it gains a star, as for any group', async () => {
    const person = await grouped([EARTH]);
    await forgetGroups(person);
    expect(await backfill()(jobFor(person))).toEqual({ grouped: 1 });
    expect((await nameSources(person)).map((group) => [group.name, group.name_source])).toEqual([
      ['Earth', 'first_star'],
      ['Earth', 'first_star'],
    ]);

    await readSystem(person, SPACE);
    expect(
      await cartograph(person, (asked) => {
        expect(asked.map((group) => group.key)).toEqual(['supercluster:earth', 'cluster:earth']);
        return [
          { key: 'supercluster:earth', name: 'Worlds and skies' },
          { key: 'cluster:earth', name: 'Earth and sky' },
        ];
      }),
    ).toBe(1);
    expect(await nameSources(person)).toEqual([
      { level: 'supercluster', name: 'Worlds and skies', name_source: 'model' },
      { level: 'cluster', name: 'Earth and sky', name_source: 'model' },
    ]);
  });

  it('does nothing for an owner who is not active or an epoch that has moved on, and groups once they are fine', async () => {
    const person = await grouped([EARTH]);
    await forgetGroups(person);
    // An epoch the universe is not at.
    expect(await backfill()(jobFor(person, 2))).toEqual({ grouped: 0 });
    // A person with no places.
    expect(await backfill()(jobFor(await seedPerson(world.database.db)))).toEqual({ grouped: 0 });
    await world.database.db
      .updateTable('identity.accounts')
      .set({ status: 'suspended' })
      .where('id', '=', person.accountId)
      .execute();
    expect(await backfill()(jobFor(person))).toEqual({ grouped: 0 });
    expect(await nameSources(person)).toEqual([]);
    await world.database.db
      .updateTable('identity.accounts')
      .set({ status: 'active' })
      .where('id', '=', person.accountId)
      .execute();
    expect(await backfill()(jobFor(person))).toEqual({ grouped: 1 });
    expect(await nameSources(person)).toHaveLength(2);
  });

  it('refuses a job that names more than a universe and an epoch', async () => {
    const person = await seedPerson(world.database.db);
    await expect(backfill()({ ...jobFor(person), name: 'Earth' })).rejects.toThrow();
    await expect(backfill()({ v: 1, universeId: 'not-a-uuid', privacyEpoch: 1 })).rejects.toThrow();
  });
});

describe('The operator’s sender of group backfills (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  beforeAll(async () => {
    world = await geographyWorld('backfill_groups_send');
  });
  afterAll(() => world.close());

  async function person(options: { readonly grouped: boolean }) {
    const p = await seedPerson(world.database.db);
    await world.observe(p, await world.fixture(undefined, EARTH.topic, [EARTH.facets[0]]));
    await world.observe(p, await world.fixture(undefined, EARTH.topic, [EARTH.facets[1]]));
    const runId = (await world.state(p)).activeRunId!;
    await world.runner(p, () => ({ kind: 'malformed' })).run(await world.job(p, runId), signal());
    if (!options.grouped)
      for (const table of ['group_members', 'place_groups'])
        await sql`delete from ${sql.table(`geography.${table}`)} where universe_id = ${p.universeId}::uuid`.execute(
          world.database.db,
        );
    return p;
  }
  const jobs = async () =>
    (
      await world.database.pool.query<{ data: { v: number; universeId: string; privacyEpoch: number } }>(
        'select data from pgboss.job where name = $1',
        [backfillGroupsQueue.name],
      )
    ).rows.map((row) => row.data);

  it('finds a universe with a star no group holds, oldest id first, names only the universe and its epoch, and respects limit, more and dry-run', async () => {
    const waiting = [
      await person({ grouped: false }),
      await person({ grouped: false }),
      await person({ grouped: false }),
    ];
    // Every star grouped: never found.
    await person({ grouped: true });
    // A universe that moved on to another epoch is not found: its stars belong to an epoch that is gone.
    const moved = await person({ grouped: false });
    await world.database.db
      .updateTable('identity.universes')
      .set({ privacy_epoch: 2 })
      .where('id', '=', moved.universeId)
      .execute();
    const oldestFirst = waiting.map((p) => p.universeId).sort();

    expect(await sendBackfillGroups(world.database.db, world.c.boss, { dryRun: true, limit: 10 })).toEqual({
      found: 3,
      queued: 0,
      more: false,
    });
    expect(await jobs()).toEqual([]);

    // A limit of 2 sends the two oldest and says one more is left.
    expect(await sendBackfillGroups(world.database.db, world.c.boss, { dryRun: false, limit: 2 })).toEqual({
      found: 2,
      queued: 2,
      more: true,
    });
    const sent = await jobs();
    expect(sent.map((job) => job.universeId).sort()).toEqual(oldestFirst.slice(0, 2));
    // A job names the universe and its epoch and nothing else.
    for (const job of sent) expect(job).toEqual({ v: 1, universeId: job.universeId, privacyEpoch: 1 });

    // Nothing is grouped by sending: all three are still found.
    expect(await sendBackfillGroups(world.database.db, world.c.boss, { dryRun: true, limit: 3 })).toEqual({
      found: 3,
      queued: 0,
      more: false,
    });

    // The worker groups the two that were sent; the third is still found, and then none is.
    const backfill = makeBackfillGroups(world.base);
    for (const universeId of oldestFirst.slice(0, 2))
      expect(await backfill({ v: 1, universeId, privacyEpoch: 1 })).toEqual({ grouped: 1 });
    expect(await sendBackfillGroups(world.database.db, world.c.boss, { dryRun: true, limit: 10 })).toEqual({
      found: 1,
      queued: 0,
      more: false,
    });
    expect(await backfill({ v: 1, universeId: oldestFirst[2]!, privacyEpoch: 1 })).toEqual({ grouped: 1 });
    expect(await sendBackfillGroups(world.database.db, world.c.boss, { dryRun: false, limit: 10 })).toEqual({
      found: 0,
      queued: 0,
      more: false,
    });
  });
});
