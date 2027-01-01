import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { standingsReaderFor } from '@knowscroll/backend/modules/access/nest-providers';
import { makeBuildWaitingMaps, makeStartWaitingMap } from '@knowscroll/backend/modules/geography/nest-providers';
import { waitingUniversesReaderFor } from '@knowscroll/backend/modules/personal-context/nest-providers';
import { accessCases } from '../support/access.js';
import { signal } from '../support/fixture-model.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { facet, geographyWorld, otherFacet, topic, type GeographyWorld } from '../support/geography-world.js';
import { setRecording } from '../support/recording-person.js';

const UNIVERSE_GROUP = '0190a000-0000-4000-8000-000000000001';

/**
 * A person reads without the Universe, then gets it (D-522). Their map must be the one a twin has who read the same things on the
 * same days and always had it. The sources are authored CI fixtures; the places are formed by the rules, because no model answers.
 */
describe('the map of somebody who gets the Universe later (real PostgreSQL)', () => {
  let world: GeographyWorld;
  beforeAll(async () => {
    world = await geographyWorld('universe_catch_up');
  });
  afterAll(() => world.close());

  const access = () => accessCases(world.database.db);
  const runsOf = async (person: FixturePerson) =>
    world.database.db.selectFrom('geography.runs').select('id').where('universe_id', '=', person.universeId).execute();

  /** What the queue's consumer does, in the API's and the worker's own parts. */
  const buildWaitingMaps = () =>
    makeBuildWaitingMaps({
      enabled: () => true,
      readWaiting: waitingUniversesReaderFor(world.database.db),
      readStandings: standingsReaderFor(world.database.db),
      start: makeStartWaitingMap(world.base),
    })(signal());

  /** Runs the person's active runs until none is left, as the worker does, with a model that cannot answer. */
  async function finishMap(person: FixturePerson): Promise<number> {
    for (let runs = 0; runs < 20; runs++) {
      const { activeRunId } = await world.state(person);
      if (activeRunId === undefined) return runs;
      const { run } = world.runner(person, () => ({ kind: 'server_error', status: 503 }));
      await run(await world.job(person, activeRunId), signal());
    }
    throw new Error('the map never finished');
  }

  /** The map without what differs between two people by design: IDs, and the times and revisions of their own runs. */
  async function mapOf(person: FixturePerson) {
    const snapshot = await world.snapshot(person);
    if (!('page' in snapshot)) return [];
    const kindOf = new Map(snapshot.page.objects.map((place) => [place.id, `${place.kind}:${place.label}`]));
    return snapshot.page.objects
      .map((place) => ({
        place: `${place.kind}:${place.label}`,
        parent: kindOf.get(place.parent.id) ?? place.parent.kind,
        activity: place.activity,
        truthStatus: place.truthStatus,
      }))
      .sort((a, b) => a.place.localeCompare(b.place));
  }

  it('is the same as the map of a twin who always had it, and nothing is built before', async () => {
    const { database, fixture, observe } = world;
    const [twin, later] = [await seedPerson(database.db), await seedPerson(database.db)];
    const admin = await seedPerson(database.db);
    await access().grantAdmin(admin.accountId);
    const only = await access().change(
      admin.accountId,
      { thing: 'group', groupId: UNIVERSE_GROUP, to: 'Has the Universe' },
      { thing: 'member', groupId: UNIVERSE_GROUP, accountId: twin.accountId, to: true },
      { thing: 'feature_group', feature: 'universe', groupId: UNIVERSE_GROUP, to: true },
      { thing: 'feature_everybody', feature: 'universe', to: false },
    );
    expect(only.status).toBe('saved');

    const sources = [];
    for (const facets of [[facet], [otherFacet], [facet]]) sources.push(await fixture(undefined, topic, facets));
    for (const [index, source] of sources.entries()) {
      const minutesAgo = 60 - index * 10;
      await observe(twin, source, [], minutesAgo);
      await finishMap(twin);
      await observe(later, source, [], minutesAgo);
      expect((await world.state(later)).activeRunId).toBeUndefined();
    }
    const expected = await mapOf(twin);
    expect(expected.map(({ place }) => place.split(':')[0])).toEqual(['planet', 'region', 'region', 'star', 'system']);

    // Without the Universe: the reading is kept, no run and no place, and the job leaves them alone.
    expect(await buildWaitingMaps()).toEqual({ started: 0 });
    expect(await runsOf(later)).toEqual([]);
    expect(await mapOf(later)).toEqual([]);

    const everybody = await access().change(admin.accountId, {
      thing: 'feature_everybody',
      feature: 'universe',
      to: true,
    });
    expect(everybody.status).toBe('saved');
    expect(await buildWaitingMaps()).toEqual({ started: 1 });
    await finishMap(later);
    expect(await mapOf(later)).toEqual(expected);

    // Again: nothing waits, so nobody gets another run.
    expect(await buildWaitingMaps()).toEqual({ started: 0 });
  });

  it('starts no run for somebody whose recording is paused, and starts it when they record again', async () => {
    const { database, fixture, observe } = world;
    const person = await seedPerson(database.db);
    const admin = await seedPerson(database.db);
    await access().grantAdmin(admin.accountId);
    await access().change(admin.accountId, { thing: 'feature_everybody', feature: 'universe', to: false });
    await observe(person, await fixture(undefined, topic, [facet]));
    await access().change(admin.accountId, { thing: 'feature_everybody', feature: 'universe', to: true });
    await setRecording(database, person, 1, false);
    expect(await buildWaitingMaps()).toEqual({ started: 0 });
    await setRecording(database, person, 2, true);
    expect(await buildWaitingMaps()).toEqual({ started: 1 });
  });

  /** Somebody with one run queued and more to read after it, and the switch of an admin. */
  async function withQueuedRun() {
    const { database, fixture, observe } = world;
    const [person, admin] = [await seedPerson(database.db), await seedPerson(database.db)];
    await access().grantAdmin(admin.accountId);
    await observe(person, await fixture(undefined, topic, [facet]));
    const { activeRunId } = await world.state(person);
    // Read during the run: normally the run that ends starts the next one.
    await observe(person, await fixture(undefined, topic, [otherFacet]));
    const universe = async (to: boolean) => {
      const saved = await access().change(admin.accountId, { thing: 'feature_everybody', feature: 'universe', to });
      expect(saved.status).toBe('saved');
    };
    return { person, job: await world.job(person, activeRunId!), universe };
  }

  it('a queued run asks again when it starts: it ends without a model call, and the map comes with the Universe', async () => {
    const { person, job, universe } = await withQueuedRun();
    await universe(false);
    const { run, model } = world.runner(person);
    await run(job, signal());
    expect(model.calls).toHaveLength(0);
    expect((await world.state(person)).activeRunId).toBeUndefined();
    expect(await mapOf(person)).toEqual([]);
    // The same wake again finds nothing to do.
    await run(job, signal());
    expect(await runsOf(person)).toHaveLength(1);

    await universe(true);
    expect(await buildWaitingMaps()).toEqual({ started: 1 });
    await finishMap(person);
    expect((await mapOf(person)).map(({ place }) => place.split(':')[0])).toContain('star');
  });

  it('a run that was under way starts no other for somebody who lost the Universe meanwhile', async () => {
    const { person, job, universe } = await withQueuedRun();
    const { run } = world.runner(person, async () => {
      await universe(false);
      return { kind: 'server_error', status: 503 };
    });
    await run(job, signal());
    expect((await world.state(person)).activeRunId).toBeUndefined();
    expect(await runsOf(person)).toHaveLength(1);
    await universe(true);
  });

  it('the job starts nobody who lost the Universe after it made its list', async () => {
    const { person, job, universe } = await withQueuedRun();
    await universe(false);
    await world.runner(person).run(job, signal());
    const readWaiting = waitingUniversesReaderFor(world.database.db);
    const waiting = await readWaiting({ after: null, limit: 200 });
    const own = waiting.find(({ accountId }) => accountId === person.accountId);
    expect(own).toBeDefined();
    expect(await makeStartWaitingMap(world.base)(own!)).toBe(false);
    expect(await runsOf(person)).toHaveLength(1);
    await universe(true);
    expect(await makeStartWaitingMap(world.base)(own!)).toBe(true);
  });
});
