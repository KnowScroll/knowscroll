import { sql } from 'kysely';
import { planSnapshot } from '@knowscroll/backend/modules/content';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PlaceGroups } from '@knowscroll/contracts';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { signal } from '../support/fixture-model.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { geographyWorld, type GeographyWorld } from '../support/geography-world.js';

/**
 * Superclusters and clusters (#871, D-446) on real PostgreSQL: code groups a person's stars by the catalogue's closeness scores,
 * once, and the Cartographer's model only names the groups. Sources and model answers are authored CI fixtures.
 */
const CONCEPTS = planSnapshot().all();
/** A planet topic of a system and two of its facets: two units on them form the system. */
function topicOf(system: string) {
  const planet = CONCEPTS.find((concept) => concept.parent === system && concept.facets.length >= 2)!;
  return { topic: planet.id, facets: [planet.facets[0]!.id, planet.facets[1]!.id] as const };
}
const EARTH = topicOf('earth');
/** Another planet topic of Earth: one unit on it touches the star and forms nothing. */
const ELSEWHERE_ON_EARTH = CONCEPTS.find((concept) => concept.parent === 'earth' && concept.id !== EARTH.topic)!;
const SPACE = topicOf('space');
const LEARNING = topicOf('machine-learning');

interface NamingItem {
  readonly key: string;
  readonly level: string;
  readonly starNames: readonly string[];
}

describe('Superclusters and clusters (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  beforeAll(async () => {
    world = await geographyWorld('place_groups');
  });
  afterAll(() => world.close());

  /** Two units on two facets of one planet topic: enough for its system and star. */
  async function readSystem(person: FixturePerson, { topic, facets }: ReturnType<typeof topicOf>) {
    for (const facet of facets) await world.observe(person, await world.fixture(undefined, topic, [facet]));
  }
  /** Runs the person's active run once. `names` answers the groups the run asks about; `undefined` answers garbage. */
  async function cartograph(
    person: FixturePerson,
    names?: (asked: readonly NamingItem[]) => readonly { key: string; name: string }[],
  ) {
    const runId = (await world.state(person)).activeRunId;
    if (!runId) throw new Error('CI expected an active Cartographer run');
    const run = world.runner(person, (context): FixtureScenario => {
      if (!names) return { kind: 'malformed' };
      const asked = (context.naming?.groups ?? []) as readonly NamingItem[];
      // The normal answer adds nothing to the due places (code applies them) and names the groups it was asked about.
      return {
        kind: 'success',
        text: JSON.stringify({ version: 'cartographer-proposal.v1', operations: [], groupNames: names(asked) }),
      };
    });
    await run.run(await world.job(person, runId), signal());
    return { calls: run.model.calls, runId };
  }
  async function groupsOf(person: FixturePerson): Promise<PlaceGroups> {
    const result = await world.placeGroups(person.authority, {});
    if (result.kind !== 'read') throw new Error('CI groups read refused');
    // A read that names no version is answered as it always was: version 1, which holds no galaxies.
    if (result.groups.version !== 'universe-place-groups.v1') throw new Error('CI expected version 1');
    return result.groups;
  }
  async function systemIdOf(person: FixturePerson, system: string) {
    const result = await world.snapshot(person);
    if (result.status !== 'ready') throw new Error('CI ready expected');
    const label = CONCEPTS.find((concept) => concept.id === system)!.label;
    return result.page.objects.find((place) => place.kind === 'system' && place.label === label)!.id;
  }
  /** Each cluster's name with its supercluster's name and its stars' system ids, in the order they formed. */
  function shape(groups: PlaceGroups) {
    return groups.clusters.map((cluster) => ({
      cluster: cluster.name,
      supercluster: groups.superclusters.find((group) => group.id === cluster.superclusterId)!.name,
      stars: groups.stars.filter((star) => star.clusterId === cluster.id).map((star) => star.systemId),
    }));
  }

  it('groups stars as they form, by closeness, for ever, and renames a group only when it gains a star', async () => {
    const person = await seedPerson(world.database.db);
    expect(await groupsOf(person)).toMatchObject({ superclusters: [], clusters: [], stars: [] });

    // Earth forms: a cluster and a supercluster form with it, and the model names both from the star's name.
    await readSystem(person, EARTH);
    const first = await cartograph(person, (asked) => {
      expect(asked.map((group) => [group.key, group.level, group.starNames])).toEqual([
        ['supercluster:earth', 'supercluster', ['Earth']],
        ['cluster:earth', 'cluster', ['Earth']],
      ]);
      return [
        { key: 'supercluster:earth', name: 'The natural world' },
        { key: 'cluster:earth', name: 'The living planet' },
      ];
    });
    expect(first.calls).toHaveLength(1);
    const earth = await systemIdOf(person, 'earth');
    expect(shape(await groupsOf(person))).toEqual([
      { cluster: 'The living planet', supercluster: 'The natural world', stars: [earth] },
    ]);

    // Space is close to Earth (0.6): it joins Earth's cluster, and both groups gained a star, so both get new names.
    await readSystem(person, SPACE);
    await cartograph(person, (asked) => {
      expect(asked.map((group) => [group.key, group.starNames])).toEqual([
        ['supercluster:earth', ['Earth', 'Space']],
        ['cluster:earth', ['Earth', 'Space']],
      ]);
      return [
        { key: 'supercluster:earth', name: 'Worlds and skies' },
        { key: 'cluster:earth', name: 'Earth and sky' },
      ];
    });
    const space = await systemIdOf(person, 'space');
    expect(shape(await groupsOf(person))).toEqual([
      { cluster: 'Earth and sky', supercluster: 'Worlds and skies', stars: [earth, space] },
    ]);

    // Machine learning is far from both (0.10, 0.15): its own cluster and supercluster. The model answers garbage, so the
    // new groups take the star's name, and the older groups, which gained nothing, keep theirs.
    await readSystem(person, LEARNING);
    await cartograph(person);
    const learning = await systemIdOf(person, 'machine-learning');
    const groups = await groupsOf(person);
    expect(shape(groups)).toEqual([
      { cluster: 'Earth and sky', supercluster: 'Worlds and skies', stars: [earth, space] },
      { cluster: 'Machine learning', supercluster: 'Machine learning', stars: [learning] },
    ]);

    // Reading more under a grouped star forms a planet; no group gains a star, so nothing is asked and nothing is renamed.
    // A name for a group the run did not ask about is refused: the model gets its one repair, gives it again, and the rules
    // alone form the planet.
    await world.observe(person, await world.fixture(undefined, EARTH.topic, [EARTH.facets[0]]));
    const planet = await cartograph(person, (asked) => {
      expect(asked).toEqual([]);
      return [{ key: 'cluster:earth', name: 'Renamed for nothing' }];
    });
    expect(planet.calls).toHaveLength(2);
    const map = await world.snapshot(person);
    expect(map.status === 'ready' && map.page.objects.some((place) => place.kind === 'planet')).toBe(true);
    const { superclusters, clusters, stars } = await groupsOf(person);
    expect({ superclusters, clusters, stars }).toEqual({
      superclusters: groups.superclusters,
      clusters: groups.clusters,
      stars: groups.stars,
    });
  });

  it('uses the first star’s name when code refuses the model’s, and never a name for a group it did not ask about', async () => {
    const person = await seedPerson(world.database.db);
    await readSystem(person, LEARNING);
    await cartograph(person, () => [
      // A count, and a word that says how much was read: refused.
      { key: 'cluster:machine-learning', name: 'Your 2 big ideas' },
      // A star's own name: refused, a group is named more broadly than its star.
      { key: 'supercluster:machine-learning', name: 'Machine learning' },
      { key: 'cluster:space', name: 'Not asked about' },
    ]);
    expect(shape(await groupsOf(person))).toEqual([
      {
        cluster: 'Machine learning',
        supercluster: 'Machine learning',
        stars: [await systemIdOf(person, 'machine-learning')],
      },
    ]);
    const sources = await sql<{ name_source: string }>`select name_source from geography.place_groups
      where universe_id = ${person.universeId}::uuid order by formed_order`.execute(world.database.db);
    expect(sources.rows.map((row) => row.name_source)).toEqual(['first_star', 'first_star']);
  });

  it('groups a star that formed before grouping existed on the person’s next run, once, asking the model for the names', async () => {
    const person = await seedPerson(world.database.db);
    await readSystem(person, EARTH);
    await cartograph(person, () => []);
    // As if the star had formed before this release: no group holds it.
    await sql`delete from geography.group_members where universe_id = ${person.universeId}::uuid`.execute(
      world.database.db,
    );
    await sql`delete from geography.place_groups where universe_id = ${person.universeId}::uuid`.execute(
      world.database.db,
    );
    expect((await groupsOf(person)).stars).toEqual([]);

    // One more reading under the star: no place is due, yet the run asks the model, because a star waits for its groups.
    const elsewhere = [ELSEWHERE_ON_EARTH.facets[0]!.id, ELSEWHERE_ON_EARTH.facets[1]!.id];
    await world.observe(person, await world.fixture(undefined, ELSEWHERE_ON_EARTH.id, [elsewhere[0]!]));
    const next = await cartograph(person, (asked) => {
      expect(asked.map((group) => group.key)).toEqual(['supercluster:earth', 'cluster:earth']);
      return [
        { key: 'supercluster:earth', name: 'The natural world' },
        { key: 'cluster:earth', name: 'The living planet' },
      ];
    });
    expect(next.calls).toHaveLength(1);
    expect(shape(await groupsOf(person))).toEqual([
      { cluster: 'The living planet', supercluster: 'The natural world', stars: [await systemIdOf(person, 'earth')] },
    ]);

    // Once grouped, reading that forms nothing asks no model again.
    await world.observe(person, await world.fixture(undefined, ELSEWHERE_ON_EARTH.id, [elsewhere[1]!]));
    const after = await cartograph(person, () => []);
    expect(after.calls).toHaveLength(0);
  });

  it('refuses to move a star to another cluster or a cluster to another supercluster', async () => {
    const person = await seedPerson(world.database.db);
    await readSystem(person, EARTH);
    await cartograph(person, () => []);
    await expect(
      sql`update geography.group_members set joined_order = joined_order + 1 where universe_id = ${person.universeId}::uuid`.execute(
        world.database.db,
      ),
    ).rejects.toThrow('GEOGRAPHY_GROUP_MEMBER_IMMUTABLE');
    await expect(
      sql`update geography.place_groups set formed_order = formed_order + 10 where universe_id = ${person.universeId}::uuid`.execute(
        world.database.db,
      ),
    ).rejects.toThrow('GEOGRAPHY_GROUP_IMMUTABLE');
    // A name may change: that is how a group that gains a star is renamed.
    await sql`update geography.place_groups set name = 'Renamed' where universe_id = ${person.universeId}::uuid`.execute(
      world.database.db,
    );
  });
});
