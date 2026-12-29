/**
 * What people earned when Scrolls still had questions (D-063, D-188, D-215), over a real PostgreSQL 16 database: nothing adds to it any more
 * (D-536), and it stays theirs to see in the Universe, to export and to erase. The rows are labelled CI fixtures written as they were stored.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportCurrentPerson, personalStores } from '@knowscroll/backend/erasure-registry';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { readEncounterTopics } from '@knowscroll/backend/modules/content/nest-providers';
import { accountAccessUseCases } from '@knowscroll/backend/modules/identity/nest-providers';
import { playUseCases } from '@knowscroll/backend/modules/play/nest-providers';
import { playStore } from '../../../packages/backend/src/modules/play/adapters/play-store.js';
import { openToEveryone } from '../support/audience.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { type FixturePerson } from '../support/fixtures.js';
import { recordingPerson } from '../support/recording-person.js';
import { storeOldRow } from '../support/stored-old-row.js';

const TOPIC = 'earth.seasons';

describe('landmarks and the Orbit of people who answered old questions (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let scroll: { readonly assetId: string; readonly revision: number };
  let play: ReturnType<typeof playUseCases>;
  const withPersonalScope = () => makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 });

  beforeAll(async () => {
    database = await createTestDatabase<Database>('play');
    scroll = await storeOldRow(database.db, {
      topicId: TOPIC,
      document: {
        schemaVersion: 'scroll-document.v2',
        title: 'An old Scroll about the moon Orrin',
        stops: [{ id: 'call-1', kind: 'call_it', prompt: 'How many bulges?', options: ['One', 'Two'], answer: 1 }],
      },
    });
    play = playUseCases({
      withPersonalScope: withPersonalScope(),
      fenceOwn: accountAccessUseCases({ db: database.db, lockTimeoutMs: 5_000 }).fenceOwnAccount,
      readTopics: readEncounterTopics,
    });
  });
  afterAll(() => database.drop());

  /** Answers one question right at `at`, as the server stored it then. */
  const answered = async (person: FixturePerson, stopId: string, at: Date) => {
    await sql`insert into play.calls (universe_id, privacy_epoch, asset_id, revision, stop_id, option, correct, command_id, locked_at)
      values (${person.universeId}::uuid, 1, ${scroll.assetId}::uuid, 1, ${stopId}, 1, true, ${randomUUID()}::uuid, ${at.toISOString()}::timestamptz)`.execute(
      database.db,
    );
    await sql`insert into play.scroll_results (universe_id, privacy_epoch, asset_id, revision, calls_locked, sparks, combo)
      values (${person.universeId}::uuid, 1, ${scroll.assetId}::uuid, 1, 1, 1, 1) on conflict do nothing`.execute(
      database.db,
    );
  };
  const earned = (person: FixturePerson) =>
    sql`insert into play.landmarks (universe_id, privacy_epoch, asset_id, revision, landmark_key, landmark_name, tier)
      values (${person.universeId}::uuid, 1, ${scroll.assetId}::uuid, 1, 'leaning-axis', 'The Leaning Axis', 'gold')`.execute(
      database.db,
    );
  const orbitOf = async (person: FixturePerson, timeZone?: string) => {
    const result = await play.readOrbit(person.authority, timeZone === undefined ? {} : { timeZone });
    if (result.kind !== 'orbit') throw new Error('CI expected an Orbit');
    return result.orbit;
  };

  it('lists a person’s own landmarks with the planet of the Scroll they came from, though nobody can open it', async () => {
    const mine = await recordingPerson(database);
    const other = await recordingPerson(database);
    await earned(mine);
    expect(await play.readLandmarks(mine.authority)).toEqual({
      kind: 'landmarks',
      landmarks: [
        {
          assetId: scroll.assetId,
          revision: 1,
          key: 'leaning-axis',
          name: 'The Leaning Axis',
          tier: 'gold',
          earnedAt: expect.any(String) as string,
          topicId: TOPIC,
        },
      ],
    });
    expect(await play.readLandmarks(other.authority)).toEqual({ kind: 'landmarks', landmarks: [] });
  });

  it('answers while recording is paused, and writes nothing', async () => {
    const person = await recordingPerson(database);
    await earned(person);
    await answered(person, 'call-1', new Date());
    await sql`update identity.universes set recording_on = false, recording_generation = 2 where id = ${person.universeId}::uuid`.execute(
      database.db,
    );
    const revision = () =>
      database.db
        .selectFrom('identity.universes')
        .select('revision')
        .where('id', '=', person.universeId)
        .executeTakeFirst();
    const before = await revision();
    expect(await orbitOf(person)).toMatchObject({ days: 1, goal: 3, closed: false });
    expect(await play.readLandmarks(person.authority)).toMatchObject({ landmarks: [{ tier: 'gold' }] });
    expect(await revision()).toEqual(before);
  });

  it("counts the days in the person's own time zone, and reads a zone nobody knows as UTC", async () => {
    const person = await recordingPerson(database);
    const kiritimati = 'Pacific/Kiritimati';
    const localDate = (instant: Date, timeZone: string) =>
      new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
    // The latest midnight of UTC+14 that is at least twenty minutes behind us; one answer twenty minutes before it, one after.
    const { rows } = await sql<{ at: Date }>`
      select (case when now() - m < interval '20 minutes' then m - interval '1 day' else m end) as at
      from (select date_trunc('day', now() at time zone ${kiritimati}) at time zone ${kiritimati} as m) as latest`.execute(
      database.db,
    );
    const [before, after] = [-20, 20].map((minutes) => new Date(rows[0]!.at.getTime() + minutes * 60_000)) as [
      Date,
      Date,
    ];
    await answered(person, 'call-1', before);
    await answered(person, 'call-2', after);
    const playedDays = async (timeZone: string) => {
      const entered = await withPersonalScope()(person.authority, (scope) => playStore.readPlayDays(scope, timeZone));
      if (entered.kind !== 'entered') throw new Error('CI scope refused');
      return [...entered.value.playedDays].sort();
    };
    expect(await playedDays(kiritimati)).toEqual([localDate(before, kiritimati), localDate(after, kiritimati)].sort());
    expect(await playedDays('UTC')).toEqual([localDate(before, 'UTC')]);
    expect(await orbitOf(person, 'Mars/Olympus_Mons')).toEqual(await orbitOf(person, 'UTC'));
  });

  it('is in the person’s export in words, with no identifier', async () => {
    const person = await recordingPerson(database);
    await earned(person);
    await answered(person, 'call-1', new Date());
    const exported = await withPersonalScope()(person.authority, (scope) =>
      exportCurrentPerson(scope, { accountId: person.accountId }, openToEveryone),
    );
    if (exported.kind !== 'entered') throw new Error('export refused');
    const title = 'An old Scroll about the moon Orrin';
    expect(exported.value.sections.play).toMatchObject({
      scrolls: {
        items: [{ title, sparks: 1, combo: 1, calls: [{ question: 'How many bulges?', picked: 'Two', right: true }] }],
      },
      landmarks: { items: [{ name: 'The Leaning Axis', finish: 'gold', scroll: title }] },
    });
    expect(JSON.stringify(exported.value.sections.play)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it('is erased with everything the person has, and nobody else loses theirs', async () => {
    const person = await recordingPerson(database);
    const other = await recordingPerson(database);
    for (const one of [person, other]) {
      await earned(one);
      await answered(one, 'call-1', new Date());
    }
    const store = personalStores.find((declaration) => declaration.module === 'play')!;
    const erased = await withPersonalScope()(person.authority, (scope) => store.erase(scope));
    expect(erased).toMatchObject({ kind: 'entered', value: { status: 'completed', removed: 3 } });
    expect(await play.readLandmarks(person.authority)).toEqual({ kind: 'landmarks', landmarks: [] });
    expect((await orbitOf(person)).days).toBe(0);
    expect((await orbitOf(other)).days).toBe(1);
  });
});
