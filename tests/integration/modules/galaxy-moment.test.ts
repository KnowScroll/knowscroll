import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eraseCurrentExploration } from '@knowscroll/backend/erasure-registry';
import { applyQueueDeclarations, createBoss } from '@knowscroll/backend/infrastructure/jobs';
import { advanceScopeRevision } from '@knowscroll/backend/infrastructure/postgres';
import { clearExplorationQueue, recoverClearOperationsQueue } from '@knowscroll/backend/modules/identity';
import { clearExplorationFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { geographyStore, makeReadOwnGalaxies } from '@knowscroll/backend/modules/geography/nest-providers';
import { galaxyMomentStore, makeGalaxyMoments } from '@knowscroll/backend/modules/scenes/nest-providers';
import { clearReasoning } from '@knowscroll/backend/reasoning/nest-providers';
import { signal } from '../support/fixture-model.js';
import { seedPerson, type FixturePerson } from '../support/fixtures.js';
import { geographyWorld, type GeographyWorld } from '../support/geography-world.js';
import { releaseOneSnapshot } from '../support/release-one.js';

/**
 * The mark of the moment a subject becomes a galaxy (#982, D-493) on real PostgreSQL: claimed by one device, finished once, seen as
 * finished by the next, never lapsing, erased by Clear. Galaxies come from the real Cartographer over the authored CI fixtures of
 * release 1 of the catalogue (Machine learning has 4 servable topics, so its number is 3).
 */
const CONCEPTS = releaseOneSnapshot();
const LEARNING = CONCEPTS.children('machine-learning').map((topic) => ({
  topic: topic.id,
  facets: [topic.facets[0]!.id, topic.facets[1]!.id] as const,
}));

describe('The moment of a galaxy (real PostgreSQL CI fixtures)', () => {
  let world: GeographyWorld;
  let now = new Date();
  const db = () => world.database.db;
  const phone = randomUUID();
  const laptop = randomUUID();
  beforeAll(async () => {
    world = await geographyWorld('galaxy_moment');
  });
  afterAll(() => world.close());

  const moments = () =>
    makeGalaxyMoments({
      withScope: world.scope(),
      ownerActive: world.base.ownerActive,
      readGalaxies: makeReadOwnGalaxies({ ownerActive: world.base.ownerActive, store: geographyStore }),
      store: galaxyMomentStore,
      advance: advanceScopeRevision,
      notify: () => Promise.resolve(),
      newId: randomUUID,
      now: () => now,
    });
  const read = async (person: FixturePerson) => {
    const result = await moments().read(person.authority, { version: 'galaxy-moment.v1', readId: randomUUID() });
    if (result.kind !== 'accepted') throw new Error(`CI read refused: ${result.code}`);
    return result.value.awaiting;
  };
  const claim = async (person: FixturePerson, systemId: string, deviceToken: string) => {
    const result = await moments().claim(person.authority, { version: 'galaxy-moment.v1', systemId, deviceToken });
    if (result.kind !== 'accepted') throw new Error(`CI claim refused: ${result.code}`);
    return result.value;
  };
  const finish = (
    person: FixturePerson,
    input: { systemId: string; claimId: string; deviceToken: string; disposition: 'shown' | 'skipped' },
  ) => moments().finish(person.authority, { version: 'galaxy-moment.v1', ...input });
  const claimed = async (person: FixturePerson, systemId: string, deviceToken: string) => {
    const result = await claim(person, systemId, deviceToken);
    if (result.outcome !== 'claimed') throw new Error(`CI expected a claim, got ${result.reason}`);
    return result;
  };

  async function readPlanet(person: FixturePerson, topic: { topic: string; facets: readonly [string, string] }) {
    for (const facet of [topic.facets[0], topic.facets[1], topic.facets[0]])
      await world.observe(person, await world.fixture(undefined, topic.topic, [facet]));
  }
  async function cartograph(person: FixturePerson) {
    const runId = (await world.state(person)).activeRunId;
    if (!runId) throw new Error('CI expected an active Cartographer run');
    await world.runner(person, () => ({ kind: 'malformed' })).run(await world.job(person, runId), signal());
  }
  /** A person whose third Machine learning planet has just made the subject a galaxy. */
  async function galaxyPerson() {
    const person = await seedPerson(db());
    for (const topic of LEARNING.slice(0, 3)) await readPlanet(person, topic);
    await cartograph(person);
    const row = await sql<{ system_id: string }>`select system_id from geography.galaxies
      where universe_id = ${person.universeId}::uuid`.execute(db());
    expect(row.rows).toHaveLength(1);
    return { person, systemId: row.rows[0]!.system_id };
  }
  const rowsOf = async (person: FixturePerson) =>
    (
      await sql<{
        system_id: string;
        device_token: string;
        disposition: string | null;
      }>`select system_id, device_token, disposition from scenes.galaxy_moments
        where universe_id = ${person.universeId}::uuid`.execute(db())
    ).rows;

  it('has no row before the first claim, then claim and finish as shown, and the next device sees it finished', async () => {
    const { person, systemId } = await galaxyPerson();
    expect(await rowsOf(person)).toEqual([]);
    expect((await read(person)).map((galaxy) => galaxy.systemId)).toEqual([systemId]);
    expect(await rowsOf(person)).toEqual([]);

    const first = await claimed(person, systemId, phone);
    expect(await rowsOf(person)).toEqual([{ system_id: systemId, device_token: phone, disposition: null }]);
    expect((await read(person)).map((galaxy) => galaxy.systemId)).toEqual([systemId]);

    const done = await finish(person, { systemId, claimId: first.claimId, deviceToken: phone, disposition: 'shown' });
    expect(done).toMatchObject({ kind: 'accepted', value: { outcome: 'recorded', disposition: 'shown' } });
    expect(await rowsOf(person)).toEqual([{ system_id: systemId, device_token: phone, disposition: 'shown' }]);

    // The second device finds nothing awaiting, and a claim says why.
    expect(await read(person)).toEqual([]);
    expect(await claim(person, systemId, laptop)).toMatchObject({ outcome: 'not_claimed', reason: 'finished' });
    expect(await claim(person, systemId, phone)).toMatchObject({ outcome: 'not_claimed', reason: 'finished' });
  });

  it('repeats a finish with the same answer and keeps the first answer against a different one', async () => {
    const { person, systemId } = await galaxyPerson();
    const first = await claimed(person, systemId, phone);
    const input = { systemId, claimId: first.claimId, deviceToken: phone };
    await finish(person, { ...input, disposition: 'skipped' });
    expect(await finish(person, { ...input, disposition: 'skipped' })).toMatchObject({
      value: { outcome: 'already_finished', disposition: 'skipped' },
    });
    expect(await finish(person, { ...input, disposition: 'shown' })).toMatchObject({
      value: { outcome: 'already_finished', requestedDisposition: 'shown', disposition: 'skipped' },
    });
    expect((await rowsOf(person))[0]!.disposition).toBe('skipped');
    expect(await read(person)).toEqual([]);
  });

  it('refuses a finish from another device, another claim and a moment never claimed', async () => {
    const { person, systemId } = await galaxyPerson();
    expect(await finish(person, { systemId, claimId: randomUUID(), deviceToken: phone, disposition: 'shown' })).toEqual(
      { kind: 'refused', code: 'CONFLICT' },
    );
    const first = await claimed(person, systemId, phone);
    expect(
      await finish(person, { systemId, claimId: first.claimId, deviceToken: laptop, disposition: 'shown' }),
    ).toEqual({ kind: 'refused', code: 'CONFLICT' });
    expect(await finish(person, { systemId, claimId: randomUUID(), deviceToken: phone, disposition: 'shown' })).toEqual(
      { kind: 'refused', code: 'CONFLICT' },
    );
    expect((await rowsOf(person))[0]!.disposition).toBeNull();
  });

  it('gives a claim to one of two devices that race for it', async () => {
    const { person, systemId } = await galaxyPerson();
    const [a, b] = await Promise.all([claim(person, systemId, phone), claim(person, systemId, laptop)]);
    expect([a.outcome, b.outcome].sort()).toEqual(['claimed', 'not_claimed']);
    const loser = a.outcome === 'not_claimed' ? a : b;
    expect(loser).toMatchObject({ reason: 'already_claimed' });
    const rows = await rowsOf(person);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.device_token).toBe(a.outcome === 'claimed' ? phone : laptop);
  });

  it('answers the same device during its live claim with that claim, and lets another take an expired one over, however late', async () => {
    const { person, systemId } = await galaxyPerson();
    now = new Date();
    const first = await claimed(person, systemId, phone);
    now = new Date(now.getTime() + 10_000);
    expect(await claim(person, systemId, phone)).toMatchObject({
      outcome: 'claimed',
      replayed: true,
      claimId: first.claimId,
      expiresAt: first.expiresAt,
    });
    expect(await claim(person, systemId, laptop)).toMatchObject({ outcome: 'not_claimed', reason: 'already_claimed' });

    // No lapse: a month later the moment is still there, and the other device takes the old claim over.
    now = new Date(now.getTime() + 30 * 86_400_000);
    expect((await read(person)).map((galaxy) => galaxy.systemId)).toEqual([systemId]);
    const second = await claimed(person, systemId, laptop);
    expect(second.claimId).not.toBe(first.claimId);
    expect((await rowsOf(person))[0]!.device_token).toBe(laptop);
    // The first device's claim is gone, so its late finish is refused and the second device may finish.
    expect(
      await finish(person, { systemId, claimId: first.claimId, deviceToken: phone, disposition: 'shown' }),
    ).toEqual({ kind: 'refused', code: 'CONFLICT' });
    expect(
      await finish(person, { systemId, claimId: second.claimId, deviceToken: laptop, disposition: 'shown' }),
    ).toMatchObject({ value: { outcome: 'recorded' } });
    now = new Date();
  });

  it('refuses a claim for a system with no galaxy exactly as an unknown id, and writes nothing', async () => {
    const { person } = await galaxyPerson();
    const planet = await sql<{ id: string }>`select id from geography.objects
      where universe_id = ${person.universeId}::uuid and semantic_key like 'planet:%' limit 1`.execute(db());
    const [ofPlanet, ofUnknown] = [
      await claim(person, planet.rows[0]!.id, phone),
      await claim(person, randomUUID(), phone),
    ];
    const { systemId: _a, ...planetAnswer } = ofPlanet;
    const { systemId: _b, ...unknownAnswer } = ofUnknown;
    expect(planetAnswer).toEqual({ ...unknownAnswer, recordedAt: planetAnswer.recordedAt });
    expect(ofPlanet).toMatchObject({ outcome: 'not_claimed', reason: 'unavailable' });
    expect(await rowsOf(person)).toEqual([]);
  });

  it("never reaches another person's galaxy", async () => {
    const mine = await galaxyPerson();
    const other = await seedPerson(db());
    expect(await read(other)).toEqual([]);
    expect(await claim(other, mine.systemId, phone)).toMatchObject({ outcome: 'not_claimed', reason: 'unavailable' });
    expect(await rowsOf(mine.person)).toEqual([]);
  });

  it('is kept by the database too: no row without a galaxy, no change once finished, no takeover of a live claim', async () => {
    const { person, systemId } = await galaxyPerson();
    const orphan = sql`insert into scenes.galaxy_moments (universe_id, privacy_epoch, system_id, claim_id, device_token, claimed_at, claim_expires_at)
      values (${person.universeId}::uuid, 1, ${randomUUID()}::uuid, ${randomUUID()}::uuid, ${phone}::uuid, now(), now() + interval '30 seconds')`;
    await expect(orphan.execute(db())).rejects.toThrow(/foreign key/);

    const first = await claimed(person, systemId, phone);
    const takeover = sql`update scenes.galaxy_moments set claim_id = ${randomUUID()}::uuid, device_token = ${laptop}::uuid,
      claimed_at = now(), claim_expires_at = now() + interval '30 seconds' where system_id = ${systemId}::uuid`;
    await expect(takeover.execute(db())).rejects.toThrow(/GALAXY_MOMENT_CLAIM_HELD/);

    await finish(person, { systemId, claimId: first.claimId, deviceToken: phone, disposition: 'shown' });
    const rewrite = sql`update scenes.galaxy_moments set disposition = 'skipped' where system_id = ${systemId}::uuid`;
    await expect(rewrite.execute(db())).rejects.toThrow(/GALAXY_MOMENT_IMMUTABLE/);
  });

  it('is erased by Clear, and a galaxy formed after Clear shows its moment again', async () => {
    const { person, systemId } = await galaxyPerson();
    const first = await claimed(person, systemId, phone);
    await finish(person, { systemId, claimId: first.claimId, deviceToken: phone, disposition: 'shown' });
    expect(await rowsOf(person)).toHaveLength(1);

    const boss = createBoss(world.database.settings, 'install', {
      onError: () => undefined,
      onWarning: () => undefined,
    });
    await boss.start();
    try {
      await applyQueueDeclarations(boss, [clearExplorationQueue, recoverClearOperationsQueue]);
      const use = clearExplorationFor(world.database.db, boss, {
        reasoning: clearReasoning,
        eraseCore: eraseCurrentExploration,
      });
      const commandId = randomUUID();
      expect(
        await use.start(
          { accountId: person.accountId, universeId: person.universeId, privacyEpoch: person.authority.privacyEpoch },
          {
            version: 'clear-exploration.v1',
            commandId,
            expectedPrivacyEpoch: person.authority.privacyEpoch,
            confirmation: 'clear-exploration-preserve-keep-and-social',
          },
        ),
      ).toMatchObject({ kind: 'entered', value: { kind: 'ok' } });
      await use.process({ v: 1, accountId: person.accountId, commandId });
    } finally {
      await boss.stop({ graceful: false });
    }
    expect(await rowsOf(person)).toEqual([]);
    const galaxies = await sql`select 1 from geography.galaxies where universe_id = ${person.universeId}::uuid`.execute(
      db(),
    );
    expect(galaxies.rows).toEqual([]);

    // A galaxy that forms after Clear awaits its moment as a first one does.
    const epoch = (
      await sql<{
        privacy_epoch: number;
      }>`select privacy_epoch from identity.universes where id = ${person.universeId}::uuid`.execute(db())
    ).rows[0]!.privacy_epoch;
    expect(epoch).toBeGreaterThan(person.authority.privacyEpoch);
    const again: FixturePerson = { ...person, authority: { ...person.authority, privacyEpoch: epoch } };
    expect(await read(again)).toEqual([]);
    for (const topic of LEARNING.slice(0, 3)) await readPlanet(again, topic);
    await cartograph(again);
    const awaiting = await read(again);
    expect(awaiting).toHaveLength(1);
    expect(awaiting[0]!.systemId).not.toBe(systemId);
    const second = await claimed(again, awaiting[0]!.systemId, laptop);
    expect(second.outcome).toBe('claimed');
  });
});
