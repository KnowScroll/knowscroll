import { sql } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FacetScrolls } from '@knowscroll/contracts';
import { signal } from '../support/fixture-model.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { facet, geographyWorld, otherFacet, topic, type GeographyWorld } from '../support/geography-world.js';

/**
 * The Scrolls a person read under one of their regions' facet (#977, D-491) on real PostgreSQL: the reading is the person's own
 * trusted coverage, the titles and "published" are Content's released Scrolls, and only `more` says anything of the unread. Sources
 * are authored CI fixtures; no model, provider or real reading is claimed.
 */
describe('Own facet Scrolls (real PostgreSQL CI fixtures)', () => {
  // One world for each test: the library is shared by everyone in a database, so a Scroll another test released would
  // count as an unread one here.
  let world: GeographyWorld;
  beforeEach(async () => {
    world = await geographyWorld('facet_scrolls');
  });
  afterEach(() => world.close());

  type Source = Awaited<ReturnType<GeographyWorld['fixture']>>;
  /** A released Scroll of the facet, titled, with its own explanation unit. */
  const scrollOn = (title: string, facets = [facet]) => world.fixture(undefined, topic, facets, title);

  /** The person reads three units over two facets, so the planet and its regions form by the rules. */
  async function personWithPlanet(first: readonly { source: Source; minutesAgo: number }[]) {
    const person = await seedPerson(world.database.db);
    for (const { source, minutesAgo } of first) await world.observe(person, source, [], minutesAgo);
    const runId = (await world.state(person)).activeRunId;
    if (!runId) throw new Error('CI expected an active Cartographer run');
    await world.runner(person).run(await world.job(person, runId), signal());
    return person;
  }
  async function regionOf(person: FixturePerson, facetId: string) {
    const row = await sql<{ id: string }>`select id from geography.objects
      where universe_id = ${person.universeId}::uuid and payload ->> 'kind' = 'region' and payload ->> 'conceptId' = ${facetId}`.execute(
      world.database.db,
    );
    if (row.rows.length !== 1) throw new Error(`CI expected one region for ${facetId}`);
    return row.rows[0]!.id;
  }
  async function scrollsOf(person: FixturePerson, regionId: string): Promise<FacetScrolls> {
    const result = await world.facetScrolls(person.authority, { version: 'universe-facet-scrolls.v1', regionId });
    if (result.kind !== 'read') throw new Error(`CI facet Scrolls read refused: ${result.reason}`);
    return result.facetScrolls;
  }
  const status = (assetId: string, value: 'admitted' | 'held' | 'withdrawn') =>
    sql`update content.assets set status = ${value} where id = ${assetId}::uuid`.execute(world.database.db);

  it('lists the Scrolls read in the order first read, says there is more until the last is read, and never names the unread', async () => {
    const hemispheres = await scrollOn('Two hemispheres', [otherFacet]);
    const tilt = await scrollOn('The tilt');
    const reasons = await scrollOn('The reasons');
    const unread = await scrollOn('Hidden until read');
    // The person reads the second Scroll of the library first, then the first, then one more on the other facet.
    const person = await personWithPlanet([
      { source: reasons, minutesAgo: 90 },
      { source: hemispheres, minutesAgo: 80 },
      { source: tilt, minutesAgo: 70 },
    ]);
    const region = await regionOf(person, facet);

    const two = await scrollsOf(person, region);
    expect(two).toMatchObject({
      status: 'ready',
      regionId: region,
      scrolls: [
        { assetId: reasons.assetId, title: 'The reasons' },
        { assetId: tilt.assetId, title: 'The tilt' },
      ],
      more: true,
    });
    const text = JSON.stringify(two);
    expect(text).not.toContain('Hidden until read');
    expect(text).not.toContain(unread.assetId);
    expect(text).not.toContain(unread.unit);

    // Reading the first one again later never moves it: the order is the order of first reading.
    await world.observe(person, reasons, [], 30);
    expect((await scrollsOf(person, region)) as { scrolls: unknown }).toMatchObject({
      scrolls: [{ assetId: reasons.assetId }, { assetId: tilt.assetId }],
    });

    // The last unread Scroll is read: three titles, and nothing more.
    await world.observe(person, unread, [], 20);
    const three = await scrollsOf(person, region);
    expect(three).toMatchObject({
      status: 'ready',
      scrolls: [
        { assetId: reasons.assetId },
        { assetId: tilt.assetId },
        { assetId: unread.assetId, title: 'Hidden until read' },
      ],
      more: false,
    });

    // The other facet of the same planet lists only what was read under it.
    expect(await scrollsOf(person, await regionOf(person, otherFacet))).toMatchObject({
      scrolls: [{ assetId: hemispheres.assetId, title: 'Two hemispheres' }],
      more: false,
    });
  });

  it('never counts a held or withdrawn Scroll toward more, and counts it again when it is released', async () => {
    const a = await scrollOn('First of two');
    const b = await scrollOn('Second of two');
    const other = await scrollOn('The planet’s other facet', [otherFacet]);
    const person = await personWithPlanet([
      { source: a, minutesAgo: 60 },
      { source: b, minutesAgo: 50 },
      { source: other, minutesAgo: 40 },
    ]);
    const region = await regionOf(person, facet);
    // Both Scrolls the library holds for this facet are read.
    expect(await scrollsOf(person, region)).toMatchObject({ status: 'ready', more: false });

    const held = await scrollOn('Held for an operator');
    const withdrawn = await scrollOn('Withdrawn later');
    await status(held.assetId, 'held');
    await status(withdrawn.assetId, 'withdrawn');
    expect(await scrollsOf(person, region)).toMatchObject({ more: false });

    await status(held.assetId, 'admitted');
    expect(await scrollsOf(person, region)).toMatchObject({ more: true });
    await status(held.assetId, 'withdrawn');
    expect(await scrollsOf(person, region)).toMatchObject({ more: false });
  });

  it('leaves out a Scroll that was read and has since been withdrawn, because it can no longer be opened', async () => {
    const a = await scrollOn('Stays released');
    const b = await scrollOn('Withdrawn after reading');
    const c = await scrollOn('The planet’s other facet', [otherFacet]);
    const person = await personWithPlanet([
      { source: a, minutesAgo: 60 },
      { source: b, minutesAgo: 50 },
      { source: c, minutesAgo: 40 },
    ]);
    const region = await regionOf(person, facet);
    expect(await scrollsOf(person, region)).toMatchObject({
      scrolls: [{ assetId: a.assetId }, { assetId: b.assetId }],
    });
    await status(b.assetId, 'withdrawn');
    const after = await scrollsOf(person, region);
    expect(after).toMatchObject({ status: 'ready', scrolls: [{ assetId: a.assetId }] });
    expect(JSON.stringify(after)).not.toContain('Withdrawn after reading');
  });

  it('refuses another person’s region, a planet, a system and an unknown id as one answer', async () => {
    const a = await scrollOn('Owner’s first');
    const b = await scrollOn('Owner’s second');
    const c = await scrollOn('Owner’s other facet', [otherFacet]);
    const owner = await personWithPlanet([
      { source: a, minutesAgo: 60 },
      { source: b, minutesAgo: 50 },
      { source: c, minutesAgo: 40 },
    ]);
    const region = await regionOf(owner, facet);
    const stranger = await seedPerson(world.database.db);
    const ask = (person: FixturePerson, regionId: string) =>
      world.facetScrolls(person.authority, { version: 'universe-facet-scrolls.v1', regionId });
    expect(await ask(owner, region)).toMatchObject({ kind: 'read' });
    const refused = { kind: 'refused', reason: 'region_not_found' };
    expect(await ask(stranger, region)).toEqual(refused);
    // Not a region: the owner's own planet and system, and an id that is no place at all.
    for (const kind of ['planet', 'system'] as const) {
      const place = await sql<{ id: string }>`select id from geography.objects
        where universe_id = ${owner.universeId}::uuid and payload ->> 'kind' = ${kind}`.execute(world.database.db);
      expect(await ask(owner, place.rows[0]!.id)).toEqual(refused);
    }
    expect(await ask(owner, '0199a000-0000-7000-8000-0000000000ff')).toEqual(refused);
    // The stranger's own world is unaffected: nothing of the owner's reading is read for them.
    expect(await ask(stranger, '0199a000-0000-7000-8000-0000000000ff')).toEqual(refused);
  });

  it('is a read only: it records no exposure, evidence or demand and moves no revision', async () => {
    const a = await scrollOn('Read only one');
    const b = await scrollOn('Read only two');
    const c = await scrollOn('Read only other', [otherFacet]);
    const person = await personWithPlanet([
      { source: a, minutesAgo: 60 },
      { source: b, minutesAgo: 50 },
      { source: c, minutesAgo: 40 },
    ]);
    const region = await regionOf(person, facet);
    const counts = async () =>
      (
        await sql<{ n: string }>`select (
          (select count(*) from experience.exposures where universe_id = ${person.universeId}::uuid) +
          (select count(*) from geography.deltas where universe_id = ${person.universeId}::uuid) +
          (select count(*) from personal_context.coverage_supports where universe_id = ${person.universeId}::uuid))::text as n`.execute(
          world.database.db,
        )
      ).rows[0]!.n;
    const before = { counts: await counts(), state: await world.state(person) };
    await scrollsOf(person, region);
    await scrollsOf(person, region);
    expect({ counts: await counts(), state: await world.state(person) }).toEqual(before);
  });
});
