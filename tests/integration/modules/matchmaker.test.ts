/**
 * Matching over real PostgreSQL (Rooms v6 PR 7, task 1): the opt-in, what matching reads of a person and keeps, the nightly grouping
 * over stored inputs, and what a Clear and an account deletion take away. Authored CI geography, no formation, no model, no room
 * written by the matchmaker (that is the next step); engine rooms are written straight to their rows.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { recordingPerson } from '../support/recording-person.js';
import { sql } from 'kysely';
import { giveOnlyTo, giveToEverybody } from '../support/access.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { matchmakerWorld, version } from '../support/matchmaker.js';
import { clearRecordingPerson, setRecording } from '../support/recording-person.js';
import { roomWorld, type RoomWorld } from '../support/rooms.js';
import { befriend, friendCommand, talkCases, type Friend } from '../support/talk.js';

const PLANET = 'earth.seasons';
const clock = { now: new Date('2026-12-12T21:30:00Z') };

describe('opt-in matching (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let matching: ReturnType<typeof matchmakerWorld>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('matchmaker');
    world = await roomWorld(database, clock);
    matching = matchmakerWorld(database, world.friends, clock, world.boss);
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const db = () => database.db;
  /**
   * Readers made one after another. A person's profile handle comes from the start of their account ID, which a burst of IDs made in
   * the same millisecond shares, and reading a map takes a second connection while the scope holds one, so a burst could also fill the pool.
   */
  async function readers(count: number, options: Parameters<typeof matching.reader>[0] = { planets: [PLANET] }) {
    const made: Friend[] = [];
    for (let at = 0; at < count; at++) made.push(await matching.reader(options));
    return made;
  }
  const inputsOf = (person: Friend) =>
    db().selectFrom('matchmaker.inputs').selectAll().where('universe_id', '=', person.universeId).executeTakeFirst();
  const optInOf = (person: Friend) =>
    db().selectFrom('matchmaker.opt_ins').selectAll().where('universe_id', '=', person.universeId).executeTakeFirst();
  const rowsOf = async (
    table: 'matchmaker.opt_ins' | 'matchmaker.inputs' | 'matchmaker.invites' | 'matchmaker.avoided_topics',
    person: Friend,
  ) =>
    (await db().selectFrom(table).select('universe_id').where('universe_id', '=', person.universeId).execute()).length;
  /** The people who got a group, by account, so a test can say who stays out. */
  const grouped = async () => (await matching.match()).groups.flatMap((group) => group.accountIds);

  describe('the opt-in', () => {
    it('is off for a person who said nothing, and needs a claimed profile to turn on', async () => {
      const person = await matching.reader({ optedIn: false });
      expect(await matching.optIn.read(person.authority, { version })).toMatchObject({
        kind: 'ok',
        value: { enabled: false, notifyOnMatch: true, profileClaimed: true },
      });
      const nameless = await recordingPerson(database);
      expect(await matching.optIn.read(nameless.authority, { version })).toMatchObject({
        value: { enabled: false, profileClaimed: false },
      });
      expect(await matching.optIn.set(nameless.authority, { version, enabled: true })).toEqual({
        kind: 'refused',
        code: 'profile_required',
      });
      expect(await rowsOf('matchmaker.opt_ins', nameless as unknown as Friend)).toBe(0);
    });

    it('turns on and off, stores "tell me" with it, and makes a new opt-in due at once', async () => {
      const person = await matching.reader({ optedIn: false });
      expect(
        await matching.optIn.set(person.authority, { version, enabled: true, notifyOnMatch: false }),
      ).toMatchObject({
        kind: 'ok',
        value: { enabled: true, notifyOnMatch: false },
      });
      expect(await optInOf(person)).toMatchObject({ enabled: true, notify_match: false, next_check_at: clock.now });
      expect(await matching.optIn.read(person.authority, { version })).toMatchObject({
        value: { enabled: true, notifyOnMatch: false },
      });
    });

    it('is ended by a person who lost Rooms, and turned on again only once they have Rooms back', async () => {
      const person = await matching.reader({});
      await giveOnlyTo(db(), ['rooms'], []);
      try {
        expect(await matching.optIn.read(person.authority, { version })).toMatchObject({ value: { enabled: true } });
        expect(await matching.optIn.set(person.authority, { version, enabled: false })).toMatchObject({ kind: 'ok' });
        expect(await matching.optIn.set(person.authority, { version, enabled: true })).toEqual({
          kind: 'refused',
          code: 'unavailable',
        });
        expect(await optInOf(person)).toMatchObject({ enabled: false, next_check_at: null });
      } finally {
        await giveToEverybody(db(), ['rooms']);
      }
      expect(await matching.optIn.set(person.authority, { version, enabled: true })).toMatchObject({ kind: 'ok' });
    });

    it('turning matching off leaves the person’s rooms as they are and forgets what matching read of them', async () => {
      const person = await matching.reader({ planets: [PLANET] });
      const roomId = await matching.engineRoom({ kind: 'planet', id: PLANET }, [{ person }]);
      await matching.invite(person, roomId);
      expect(await inputsOf(person)).toMatchObject({ planet_keys: [PLANET] });
      expect(await matching.optIn.set(person.authority, { version, enabled: false })).toMatchObject({
        value: { enabled: false },
      });
      expect(await optInOf(person)).toMatchObject({ enabled: false, next_check_at: null });
      expect(await inputsOf(person)).toBeUndefined();
      expect(await db().selectFrom('rooms.members').select('ended_at').where('room_id', '=', roomId).execute()).toEqual(
        [{ ended_at: null }],
      );
      // A waiting invitation is the room's to settle; turning matching off does not cancel it.
      expect(await rowsOf('matchmaker.invites', person)).toBe(1);
    });

    it('answers a person who never asked only with its two switches and a profile flag', async () => {
      const person = await matching.reader({});
      const answer = await matching.optIn.read(person.authority, { version });
      expect(answer.kind === 'ok' && Object.keys(answer.value).sort()).toEqual([
        'enabled',
        'notifyOnMatch',
        'profileClaimed',
        'scope',
        'version',
      ]);
      expect(JSON.stringify(answer)).not.toContain(PLANET);
    });
  });

  describe('what matching reads', () => {
    it('keeps the library topics of the person’s factual planets and stars, from their own map', async () => {
      const person = await matching.reader({ planets: ['earth.seasons', 'earth.tides', 'space.stars'] });
      expect(await inputsOf(person)).toMatchObject({
        planet_keys: ['earth.seasons', 'earth.tides', 'space.stars'],
        system_keys: ['earth', 'space'],
      });
      // The next look is twenty hours on.
      expect((await optInOf(person))?.next_check_at).toEqual(new Date(clock.now.getTime() + 20 * 3_600_000));
    });

    it('refreshes for an opted-in person only, and never for one who turned matching off', async () => {
      const person = await matching.reader({ optedIn: false });
      expect(await matching.refresh(matching.refreshJob(person))).toBe('not_opted_in');
      expect(await inputsOf(person)).toBeUndefined();
    });

    it('refuses while recording is paused and keeps nothing new: what it held before stays, untouched', async () => {
      const person = await matching.reader({ planets: [PLANET] });
      const before = await inputsOf(person);
      // The person pauses recording, then reads on (their map changes), and a refresh asks for it.
      await setRecording(database, person, 1, false);
      await db()
        .insertInto('geography.objects')
        .values({
          universe_id: person.universeId,
          privacy_epoch: 1,
          id: randomUUID(),
          semantic_key: 'planet:earth.tides:factual',
          payload: {},
          support_refs: JSON.stringify([]),
        })
        .execute();
      clock.now = new Date(clock.now.getTime() + 3_600_000);
      expect(await matching.refresh(matching.refreshJob(person, 2))).toBe('paused');
      expect(await inputsOf(person)).toEqual(before);
      // Only the time of the next look moved: a day on.
      expect((await optInOf(person))?.next_check_at).toEqual(new Date(clock.now.getTime() + 24 * 3_600_000));
      await db()
        .deleteFrom('geography.objects')
        .where('universe_id', '=', person.universeId)
        .where('semantic_key', '=', 'planet:earth.tides:factual')
        .execute();
    });

    it('writes nothing when the recording generation moved on after the sweep saw it', async () => {
      const person = await matching.reader({ planets: [PLANET] });
      const before = await inputsOf(person);
      expect(await matching.refresh(matching.refreshJob(person, 7))).toBe('not_current');
      expect(await inputsOf(person)).toEqual(before);
    });

    it('writes nothing for a universe whose epoch is not the one the sweep saw', async () => {
      const person = await matching.reader({ planets: [PLANET] });
      expect(await matching.refresh({ ...matching.refreshJob(person), privacyEpoch: 9 })).toBe('not_current');
    });
  });

  describe('the sweep of due inputs', () => {
    it('hands each due universe a refresh job naming its epoch and recording generation, and parks the ones that cannot be refreshed', async () => {
      const due = await matching.reader({ planets: [PLANET], refreshed: false });
      const paused = await matching.reader({ planets: [PLANET], refreshed: false });
      await setRecording(database, paused, 1, false);
      const parkedBefore = (await optInOf(paused))?.next_check_at;
      expect(parkedBefore).toEqual(clock.now);
      const result = await matching.sweep();
      expect(result.handedOver).toBeGreaterThanOrEqual(1);
      const jobs = await sql<{ data: { universeId: string; privacyEpoch: number; recordingGeneration: number } }>`
        select data from pgboss.job where name = 'matchmaker.refresh-inputs'`.execute(db());
      const named = jobs.rows.map((row) => row.data);
      expect(named).toContainEqual({ v: 1, universeId: due.universeId, privacyEpoch: 1, recordingGeneration: 1 });
      expect(named.some((job) => job.universeId === paused.universeId)).toBe(false);
      expect((await optInOf(paused))?.next_check_at).toEqual(new Date(clock.now.getTime() + 24 * 3_600_000));
      // The universe that was handed over is leased for half an hour, so a second pass does not hand it over again.
      expect((await optInOf(due))?.next_check_at).toEqual(new Date(clock.now.getTime() + 30 * 60_000));
      const again = await matching.sweep();
      expect(again.handedOver).toBe(0);
    });
  });

  describe('grouping across real stored inputs', () => {
    /** Each test starts from nobody opted in: the earlier tests' people are turned off. */
    async function nobodyElse() {
      await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
      await db().deleteFrom('matchmaker.invites').execute();
      await db()
        .deleteFrom('rooms.members')
        .where('room_id', 'in', db().selectFrom('rooms.rooms').select('room_id').where('kind', '=', 'engine'))
        .execute();
    }

    it('groups four readers of one planet, and a person with no formed planet does not qualify', async () => {
      await nobodyElse();
      const four = await readers(4);
      const noPlanet = await matching.reader({ planets: [], stars: ['earth'] });
      expect(await inputsOf(noPlanet)).toMatchObject({ planet_keys: [], system_keys: ['earth'] });
      const result = await matching.match();
      expect(result.groups).toEqual([
        { topic: { kind: 'planet', id: PLANET }, accountIds: four.map((person) => person.accountId).sort() },
      ]);
      expect(result.groups.flatMap((group) => group.accountIds)).not.toContain(noPlanet.accountId);
      // A person with no planet is not even in the pool.
      expect(result.considered).toBe(4);
    });

    it('leaves out a person without Rooms, and groups them again when they get Rooms', async () => {
      await nobodyElse();
      const four = await readers(4);
      await giveOnlyTo(db(), ['rooms'], four.slice(1));
      expect(await grouped()).toEqual([]);
      await giveToEverybody(db(), ['rooms']);
      expect(await grouped()).toHaveLength(4);
    });

    it('groups nobody who paused recording after their last refresh, and groups them again when they resume', async () => {
      await nobodyElse();
      const four = await readers(4);
      expect(await grouped()).toHaveLength(4);
      await setRecording(database, four[0]!, 1, false);
      // Paused: they are out of the pool, and a refresh keeps nothing new.
      expect(await grouped()).toEqual([]);
      expect(await matching.refresh(matching.refreshJob(four[0]!, 1))).toBe('paused');
      // Resumed: what was kept before the pause held no reading of the paused time, so it counts again.
      await setRecording(database, four[0]!, 2, true);
      expect(await grouped()).toHaveLength(4);
    });

    it('does not group a person who is in as many engine rooms as the limit, or holds the last place with an unanswered invitation', async () => {
      await nobodyElse();
      const [, , , d] = await readers(4);
      const other = (id: string) => ({ kind: 'planet' as const, id });
      for (const topic of ['earth.tides', 'space.stars', 'space.black-holes'])
        await matching.engineRoom(other(topic), [{ person: d! }]);
      expect(await grouped()).toEqual([]);
      // Two rooms and an unanswered invitation also fill the three places; two rooms alone do not.
      await db().deleteFrom('rooms.members').where('account_id', '=', d!.accountId).execute();
      await matching.engineRoom(other('earth.tides'), [{ person: d! }]);
      await matching.engineRoom(other('space.stars'), [{ person: d! }]);
      expect(await grouped()).toHaveLength(4);
      const waiting = await matching.engineRoom(other('earth.seasons'), []);
      await matching.invite(d!, waiting);
      expect(await grouped()).toEqual([]);
      // An answered invitation, or one that lapsed, holds no place.
      await db().deleteFrom('matchmaker.invites').execute();
      await matching.invite(d!, waiting, { answer: 'no' });
      expect(await grouped()).toHaveLength(4);
      await db().deleteFrom('matchmaker.invites').execute();
      await matching.invite(d!, waiting, { lapsed: true });
      expect(await grouped()).toHaveLength(4);
    });

    it('never groups a person with a room they left or were removed from on the same topic, nor one they are in', async () => {
      await nobodyElse();
      const [a, b] = await readers(4);
      // Every one of them formed the star of the `earth` system as well, so a room on the system is the other topic they share.
      const system = { kind: 'system' as const, id: 'earth' };
      const room = await matching.engineRoom({ kind: 'planet', id: PLANET }, [{ person: a!, ended: 'left' }]);
      await matching.engineRoom(system, [{ person: a!, ended: 'left' }]);
      expect(await grouped()).toEqual([]);
      await db()
        .updateTable('rooms.members')
        .set({ ended_by: 'removed' })
        .where('account_id', '=', a!.accountId)
        .execute();
      expect(await grouped()).toEqual([]);
      // Another room on the system: the person who left the planet's room is still free for it, the others are not asked twice.
      await db().deleteFrom('rooms.members').where('room_id', '=', room).execute();
      await matching.engineRoom({ kind: 'planet', id: PLANET }, [{ person: b! }]);
      expect(await grouped()).toEqual([]);
      // A room on another topic is no reason.
      await db().deleteFrom('rooms.members').execute();
      await matching.engineRoom({ kind: 'planet', id: 'earth.tides' }, [{ person: a! }, { person: b! }]);
      expect(await grouped()).toHaveLength(4);
    });

    it('never groups two people where one blocked the other, whichever way round', async () => {
      await nobodyElse();
      const five = await readers(5);
      const [a, b] = five as [Friend, Friend, Friend, Friend, Friend];
      expect(await friendCommand(world.friends, a, b, 'block')).toMatchObject({ kind: 'ok' });
      const first = await matching.match();
      expect(first.groups).toHaveLength(1);
      expect(
        first.groups[0]!.accountIds.includes(a.accountId) && first.groups[0]!.accountIds.includes(b.accountId),
      ).toBe(false);
      // With four, the two cannot both be in: no room.
      await db()
        .updateTable('matchmaker.opt_ins')
        .set({ enabled: false })
        .where('account_id', '=', five[4]!.accountId)
        .execute();
      expect(await grouped()).toEqual([]);
      await friendCommand(world.friends, a, b, 'unblock');
      await friendCommand(world.friends, b, a, 'block');
      expect(await grouped()).toEqual([]);
    });

    it('never makes a room only of friends, and lets friends sit with a stranger', async () => {
      await nobodyElse();
      const four = await readers(4);
      const pairs: [Friend, Friend][] = [];
      for (const [at, a] of four.entries()) for (const b of four.slice(at + 1)) pairs.push([a, b]);
      const talk = talkCases(database.db, clock);
      for (const [a, b] of pairs) await befriend(talk.friends, a, b);
      expect(await grouped()).toEqual([]);
      // One of them stops being a friend of another: a pair of strangers, so a room.
      await friendCommand(talk.friends, four[0]!, four[1]!, 'remove');
      expect(await grouped()).toHaveLength(4);
    });

    it('is the same answer on the same inputs, and writes nothing', async () => {
      await nobodyElse();
      await readers(6);
      const first = await matching.match();
      const second = await matching.match();
      expect(second.groups).toEqual(first.groups);
      const rows = await db().selectFrom('matchmaker.invites').select('invite_id').execute();
      expect(rows).toEqual([]);
    });

    it('widens to a system whose star every member formed when no planet gathers four', async () => {
      await nobodyElse();
      const planets = ['earth.seasons', 'earth.tides', 'space.stars', 'space.black-holes'];
      const gathered: Friend[] = [];
      for (const planet of planets)
        gathered.push(await matching.reader({ planets: [planet], stars: ['machine-learning'] }));
      const result = await matching.match();
      expect(result.groups).toEqual([
        { topic: { kind: 'system', id: 'machine-learning' }, accountIds: gathered.map((r) => r.accountId).sort() },
      ]);
    });
  });

  describe('who is considered, and what is remembered', () => {
    async function nobodyElse() {
      await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
      await db().deleteFrom('matchmaker.invites').execute();
      await db().deleteFrom('matchmaker.avoided_topics').execute();
      await db().updateTable('rooms.rooms').set({ status: 'deleted' }).where('kind', '=', 'engine').execute();
    }

    it('considers everyone over successive nights when the pool is larger than one pass reads', async () => {
      await nobodyElse();
      const eight = await readers(8);
      const mine = new Set(eight.map((person) => person.accountId));
      const first = await matching.match(undefined, 4);
      clock.now = new Date(clock.now.getTime() + 3_600_000);
      const second = await matching.match(undefined, 4);
      clock.now = new Date(clock.now.getTime() + 3_600_000);
      // A pass reads four people and groups them; the next pass reads the other four, not the same first four again.
      expect([first.considered, second.considered]).toEqual([4, 4]);
      const nights = [first, second].map((night) => night.groups.flatMap((group) => group.accountIds));
      expect(nights.map((people) => people.length)).toEqual([4, 4]);
      expect(new Set(nights.flat())).toEqual(mine);
      // The third pass starts over with whoever was considered longest ago.
      const third = await matching.match(undefined, 4);
      expect(third.groups.flatMap((group) => group.accountIds).sort()).toEqual(nights[0]!.sort());
    });

    it('does not move anyone in the rotation when an operator forces a room', async () => {
      await nobodyElse();
      const four = await readers(4);
      await matching.match(undefined, undefined, { only: four.map((person) => person.accountId) });
      expect(
        await db().selectFrom('matchmaker.opt_ins').select('last_considered_at').where('enabled', '=', true).execute(),
      ).toEqual(four.map(() => ({ last_considered_at: null })));
    });

    it('remembers a topic a person left after their room is purged, and never groups them on it again', async () => {
      await nobodyElse();
      const four = await readers(4);
      const [leaver] = four;
      // Every reader also formed the star of the `earth` system, so the system is the other topic they share.
      await matching.engineRoom({ kind: 'planet', id: PLANET }, [{ person: leaver!, ended: 'left' }]);
      await matching.engineRoom({ kind: 'system', id: 'earth' }, [{ person: leaver!, ended: 'left' }]);
      // Matching notes it at the person's next refresh, while the room still says so.
      expect(await matching.refresh(matching.refreshJob(leaver!))).toBe('refreshed');
      expect(await grouped()).toEqual([]);
      // The room is deleted and purged: the standing no longer says anything, the matchmaker still does.
      await db().updateTable('rooms.rooms').set({ status: 'deleted' }).where('kind', '=', 'engine').execute();
      await db().deleteFrom('rooms.members').where('account_id', '=', leaver!.accountId).execute();
      expect(await grouped()).toEqual([]);
      expect(
        await db()
          .selectFrom('matchmaker.avoided_topics')
          .select(['topic_kind', 'topic_id', 'lifts_at'])
          .where('universe_id', '=', leaver!.universeId)
          .orderBy('topic_kind')
          .execute(),
      ).toEqual([
        { topic_kind: 'planet', topic_id: PLANET, lifts_at: null },
        { topic_kind: 'system', topic_id: 'earth', lifts_at: null },
      ]);
      // A person who was removed is remembered the same way, and a topic they are only in now is not written down.
      const other = (await readers(1))[0]!;
      await matching.engineRoom({ kind: 'planet', id: 'earth.tides' }, [{ person: other }]);
      await matching.engineRoom({ kind: 'planet', id: 'space.stars' }, [{ person: other, ended: 'removed' }]);
      expect(await matching.refresh(matching.refreshJob(other))).toBe('refreshed');
      expect(
        await db()
          .selectFrom('matchmaker.avoided_topics')
          .select('topic_id')
          .where('universe_id', '=', other.universeId)
          .execute(),
      ).toEqual([{ topic_id: 'space.stars' }]);
    });
  });

  describe('Clear and account deletion', () => {
    it('Clear deletes the person’s opt-in, inputs and invitations and keeps their membership of an engine room', async () => {
      const person = await matching.reader({ planets: [PLANET] });
      const roomId = await matching.engineRoom({ kind: 'planet', id: 'earth.tides' }, [{ person }]);
      const waiting = await matching.engineRoom({ kind: 'planet', id: 'space.stars' }, []);
      await matching.invite(person, waiting);
      await matching.invite(person, roomId, { answer: 'yes' });
      await db()
        .insertInto('matchmaker.avoided_topics')
        .values({ universe_id: person.universeId, topic_kind: 'planet', topic_id: 'space.stars', noted_at: clock.now })
        .execute();
      const bystander = await matching.reader({ planets: [PLANET] });
      await matching.invite(bystander, waiting);
      expect([await rowsOf('matchmaker.opt_ins', person), await rowsOf('matchmaker.inputs', person)]).toEqual([1, 1]);
      expect(await rowsOf('matchmaker.invites', person)).toBe(2);
      expect(await rowsOf('matchmaker.avoided_topics', person)).toBe(1);
      // A refresh the sweep queued for the universe goes with it.
      await sql`insert into pgboss.job (id, name, data, state)
        values (gen_random_uuid(), 'matchmaker.refresh-inputs', ${JSON.stringify(matching.refreshJob(person))}::jsonb, 'created')`.execute(
        db(),
      );

      await clearRecordingPerson(database, world.boss, person);

      expect([
        await rowsOf('matchmaker.opt_ins', person),
        await rowsOf('matchmaker.inputs', person),
        await rowsOf('matchmaker.invites', person),
        await rowsOf('matchmaker.avoided_topics', person),
      ]).toEqual([0, 0, 0, 0]);
      const queued = await sql<{ n: number }>`select count(*)::int as n from pgboss.job
        where name = 'matchmaker.refresh-inputs' and data ->> 'universeId' = ${person.universeId}`.execute(db());
      expect(queued.rows[0]?.n).toBe(0);
      // The room is not Matchmaker's: the person is still a member of it, and another person's rows are untouched.
      expect(
        await db()
          .selectFrom('rooms.members')
          .select('ended_at')
          .where('room_id', '=', roomId)
          .where('account_id', '=', person.accountId)
          .execute(),
      ).toEqual([{ ended_at: null }]);
      expect([await rowsOf('matchmaker.opt_ins', bystander), await rowsOf('matchmaker.invites', bystander)]).toEqual([
        1, 1,
      ]);
    });

    it('a person who cleared is not matched until they opt in again: Clear forgot that they had', async () => {
      await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
      const four = await readers(4);
      expect(await grouped()).toHaveLength(4);
      await clearRecordingPerson(database, world.boss, four[0]!);
      expect(await grouped()).toEqual([]);
    });
  });
});
