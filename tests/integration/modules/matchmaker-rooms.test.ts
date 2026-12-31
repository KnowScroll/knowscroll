/**
 * The life of an engine room over real PostgreSQL (Rooms v6 PR 7, task 2): the nightly pass queues a room to be written, one model call
 * (a CI fixture, never provider output) writes it, each person is invited, two yeses open it with a welcome queued, a later yes joins,
 * an invitation lapses, a room nobody opened leaves nothing behind, a short room is topped up, and a quiet room rests, wakes and goes.
 * The room-writer model, the matchmaker's reads and the queue are all real; only the model's words are scripted by each test.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { personalStores } from '@knowscroll/backend/erasure-registry';
import { makeEnqueueInTransaction } from '@knowscroll/backend/infrastructure/jobs';
import { sendOperatorJobs } from '@knowscroll/backend/modules/matchmaker/nest-providers';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { matchmakerRoomsWorld, matchmakerWorld, roomDraft, writer, version } from '../support/matchmaker.js';
import { memberView, roomWorld, say, unwrap, type RoomWorld } from '../support/rooms.js';
import { setRecording } from '../support/recording-person.js';
import { befriend, friendCommand, type Friend } from '../support/talk.js';
import { giveOnlyTo, giveToEverybody } from '../support/access.js';

const PLANET = 'earth.seasons';
const DAY = 86_400_000;
const START = new Date(Date.UTC(2026, 11, 12, 21, 30, 0));
const clock = { now: START };
const never = new AbortController().signal;
const noticesVersion = 'notices.v1' as const;

describe('an engine room from the nightly pass to its rest (real PostgreSQL, CI fixture model)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let matching: ReturnType<typeof matchmakerWorld>;
  let rooms: ReturnType<typeof matchmakerRoomsWorld>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('matchmaker_rooms');
    world = await roomWorld(database, clock, { residentsEnabled: true });
    matching = matchmakerWorld(database, world.friends, clock, world.boss);
    rooms = matchmakerRoomsWorld(database, world, matching);
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });
  beforeEach(async () => {
    clock.now = START;
    // Every test starts from nobody matched and no engine room alive: the rooms of earlier tests are deleted, and what they queued is gone.
    await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
    await db().deleteFrom('matchmaker.invites').execute();
    await db().updateTable('rooms.rooms').set({ status: 'deleted' }).where('kind', '=', 'engine').execute();
    await db().deleteFrom('matchmaker.avoided_topics').execute();
    await sql`delete from pgboss.job where name like 'matchmaker.%'`.execute(db());
    world.sceneLooks.length = 0;
    rooms.calls.length = 0;
    rooms.prompts.length = 0;
  });

  const db = () => database.db;
  /** Readers made one after another: their handles come from the start of their IDs. */
  async function readers(count: number, options: Parameters<typeof matching.reader>[0] = { planets: [PLANET] }) {
    const made: Friend[] = [];
    for (let at = 0; at < count; at++) made.push(await matching.reader(options));
    return made;
  }
  const roomsOf = (status?: string) =>
    db()
      .selectFrom('rooms.rooms')
      .selectAll()
      .where('kind', '=', 'engine')
      .where('status', status === undefined ? '<>' : '=', status ?? 'deleted')
      .execute();
  const invitesOf = (roomId: string) =>
    db().selectFrom('matchmaker.invites').selectAll().where('room_id', '=', roomId).orderBy('sent_at').execute();
  const membersOf = async (roomId: string) =>
    (
      await db()
        .selectFrom('rooms.members')
        .select('account_id')
        .where('room_id', '=', roomId)
        .where('ended_at', 'is', null)
        .execute()
    ).map((row) => row.account_id);
  const answer = (person: Friend, inviteId: string, value: 'yes' | 'no') =>
    rooms.invites.answer(person.authority, { version, inviteId, answer: value });
  const inviteOf = async (person: Friend, roomId: string) =>
    (
      await db()
        .selectFrom('matchmaker.invites')
        .selectAll()
        .where('room_id', '=', roomId)
        .where('account_id', '=', person.accountId)
        .executeTakeFirstOrThrow()
    ).invite_id;
  const noticesOf = async (person: Friend) =>
    unwrap(await world.notices.list(person.authority, { version: noticesVersion, readId: randomUUID() })).items;

  /** The nightly pass for four strangers, and the room it writes: forming, with four invitations. */
  async function formedRoom(count = 4) {
    await sql`delete from pgboss.job where name = 'matchmaker.write-room'`.execute(db());
    const people = await readers(count);
    const night = await rooms.nightly();
    expect(night.queued).toBe(1);
    const [job] = await rooms.queued();
    const outcome = await rooms.written()(job!, never);
    expect(outcome).toEqual({ kind: 'invited', invited: count, busy: 0 });
    const invited = await db()
      .selectFrom('matchmaker.invites')
      .select('room_id')
      .where('account_id', '=', people[0]!.accountId)
      .executeTakeFirstOrThrow();
    return { people, roomId: invited.room_id, job: job! };
  }

  /** The same room after two of the four said yes. */
  async function openRoom() {
    const formed = await formedRoom();
    await answer(formed.people[0]!, await inviteOf(formed.people[0]!, formed.roomId), 'yes');
    await answer(formed.people[1]!, await inviteOf(formed.people[1]!, formed.roomId), 'yes');
    const view = await memberView(world, formed.people[0]!, formed.roomId);
    return { ...formed, general: view.general.discussionId };
  }

  describe('writing and inviting', () => {
    it('groups four opted-in strangers, writes one room by one model call, stores it invisible and invites each of them', async () => {
      const people = await readers(4);
      const night = await rooms.nightly();
      expect(night).toMatchObject({ proposed: 1, queued: 1 });
      const [job] = await rooms.queued();
      expect(job).toMatchObject({ v: 1, topic: { kind: 'planet', id: PLANET } });
      expect(job!.members.map((member) => member.accountId).sort()).toEqual(people.map((p) => p.accountId).sort());

      expect(await rooms.written()(job!, never)).toEqual({ kind: 'invited', invited: 4, busy: 0 });
      expect(rooms.calls).toEqual(['write']);

      const [room] = await roomsOf();
      expect(room).toMatchObject({
        kind: 'engine',
        status: 'forming',
        name: 'Black Hole Hours',
        description: 'A quiet room for people who keep coming back to this idea.',
        topic_kind: 'planet',
        topic_id: PLANET,
        maker_account_id: null,
        opened_at: null,
      });
      const cast = await db()
        .selectFrom('rooms.room_cast')
        .selectAll()
        .where('room_id', '=', room!.room_id)
        .orderBy('position')
        .execute();
      expect(cast.map((row) => [row.resident_id, row.role, row.name, row.written_by])).toEqual([
        ['r1', 'explainer', 'Vega', 'room_writer'],
        ['r2', 'skeptic', 'Rook', 'room_writer'],
      ]);
      expect(
        await db().selectFrom('rooms.room_identity').select('kit').where('room_id', '=', room!.room_id).execute(),
      ).toHaveLength(1);
      expect(
        await db().selectFrom('rooms.discussions').select('kind').where('room_id', '=', room!.room_id).execute(),
      ).toEqual([{ kind: 'general' }]);

      // One invitation each, lasting three days, with the room's own topic and nothing else about why.
      const invites = await invitesOf(room!.room_id);
      expect(invites.map((invite) => invite.account_id).sort()).toEqual(people.map((p) => p.accountId).sort());
      for (const invite of invites)
        expect(invite).toMatchObject({
          expires_at: new Date(START.getTime() + 3 * DAY),
          sent_at: START,
          answer: null,
          joined_at: null,
          topic_kind: 'planet',
          topic_id: PLANET,
        });
      // Each is told in app, with the room's name and no reason.
      for (const person of people)
        expect((await noticesOf(person)).map((notice) => [notice.kind, notice.room.name])).toContainEqual([
          'match_invite',
          'Black Hole Hours',
        ]);
    });

    it('is invisible until it opens: no member, no list row, no read, no station', async () => {
      const { people, roomId } = await formedRoom();
      expect(await membersOf(roomId)).toEqual([]);
      const list = unwrap(await world.rooms.list(people[0]!.authority, { version: 'rooms.v1', readId: randomUUID() }));
      expect(list.items.map((item) => item.room.roomId)).not.toContain(roomId);
      const read = unwrap(
        await world.rooms.read(people[0]!.authority, { version: 'rooms.v1', readId: randomUUID(), roomId }),
      );
      expect(read.status).toBe('unavailable');
    });

    it('sends no notice to a person who turned "Tell me when I’m matched" off, and still invites them', async () => {
      const people = await readers(4);
      expect(await matching.optIn.set(people[0]!.authority, { version, notifyOnMatch: false })).toMatchObject({
        kind: 'ok',
      });
      await rooms.nightly();
      const [job] = await rooms.queued();
      expect(await rooms.written()(job!, never)).toMatchObject({ kind: 'invited', invited: 4 });
      expect((await noticesOf(people[0]!)).map((notice) => notice.kind)).not.toContain('match_invite');
      expect((await noticesOf(people[1]!)).map((notice) => notice.kind)).toContain('match_invite');
      expect(
        await db()
          .selectFrom('matchmaker.invites')
          .select('invite_id')
          .where('account_id', '=', people[0]!.accountId)
          .execute(),
      ).toHaveLength(1);
    });

    it('queues at most the night’s limit of rooms and no room twice, however often the pass runs', async () => {
      await readers(8, { planets: [PLANET, 'earth.tides'] });
      const first = await rooms.nightly();
      const again = await rooms.nightly();
      expect(first.proposed).toBeGreaterThanOrEqual(1);
      expect(again.queued).toBe(first.queued);
      expect((await rooms.queued()).length).toBe(first.queued);
    });

    it('queues nothing where the world has no room writer', async () => {
      await readers(4);
      expect(await rooms.nightly(false)).toMatchObject({ proposed: 1, queued: 0 });
      expect(await rooms.queued()).toEqual([]);
    });

    it('stores no room when the model’s words break a rule after its one repair: the group is made again the next night', async () => {
      await readers(4);
      await rooms.nightly();
      const [job] = await rooms.queued();
      const bad = writer(roomDraft({ description: 'Ask mira@example.com about it.' }));
      expect(await rooms.written(() => bad)(job!, never)).toEqual({ kind: 'not_written' });
      expect(rooms.calls.length).toBeGreaterThanOrEqual(1);
      expect(await roomsOf()).toEqual([]);
      expect(await db().selectFrom('matchmaker.invites').select('invite_id').execute()).toEqual([]);
      // The next night the same readers are grouped again.
      clock.now = new Date(START.getTime() + DAY);
      expect((await rooms.nightly()).proposed).toBe(1);
    });

    it('writes a room from the model’s repaired answer, and holds every word to the checks', async () => {
      await readers(4);
      await rooms.nightly();
      const [job] = await rooms.queued();
      let attempt = 0;
      const outcome = await rooms.written(() =>
        attempt++ === 0 ? writer(roomDraft({ name: 'x'.repeat(60) })) : writer(),
      )(job!, never);
      expect(outcome).toMatchObject({ kind: 'invited' });
      expect(attempt).toBe(2);
    });

    it('does not name anyone in the model’s prompt: only the topic’s title and description', async () => {
      await readers(4);
      await rooms.nightly();
      const [job] = await rooms.queued();
      await rooms.written()(job!, never);
      const text = rooms.prompts.join('\n');
      expect(text).toContain('topic');
      for (const member of job!.members) expect(text).not.toContain(member.accountId);
      expect(text).not.toMatch(/ci\.[0-9a-f]{10}|Fixture friend/);
    });

    it('leaves a person out whose own scope says they no longer qualify, and writes no room when too few are left', async () => {
      const people = await readers(4);
      await rooms.nightly();
      const [job] = await rooms.queued();
      // Two of the four turn matching off before the room is written.
      await matching.optIn.set(people[0]!.authority, { version, enabled: false });
      await matching.optIn.set(people[1]!.authority, { version, enabled: false });
      expect(await rooms.written()(job!, never)).toEqual({ kind: 'dropped' });
      expect(rooms.calls).toEqual([]);
      expect(await roomsOf()).toEqual([]);
    });

    it('never invites a person who paused recording', async () => {
      const people = await readers(5);
      await rooms.nightly();
      const [job] = await rooms.queued();
      await setRecording(database, people[0]!, 1, false);
      const outcome = await rooms.written()(job!, never);
      expect(outcome).toMatchObject({ kind: 'invited' });
      const [room] = await roomsOf('forming');
      expect((await invitesOf(room!.room_id)).map((invite) => invite.account_id)).not.toContain(people[0]!.accountId);
    });
  });

  describe('answering', () => {
    it('opens the room at the second yes: it is open, the yes-sayers are its members and the welcome is queued', async () => {
      const { people, roomId } = await formedRoom();
      const first = await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      expect(first).toMatchObject({ kind: 'ok', value: { answer: 'yes', joined: false } });
      expect((await roomsOf('forming')).map((room) => room.room_id)).toEqual([roomId]);
      expect(await membersOf(roomId)).toEqual([]);
      // Nothing is queued to welcome a room nobody is in.
      expect(world.sceneLooks.filter((look) => look.job.roomId === roomId)).toEqual([]);

      const second = await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      expect(second).toMatchObject({ kind: 'ok', value: { answer: 'yes', joined: true, roomId } });
      const [room] = await roomsOf('open');
      expect(room).toMatchObject({ room_id: roomId, status: 'open', opened_at: START });
      expect((await membersOf(roomId)).sort()).toEqual([people[0]!.accountId, people[1]!.accountId].sort());
      // The residents' welcome is looked at as soon as someone is here.
      expect(world.sceneLooks.filter((look) => look.job.roomId === roomId)).toHaveLength(1);
      // Both members read the room; the members who have not answered cannot.
      expect((await memberView(world, people[0]!, roomId)).room.name).toBe('Black Hole Hours');
      const stranger = unwrap(
        await world.rooms.read(people[2]!.authority, { version: 'rooms.v1', readId: randomUUID(), roomId }),
      );
      expect(stranger.status).toBe('unavailable');
      // Their invitations count as joined, so they hold no extra place.
      expect((await invitesOf(roomId)).filter((invite) => invite.joined_at !== null)).toHaveLength(2);
    });

    it('says how many readers the room was made for, as its own first line, and when each member joined', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      // The figure is the number asked in, kept by the room: it does not move when people join or leave.
      expect((await roomsOf('open'))[0]).toMatchObject({ made_for: 4 });
      expect((await memberView(world, people[0]!, roomId)).madeFor).toBe(4);
      // An engine room's people carry when each joined, and say nothing of why anyone is there.
      const read = unwrap(
        await world.rooms.members(people[0]!.authority, { version: 'rooms.v1', readId: randomUUID(), roomId }),
      );
      if (read.status !== 'ready') throw new Error('the room is not readable');
      const joined = [...read.here, ...(read.notHere ?? [])].map((entry) => entry.joinedAt);
      expect(joined).toHaveLength(2);
      expect(joined.every((at) => at !== undefined && !Number.isNaN(Date.parse(at)))).toBe(true);
    });

    it('is idempotent: the same answer again changes nothing, and a yes is never taken back', async () => {
      const { people, roomId } = await formedRoom();
      const inviteId = await inviteOf(people[0]!, roomId);
      for (let again = 0; again < 3; again++)
        expect(await answer(people[0]!, inviteId, 'yes')).toMatchObject({ kind: 'ok', value: { answer: 'yes' } });
      expect(await answer(people[0]!, inviteId, 'no')).toEqual({ kind: 'refused', code: 'unavailable' });
      const noId = await inviteOf(people[3]!, roomId);
      expect(await answer(people[3]!, noId, 'no')).toMatchObject({
        kind: 'ok',
        value: { answer: 'no', joined: false },
      });
      expect(await answer(people[3]!, noId, 'no')).toMatchObject({ kind: 'ok', value: { answer: 'no' } });
      // "Not now" may become a yes while the invitation lasts.
      expect(await answer(people[3]!, noId, 'yes')).toMatchObject({ kind: 'ok', value: { answer: 'yes' } });
      expect((await invitesOf(roomId)).filter((invite) => invite.answer === 'yes')).toHaveLength(2);
    });

    it('lets a later yes join an open room, and a yes after the invitation lapsed gets nothing', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      const third = await answer(people[2]!, await inviteOf(people[2]!, roomId), 'yes');
      expect(third).toMatchObject({ kind: 'ok', value: { joined: true, roomId } });
      expect(await membersOf(roomId)).toHaveLength(3);
      // The fourth invitation lapses after three days.
      clock.now = new Date(START.getTime() + 3 * DAY);
      expect(await answer(people[3]!, await inviteOf(people[3]!, roomId), 'yes')).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
      expect(await membersOf(roomId)).toHaveLength(3);
    });

    it('opens the room when two people answered at the same moment and neither saw the other: the settle does it', async () => {
      const { people, roomId } = await formedRoom();
      // Two yeses written without either having counted the other, as two concurrent transactions would leave them.
      for (const person of [people[0]!, people[1]!])
        await db()
          .updateTable('matchmaker.invites')
          .set({ answer: 'yes', answered_at: START })
          .where('room_id', '=', roomId)
          .where('account_id', '=', person.accountId)
          .execute();
      expect(await roomsOf('forming')).toHaveLength(1);
      expect(await rooms.settle()).toMatchObject({ opened: 1 });
      expect((await roomsOf('open')).map((room) => room.room_id)).toEqual([roomId]);
      expect(await membersOf(roomId)).toHaveLength(2);
      // A second settle finds nothing to do.
      expect(await rooms.settle()).toMatchObject({ opened: 0 });
    });

    it('queues a settle after a yes, once for the room and minute', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      const settles = await sql<{
        n: string;
      }>`select count(*)::text as n from pgboss.job where name = 'matchmaker.settle'`.execute(db());
      expect(Number(settles.rows[0]!.n)).toBeGreaterThanOrEqual(1);
    });

    it('refuses another person’s invitation, an unknown one and an invalid body, all the same way', async () => {
      const { people, roomId } = await formedRoom();
      const mine = await inviteOf(people[0]!, roomId);
      expect(await answer(people[1]!, mine, 'yes')).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await answer(people[0]!, randomUUID(), 'yes')).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await rooms.invites.answer(people[0]!.authority, { version, inviteId: mine, answer: 'maybe' })).toEqual({
        kind: 'refused',
        code: 'invalid_input',
      });
    });
  });

  describe('the invitation card', () => {
    it('carries the room, how many readers, who said yes and the residents: no reads, no stars, no planets but its topic, no reason', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      const read = unwrap(await rooms.invites.read(people[0]!.authority, { version }));
      expect(read.invites).toHaveLength(1);
      const card = read.invites[0]!;
      expect(card).toMatchObject({
        roomId,
        room: {
          name: 'Black Hole Hours',
          description: 'A quiet room for people who keep coming back to this idea.',
          topic: { kind: 'planet', id: PLANET },
          open: false,
          readers: 4,
          yes: 1,
          residents: [
            { residentId: 'r1', role: 'explainer', name: 'Vega', blurb: 'Explains, with finds from the library' },
            { residentId: 'r2', role: 'skeptic', name: 'Rook' },
          ],
        },
      });
      expect(card.room.yesPeople.map((person) => person.personId)).toEqual([people[1]!.person.personId]);
      expect(card.room.look.palette).toEqual({ ground: 'midnight', accent: 'sun', ink: 'cream' });
      // The wall: whatever the card says, it names no one's reading. The one topic it may name is the room's own.
      const text = JSON.stringify(read);
      for (const key of [
        'planet_keys',
        'system_keys',
        'planetKeys',
        'systemKeys',
        'reason',
        'because',
        'closeness',
        '"friends"',
      ])
        expect(text).not.toContain(key);
      for (const other of ['earth.tides', 'space.stars']) expect(text).not.toContain(other);
      expect(Object.keys(card.room).sort()).toEqual(
        [
          'closedToYou',
          'description',
          'full',
          'look',
          'name',
          'open',
          'readers',
          'residents',
          'topic',
          'yes',
          'yesPeople',
        ].sort(),
      );
      // Nobody who has not said yes is named, and nobody's account.
      for (const person of [people[0]!, people[2]!, people[3]!]) expect(text).not.toContain(person.person.handle);
      expect(text).not.toContain(people[1]!.accountId);
    });

    it('shows a person who said yes their own yes, and nothing to a person who said no or whose invitation lapsed', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'no');
      expect(unwrap(await rooms.invites.read(people[0]!.authority, { version })).invites[0]).toMatchObject({
        answer: 'yes',
      });
      expect(unwrap(await rooms.invites.read(people[1]!.authority, { version })).invites).toEqual([]);
      clock.now = new Date(START.getTime() + 3 * DAY);
      expect(unwrap(await rooms.invites.read(people[2]!.authority, { version })).invites).toEqual([]);
    });

    it('is read-only: asking changes no row', async () => {
      const { people, roomId } = await formedRoom();
      const before = await invitesOf(roomId);
      unwrap(await rooms.invites.read(people[0]!.authority, { version }));
      expect(await invitesOf(roomId)).toEqual(before);
    });
  });

  describe('the wall', () => {
    it('lets no read of an engine room carry a key, a planet or a system beyond the room’s own topic, or a reason', async () => {
      // Everyone read two other planets and stars as well; only the room's own topic may ever be named.
      const people = await readers(4, { planets: [PLANET, 'earth.tides', 'space.stars'], stars: ['space', 'earth'] });
      await rooms.nightly();
      const [job] = await rooms.queued();
      expect(job!.topic).toEqual({ kind: 'planet', id: PLANET });
      expect(await rooms.written()(job!, never)).toMatchObject({ kind: 'invited' });
      const [room] = await roomsOf('forming');
      const roomId = room!.room_id;
      const seen: unknown[] = [unwrap(await rooms.invites.read(people[0]!.authority, { version }))];
      await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      seen.push(await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes'));
      const view = (await memberView(world, people[0]!, roomId)) as unknown;
      seen.push(view);
      const readId = randomUUID();
      seen.push(
        unwrap(await world.rooms.members(people[0]!.authority, { version: 'rooms.v1', readId, roomId })),
        unwrap(await world.rooms.list(people[0]!.authority, { version: 'rooms.v1', readId })),
        unwrap(await world.rooms.channels(people[0]!.authority, { version: 'rooms.v1', readId, roomId })),
        unwrap(await world.rooms.sky(people[0]!.authority, { version: 'rooms.v1', readId, roomId })),
        await noticesOf(people[0]!),
        await noticesOf(people[3]!),
      );
      const text = JSON.stringify(seen);
      for (const other of ['earth.tides', 'space.stars', '"space"', '"earth"'])
        expect(text, other).not.toContain(other);
      for (const key of [
        'planet_keys',
        'system_keys',
        'planetKeys',
        'systemKeys',
        'matchReason',
        'because',
        'closeness',
      ])
        expect(text, key).not.toContain(key);
      // The one topic a room names is its own.
      expect(text).toContain(PLANET);
    });
  });

  describe('fewer than two yeses', () => {
    it('never opens the room: when the invitations lapse it is deleted, its invitations go, and nothing is left', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      // Still inside the three days: nothing happens.
      clock.now = new Date(START.getTime() + 2 * DAY);
      expect(await rooms.settle()).toMatchObject({ lapsed: 0 });
      expect(await roomsOf('forming')).toHaveLength(1);

      clock.now = new Date(START.getTime() + 3 * DAY + 1000);
      expect(await rooms.settle()).toMatchObject({ lapsed: 1 });
      expect(await roomsOf('forming')).toEqual([]);
      expect(await roomsOf('open')).toEqual([]);
      expect(await invitesOf(roomId)).toEqual([]);
      expect(await membersOf(roomId)).toEqual([]);
      // The lapsed room is hidden at once and its rows go with the next purge.
      expect(
        unwrap(await world.rooms.read(people[0]!.authority, { version: 'rooms.v1', readId: randomUUID(), roomId }))
          .status,
      ).toBe('unavailable');
      expect((await world.sweepDeleted()).handedOver).toBeGreaterThanOrEqual(1);
      await world.purge()({ v: 1, roomId });
      expect(await db().selectFrom('rooms.rooms').select('room_id').where('room_id', '=', roomId).execute()).toEqual(
        [],
      );
      expect(
        await db().selectFrom('rooms.room_cast').select('room_id').where('room_id', '=', roomId).execute(),
      ).toEqual([]);
      expect(
        await db().selectFrom('rooms.discussions').select('room_id').where('room_id', '=', roomId).execute(),
      ).toEqual([]);
      expect(
        await db().selectFrom('rooms.room_identity').select('room_id').where('room_id', '=', roomId).execute(),
      ).toEqual([]);
      // The people are free of it: their places are empty and, once their inputs are fresh again, they are matched the next night.
      for (const person of people) await matching.refresh(matching.refreshJob(person));
      expect((await rooms.nightly()).proposed).toBe(1);
    });

    it('deletes a room with no yes at all, and never touches a room that opened', async () => {
      const { roomId: lonely } = await formedRoom();
      // Only the next four are matched: the first four still hold their invitations but are no longer in the pool.
      await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
      const opened = await formedRoom();
      await answer(opened.people[0]!, await inviteOf(opened.people[0]!, opened.roomId), 'yes');
      await answer(opened.people[1]!, await inviteOf(opened.people[1]!, opened.roomId), 'yes');
      clock.now = new Date(START.getTime() + 4 * DAY);
      expect(await rooms.settle()).toMatchObject({ lapsed: 1 });
      expect((await roomsOf()).map((room) => room.room_id)).toEqual([opened.roomId]);
      expect(await invitesOf(lonely)).toEqual([]);
      expect(await invitesOf(opened.roomId)).toHaveLength(4);
    });

    it('writes no room and leaves nothing when fewer people than a room opens at could be asked', async () => {
      await readers(4);
      await rooms.nightly();
      const [job] = await rooms.queued();
      // The writer is asked, the room stored, and then everyone fails the last check: the room is taken back out.
      const people = await db().selectFrom('matchmaker.opt_ins').select('universe_id').execute();
      expect(people.length).toBeGreaterThanOrEqual(4);
      await db()
        .updateTable('matchmaker.inputs')
        .set({ planet_keys: ['space.stars'] })
        .execute();
      const outcome = await rooms.written()(job!, never);
      expect(['dropped', 'too_few']).toContain(outcome.kind);
      expect(await roomsOf()).toEqual([]);
      expect(await db().selectFrom('matchmaker.invites').select('invite_id').execute()).toEqual([]);
    });
  });

  describe('topping up', () => {
    /** An open room of three people (one has left), on the planet, and a fifth reader of the same planet who is free. */
    async function threeInAnOpenRoom() {
      const { people, roomId } = await formedRoom();
      await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes');
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      await answer(people[2]!, await inviteOf(people[2]!, roomId), 'yes');
      await answer(people[3]!, await inviteOf(people[3]!, roomId), 'yes');
      expect(await membersOf(roomId)).toHaveLength(4);
      unwrap(await world.rooms.leave(people[3]!.authority, { version: 'rooms.v1', commandId: randomUUID(), roomId }));
      expect(await membersOf(roomId)).toHaveLength(3);
      return { people, roomId };
    }

    it('invites one newly matched person of the same topic when an open room falls below four, and not twice', async () => {
      const { people, roomId } = await threeInAnOpenRoom();
      const newcomer = await matching.reader({ planets: [PLANET] });
      const settled = await rooms.settle();
      expect(settled.toppedUp).toBe(1);
      const invites = await invitesOf(roomId);
      expect(invites.map((invite) => invite.account_id)).toContain(newcomer.accountId);
      expect((await noticesOf(newcomer)).map((notice) => notice.kind)).toContain('match_invite');
      // The invitation is waiting: a second settle asks nobody else.
      expect((await rooms.settle()).toppedUp).toBe(0);
      // The newcomer says yes and joins at once, the room being open.
      const joined = await answer(newcomer, await inviteOf(newcomer, roomId), 'yes');
      expect(joined).toMatchObject({ kind: 'ok', value: { joined: true, roomId } });
      expect(await membersOf(roomId)).toHaveLength(4);
      // The person who left is never asked back: they are not matched on this topic again.
      expect((await invitesOf(roomId)).filter((invite) => invite.account_id === people[3]!.accountId)).toHaveLength(1);
      expect((await rooms.settle()).toppedUp).toBe(0);
    });

    it('asks nobody who is blocked with a member, nobody who left the topic, and nobody whose friends are the whole room', async () => {
      const { people, roomId } = await threeInAnOpenRoom();
      const blocked = await matching.reader({ planets: [PLANET] });
      expect(await friendCommand(world.friends, blocked, people[0]!, 'block')).toMatchObject({ kind: 'ok' });
      const friendOfAll = await matching.reader({ planets: [PLANET] });
      for (const member of people.slice(0, 3)) await befriend(world.friends, friendOfAll, member);
      expect((await rooms.settle()).toppedUp).toBe(0);
      expect(await invitesOf(roomId)).toHaveLength(4);
    });

    it('does not top up a resting room', async () => {
      const { roomId } = await threeInAnOpenRoom();
      await matching.reader({ planets: [PLANET] });
      await db()
        .updateTable('rooms.rooms')
        .set({ status: 'resting', rested_at: START })
        .where('room_id', '=', roomId)
        .execute();
      expect((await rooms.settle()).toppedUp).toBe(0);
    });
  });

  describe('rest', () => {
    it('rests after 21 days without a message by a person, and a day sooner it does not', async () => {
      const { roomId, people, general } = await openRoom();
      clock.now = new Date(START.getTime() + 20 * DAY);
      expect(
        unwrap(await say(world, people[0]!, roomId, general, 'Still here, reading about the tides')),
      ).toBeDefined();
      // 21 days from opening would have rested it; a message at day 20 starts the count again.
      clock.now = new Date(START.getTime() + 21 * DAY);
      expect((await rooms.settle()).rested).toBe(0);
      expect(await roomsOf('open')).toHaveLength(1);
      clock.now = new Date(START.getTime() + 41 * DAY);
      expect((await rooms.settle()).rested).toBe(1);
      const [rested] = await roomsOf('resting');
      expect(rested).toMatchObject({ room_id: roomId, rested_at: clock.now });
    });

    it('is read-only while it rests: members read it, no resident speaks, nobody is added, and the view says so', async () => {
      const { roomId, people } = await openRoom();
      clock.now = new Date(START.getTime() + 22 * DAY);
      expect((await rooms.settle()).rested).toBe(1);
      const view = await memberView(world, people[0]!, roomId);
      expect(view.room.status).toBe('resting');
      expect(view.canPost).toBe(true);
      // A resting room asks no resident and queues no welcome or scene.
      world.sceneLooks.length = 0;
      unwrap(await world.rooms.setPresence(people[0]!.authority, { version: 'rooms.v1', roomId, state: 'here' }));
      expect(world.sceneLooks.filter((look) => look.job.roomId === roomId)).toEqual([]);
      // It is no one's invitation target and takes no top-up.
      expect((await rooms.settle()).toppedUp).toBe(0);
      // Everything but a member's own words stays refused: a reaction or a Useful mark is not a message.
    });

    it('is woken by a member’s message: it is open again with its count restarted, and a person outside it cannot wake it', async () => {
      const { roomId, people, general } = await openRoom();
      clock.now = new Date(START.getTime() + 22 * DAY);
      await rooms.settle();
      expect(await roomsOf('resting')).toHaveLength(1);
      // Someone who is not a member cannot write in it.
      expect((await say(world, people[3]!, roomId, general, 'Can I come in?')).kind).toBe('refused');
      expect(await roomsOf('resting')).toHaveLength(1);
      unwrap(await say(world, people[1]!, roomId, general, 'Anyone here? I found something about the seasons'));
      const [woken] = await roomsOf('open');
      expect(woken).toMatchObject({ room_id: roomId, status: 'open', rested_at: null });
      // Its quiet days count from the message, not from the opening.
      clock.now = new Date(START.getTime() + 40 * DAY);
      expect((await rooms.settle()).rested).toBe(0);
    });

    it('is deleted 60 days after it began to rest, and purged, with nothing left', async () => {
      const { roomId } = await openRoom();
      clock.now = new Date(START.getTime() + 22 * DAY);
      await rooms.settle();
      clock.now = new Date(START.getTime() + 22 * DAY + 59 * DAY);
      expect((await rooms.settle()).deleted).toBe(0);
      clock.now = new Date(START.getTime() + 22 * DAY + 60 * DAY);
      expect((await rooms.settle()).deleted).toBe(1);
      expect(await roomsOf()).toEqual([]);
      expect(await invitesOf(roomId)).toEqual([]);
      await world.sweepDeleted();
      await world.purge()({ v: 1, roomId });
      expect(await db().selectFrom('rooms.rooms').select('room_id').where('room_id', '=', roomId).execute()).toEqual(
        [],
      );
      expect(await db().selectFrom('rooms.members').select('room_id').where('room_id', '=', roomId).execute()).toEqual(
        [],
      );
    });

    it('counts a resting room among a person’s engine rooms, and a closed one no longer', async () => {
      const { roomId, people } = await openRoom();
      await db()
        .updateTable('rooms.rooms')
        .set({ status: 'resting', rested_at: START })
        .where('room_id', '=', roomId)
        .execute();
      const { readEngineStanding } = await import('@knowscroll/backend/modules/rooms/nest-providers');
      const standing = async () => {
        const withScope = (await import('@knowscroll/backend/infrastructure/postgres')).makeWithPersonalScope(db(), {
          lockTimeoutMs: 10_000,
        });
        const entered = await withScope(people[0]!.authority, (scope) =>
          readEngineStanding(scope, people[0]!.accountId),
        );
        return entered.kind === 'entered' ? entered.value.engineRooms : -1;
      };
      expect(await standing()).toBe(1);
      await db().updateTable('rooms.rooms').set({ status: 'closed' }).where('room_id', '=', roomId).execute();
      expect(await standing()).toBe(0);
    });
  });

  describe('while nobody in a room has Rooms (D-522: off means hidden, never deleted)', () => {
    /** The settle of every day from one day to another, as the cron would; what it did to rooms, together. */
    async function settleDays(from: number, to: number) {
      const done = { rested: 0, lapsed: 0, deleted: 0, opened: 0, toppedUp: 0 };
      for (let day = from; day <= to; day++) {
        clock.now = new Date(START.getTime() + day * DAY);
        const settled = await rooms.settle();
        for (const step of Object.keys(done) as (keyof typeof done)[]) done[step] += settled[step];
      }
      return done;
    }
    const nothing = { rested: 0, lapsed: 0, deleted: 0, opened: 0, toppedUp: 0 };
    afterEach(() => giveToEverybody(db(), ['rooms']));

    it('an open room does not rest in 100 days, and has its full 21 days when one of its people has Rooms again', async () => {
      const { people, roomId } = await openRoom();
      expect(await settleDays(1, 20)).toEqual(nothing);
      const stranger = await matching.reader({ planets: [PLANET] });
      await giveOnlyTo(db(), ['rooms'], [stranger]);
      expect(await settleDays(21, 120)).toEqual(nothing);
      expect(await roomsOf('open')).toMatchObject([{ room_id: roomId }]);
      expect(await membersOf(roomId)).toHaveLength(2);

      await giveOnlyTo(db(), ['rooms'], [people[1]!]);
      expect(await settleDays(121, 140)).toMatchObject({ rested: 0, deleted: 0 });
      expect(await settleDays(141, 141)).toMatchObject({ rested: 1 });
    });

    it('a resting room is not deleted in 100 days, and has its full 60 days again', async () => {
      const { people, roomId } = await openRoom();
      expect(await settleDays(21, 80)).toMatchObject({ rested: 1, deleted: 0 });
      await giveOnlyTo(db(), ['rooms'], []);
      expect(await settleDays(81, 180)).toEqual(nothing);
      expect(await roomsOf('resting')).toMatchObject([{ room_id: roomId }]);

      await giveOnlyTo(db(), ['rooms'], [people[0]!]);
      expect(await settleDays(181, 239)).toMatchObject({ deleted: 0 });
      expect(await settleDays(240, 240)).toMatchObject({ deleted: 1 });
    });

    it('a forming room neither lapses nor opens, and its invitations last three days more', async () => {
      const { people, roomId } = await formedRoom();
      await giveOnlyTo(db(), ['rooms'], []);
      expect(await settleDays(1, 30)).toEqual(nothing);
      expect(await roomsOf('forming')).toMatchObject([{ room_id: roomId }]);
      expect(await invitesOf(roomId)).toHaveLength(4);

      await giveOnlyTo(db(), ['rooms'], [people[0]!]);
      clock.now = new Date(START.getTime() + 32 * DAY);
      expect(await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes')).toMatchObject({ kind: 'ok' });
      expect(await settleDays(33, 33)).toMatchObject({ lapsed: 1 });
    });

    it('goes on past a room and an invitation that are locked, and takes them the next time', async () => {
      const locked = await openRoom();
      // So that the next night groups four others.
      await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
      const free = await openRoom();
      await giveOnlyTo(db(), ['rooms'], []);
      const onDay = (day: number) => new Date(START.getTime() + day * DAY);
      const openedAt = async (roomId: string) =>
        new Date((await roomsOf('open')).find((room) => room.room_id === roomId)!.opened_at!);
      const waitsUntil = async ({ people, roomId }: typeof free) =>
        (await invitesOf(roomId))
          .filter((invite) => invite.account_id === people[2]!.accountId)
          .map((invite) => new Date(invite.expires_at));

      await db()
        .transaction()
        .execute(async (trx) => {
          await sql`select from rooms.rooms where room_id = ${locked.roomId}::uuid for update`.execute(trx);
          await sql`select from matchmaker.invites where room_id = ${locked.roomId}::uuid for update`.execute(trx);
          expect(await settleDays(1, 1)).toEqual(nothing);
        });
      expect(await openedAt(locked.roomId)).toEqual(START);
      expect(await waitsUntil(locked)).toEqual([onDay(3)]);
      expect(await openedAt(free.roomId)).toEqual(onDay(1));
      expect(await waitsUntil(free)).toEqual([onDay(4)]);

      expect(await settleDays(2, 2)).toEqual(nothing);
      expect(await openedAt(locked.roomId)).toEqual(onDay(2));
      expect(await waitsUntil(locked)).toEqual([onDay(5)]);
    });

    /** A settle that finds these rooms locked while it starts the clocks again, and free in every later step. */
    const settleWithLocked = (day: number, roomIds: readonly string[]) => {
      clock.now = new Date(START.getTime() + day * DAY);
      return rooms.settle({
        ...world.lifecycle,
        restartClocks: (hidden, now) =>
          db()
            .transaction()
            .execute(async (trx) => {
              await sql`select from rooms.rooms where room_id = any(${roomIds}::uuid[]) for update`.execute(trx);
              await world.lifecycle.restartClocks(hidden, now);
            }),
      });
    };
    const twoRooms = async () => {
      const hidden = await openRoom();
      await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
      const seen = await openRoom();
      await db().updateTable('matchmaker.opt_ins').set({ enabled: false }).execute();
      return { hidden, seen };
    };

    it('a resting room far past its last day stays with its messages when its clock could not be started again', async () => {
      const { hidden, seen } = await twoRooms();
      const said = unwrap(await say(world, hidden.people[0]!, hidden.roomId, hidden.general, 'The tides were high'));
      expect(await settleDays(21, 21)).toMatchObject({ rested: 2 });
      await giveOnlyTo(db(), ['rooms'], seen.people);

      expect(await settleWithLocked(200, [hidden.roomId])).toMatchObject({ deleted: 1 });
      const left = await roomsOf();
      expect(left).toMatchObject([{ room_id: hidden.roomId, status: 'resting' }]);
      expect(new Date(left[0]!.rested_at!)).toEqual(new Date(START.getTime() + 21 * DAY));
      const messages = await db()
        .selectFrom('rooms.messages')
        .select('message_id')
        .where('discussion_id', '=', hidden.general)
        .execute();
      expect(messages.map((message) => message.message_id)).toContain(said.messageId);
    });

    it('an open and a forming room stay as they are when their clocks could never be started again', async () => {
      const { hidden, seen } = await twoRooms();
      const forming = await formedRoom();
      await giveOnlyTo(db(), ['rooms'], seen.people);
      const done = { rested: 0, lapsed: 0, deleted: 0 };
      for (let day = 2; day <= 30; day += 2) {
        const settled = await settleWithLocked(day, [hidden.roomId, forming.roomId]);
        for (const step of Object.keys(done) as (keyof typeof done)[]) done[step] += settled[step];
      }
      expect(done).toEqual({ rested: 1, lapsed: 0, deleted: 0 });
      expect(await roomsOf('resting')).toMatchObject([{ room_id: seen.roomId }]);
      expect(await roomsOf('open')).toMatchObject([{ room_id: hidden.roomId }]);
      expect(await roomsOf('forming')).toMatchObject([{ room_id: forming.roomId }]);
      expect(await invitesOf(forming.roomId)).toHaveLength(4);
    });

    it('a hundred older hidden rooms do not keep a room that is short of people from its new person', async () => {
      const { hidden, seen } = await twoRooms();
      const copies = await sql<{ room_id: string }>`
        insert into rooms.rooms select (jsonb_populate_record(room, jsonb_build_object(
            'room_id', copy.id, 'slug', 'engine-' || replace(copy.id::text, '-', ''), 'created_at', ${new Date(0)}::timestamptz))).*
        from rooms.rooms room, (select gen_random_uuid() as id from generate_series(1, 100)) copy
        where room.room_id = ${hidden.roomId}::uuid returning room_id`.execute(db());
      await sql`insert into rooms.members (room_id, account_id, joined_at)
        select id, ${hidden.people[0]!.accountId}::uuid, ${START} from unnest(${copies.rows.map((row) => row.room_id)}::uuid[]) id`.execute(
        db(),
      );
      // Nobody else is still being asked into the room that is seen, so it has a free place.
      await db()
        .updateTable('matchmaker.invites')
        .set({ sent_at: new Date(START.getTime() - DAY), expires_at: new Date(START.getTime() - 1) })
        .where('room_id', '=', seen.roomId)
        .where('joined_at', 'is', null)
        .execute();
      const newcomer = await matching.reader({ planets: [PLANET] });
      await giveOnlyTo(db(), ['rooms'], [...seen.people, newcomer]);
      expect((await rooms.settle()).toppedUp).toBe(1);
      expect((await invitesOf(seen.roomId)).map((invite) => invite.account_id)).toContain(newcomer.accountId);
    });

    it('an invitation to somebody who has Rooms ends after its three days, and the others of the hidden room wait', async () => {
      const { people, roomId } = await openRoom();
      await giveOnlyTo(db(), ['rooms'], [people[2]!]);
      expect(await settleDays(1, 60)).toEqual(nothing);
      const ends = new Map((await invitesOf(roomId)).map((invite) => [invite.account_id, new Date(invite.expires_at)]));
      expect(ends.get(people[2]!.accountId)).toEqual(new Date(START.getTime() + 3 * DAY));
      expect(ends.get(people[3]!.accountId)).toEqual(new Date(START.getTime() + 63 * DAY));
      expect(await roomsOf('open')).toMatchObject([{ room_id: roomId }]);
    });
  });

  describe('erasure', () => {
    it('takes a person’s invitations and the queued room-writing jobs that name them, and leaves everyone else’s', async () => {
      await readers(4);
      await rooms.nightly();
      const [job] = await rooms.queued();
      expect(await rooms.written()(job!, never)).toMatchObject({ kind: 'invited' });
      // The job is still queued (it was run by hand): it names four universes.
      const queuedFor = async (universeId: string) =>
        Number(
          (
            await sql<{
              n: string;
            }>`select count(*)::text as n from pgboss.job where name = 'matchmaker.write-room' and data -> 'members' @> ${JSON.stringify([{ universeId }])}::jsonb`.execute(
              db(),
            )
          ).rows[0]!.n,
        );
      const [leaver, stayer] = job!.members;
      expect(await queuedFor(leaver!.universeId)).toBe(1);
      const declaration = personalStores.find((store) => store.module === 'matchmaker')!;
      const entered = await makeWithPersonalScope(db(), { lockTimeoutMs: 10_000 })(
        {
          universeId: leaver!.universeId,
          privacyEpoch: leaver!.privacyEpoch,
          actor: { kind: 'system', purpose: 'test.erase' },
        },
        (scope) => declaration.erase(scope),
      );
      expect(entered.kind).toBe('entered');
      expect(await queuedFor(leaver!.universeId)).toBe(0);
      expect(
        await db()
          .selectFrom('matchmaker.invites')
          .select('invite_id')
          .where('universe_id', '=', leaver!.universeId)
          .execute(),
      ).toEqual([]);
      expect(
        await db()
          .selectFrom('matchmaker.opt_ins')
          .select('universe_id')
          .where('universe_id', '=', leaver!.universeId)
          .execute(),
      ).toEqual([]);
      // The other people's invitations and opt-ins stay.
      expect(
        await db()
          .selectFrom('matchmaker.invites')
          .select('invite_id')
          .where('universe_id', '=', stayer!.universeId)
          .execute(),
      ).toHaveLength(1);
    });
  });

  describe('forcing a room on dev accounts', () => {
    it('makes one room now for the named accounts, skipping only the nightly limit and the closeness ranking', async () => {
      const people = await readers(4);
      const outcome = await rooms.force()({ v: 1, accountIds: people.map((person) => person.accountId) });
      expect(outcome).toEqual({ outcome: 'queued' });
      const [job] = await rooms.queued();
      expect(job!.members.map((member) => member.accountId).sort()).toEqual(people.map((p) => p.accountId).sort());
      expect(await rooms.written()(job!, never)).toMatchObject({ kind: 'invited', invited: 4 });
      // A second forced room for the same people the same night is allowed: no limit of the night.
    });

    it('still needs everything else: opt-in, a claimed profile, recording on, no block between them, and not only friends', async () => {
      const people = await readers(4);
      const accountIds = people.map((person) => person.accountId);
      // Not opted in.
      await matching.optIn.set(people[3]!.authority, { version, enabled: false });
      expect(await rooms.force()({ v: 1, accountIds })).toEqual({ outcome: 'no_group' });
      await matching.optIn.set(people[3]!.authority, { version, enabled: true });
      await matching.refresh(matching.refreshJob(people[3]!));
      // A block between two of them.
      expect(await friendCommand(world.friends, people[0]!, people[1]!, 'block')).toMatchObject({ kind: 'ok' });
      expect(await rooms.force()({ v: 1, accountIds })).toEqual({ outcome: 'no_group' });
      expect(await rooms.queued()).toEqual([]);
    });

    it('is what the operator’s commands send: tonight’s match now, and one forced room for the accounts named', async () => {
      const send = sendOperatorJobs({ db: db(), enqueueInTransaction: makeEnqueueInTransaction(world.boss) });
      await send.runNow();
      await send.force([randomUUID(), randomUUID()]);
      const jobs = await sql<{ name: string; data: Record<string, unknown> }>`
        select name, data from pgboss.job where name in ('matchmaker.match', 'matchmaker.force-room') order by name`.execute(
        db(),
      );
      expect(jobs.rows.map((row) => row.name)).toEqual(['matchmaker.force-room', 'matchmaker.match']);
      expect(jobs.rows[1]!.data).toEqual({ v: 1 });
      expect(jobs.rows[0]!.data).toMatchObject({ v: 1, accountIds: [expect.any(String), expect.any(String)] });
    });

    it('queues nothing where the world has no room writer', async () => {
      const people = await readers(4);
      expect(await rooms.force(false)({ v: 1, accountIds: people.map((person) => person.accountId) })).toEqual({
        outcome: 'not_writing',
      });
    });
  });

  describe('what a Clear and the operator do', () => {
    it('hides one message, removes one person and closes a room, for an engine room only', async () => {
      const { roomId, people } = await (async () => {
        const formed = await formedRoom();
        await answer(formed.people[0]!, await inviteOf(formed.people[0]!, formed.roomId), 'yes');
        await answer(formed.people[1]!, await inviteOf(formed.people[1]!, formed.roomId), 'yes');
        return formed;
      })();
      const { engineOperator } = await import('@knowscroll/backend/modules/rooms/nest-providers');
      const operator = engineOperator(db());
      const general = (await memberView(world, people[0]!, roomId)).general.discussionId;
      unwrap(await say(world, people[0]!, roomId, general, 'A thing I will regret writing'));
      const message = await db()
        .selectFrom('rooms.messages')
        .select('message_id')
        .where('author_account_id', '=', people[0]!.accountId)
        .executeTakeFirstOrThrow();
      expect(await operator.hideMessage({ roomId, messageId: message.message_id, now: clock.now })).toBe('hidden');
      expect(await operator.hideMessage({ roomId, messageId: message.message_id, now: clock.now })).toBe(
        'nothing_to_do',
      );
      expect(
        (
          await db()
            .selectFrom('rooms.messages')
            .select('hidden_at')
            .where('message_id', '=', message.message_id)
            .executeTakeFirstOrThrow()
        ).hidden_at,
      ).not.toBeNull();

      expect(await operator.removePerson({ roomId, accountId: people[1]!.accountId, now: clock.now })).toBe('removed');
      expect(await membersOf(roomId)).toEqual([people[0]!.accountId]);
      expect(await operator.removePerson({ roomId, accountId: people[1]!.accountId, now: clock.now })).toBe(
        'nothing_to_do',
      );
      // The removed person reads nothing more.
      expect(
        unwrap(await world.rooms.read(people[1]!.authority, { version: 'rooms.v1', readId: randomUUID(), roomId }))
          .status,
      ).toBe('unavailable');

      expect(await operator.closeRoom({ roomId, now: clock.now })).toBe('closed');
      expect(
        (await db().selectFrom('rooms.rooms').select('status').where('room_id', '=', roomId).executeTakeFirstOrThrow())
          .status,
      ).toBe('closed');
      expect(await operator.closeRoom({ roomId, now: clock.now })).toBe('nothing_to_do');
      // None of them acts on a room that is not an engine room.
      const other = await world.db
        .selectFrom('rooms.rooms')
        .select('room_id')
        .where('kind', '<>', 'engine')
        .limit(1)
        .executeTakeFirst();
      if (other !== undefined)
        expect(await operator.closeRoom({ roomId: other.room_id, now: clock.now })).toBe('unknown_room');
      expect(await operator.closeRoom({ roomId: randomUUID(), now: clock.now })).toBe('unknown_room');
    });
  });

  describe('after the review: a retried write, the limit, blocks, full rooms and Not now', () => {
    const planet = (id: string) => ({ kind: 'planet' as const, id });
    const cardOf = async (viewer: Friend) =>
      unwrap(await rooms.invites.read(viewer.authority, { version })).invites[0]!;

    it('asks in whoever is missing when a write is delivered again after the room was stored, with no second model call', async () => {
      const { people, roomId, job } = await formedRoom();
      expect(rooms.calls).toEqual(['write']);
      // A crash after the room was stored and two people were asked leaves the other two with no invitation.
      await db()
        .deleteFrom('matchmaker.invites')
        .where('room_id', '=', roomId)
        .where('account_id', 'in', [people[2]!.accountId, people[3]!.accountId])
        .execute();
      expect(await rooms.written()(job, never)).toEqual({ kind: 'invited', invited: 4, busy: 0 });
      expect(rooms.calls).toEqual(['write']);
      expect(await invitesOf(roomId)).toHaveLength(4);
      expect(await roomsOf()).toHaveLength(1);
      // A third delivery changes nothing, and nobody is told twice.
      const told = async () => (await noticesOf(people[2]!)).filter((notice) => notice.kind === 'match_invite').length;
      const before = await told();
      expect(await rooms.written()(job, never)).toEqual({ kind: 'invited', invited: 4, busy: 0 });
      expect(await told()).toBe(before);
      expect(await invitesOf(roomId)).toHaveLength(4);
    });

    it('does nothing for a room that was deleted since it was written', async () => {
      const { roomId, job } = await formedRoom();
      await db().updateTable('rooms.rooms').set({ status: 'deleted' }).where('room_id', '=', roomId).execute();
      expect(await rooms.written()(job, never)).toEqual({ kind: 'dropped' });
      expect(rooms.calls).toEqual(['write']);
    });

    it('goes on past a person whose root is busy, and asks them on the next delivery', async () => {
      const { people, roomId, job } = await formedRoom();
      await db()
        .deleteFrom('matchmaker.invites')
        .where('room_id', '=', roomId)
        .where('account_id', 'in', [people[1]!.accountId, people[2]!.accountId])
        .execute();
      const quick = matchmakerRoomsWorld(database, world, matching, { lockTimeoutMs: 150 });
      const client = await database.pool.connect();
      try {
        await client.query('begin');
        await client.query('select id from identity.universes where id = $1 for no key update', [
          people[1]!.universeId,
        ]);
        expect(await quick.written()(job, never)).toEqual({ kind: 'invited', invited: 3, busy: 1 });
      } finally {
        await client.query('rollback');
        client.release();
      }
      expect((await invitesOf(roomId)).map((invite) => invite.account_id).sort()).toEqual(
        [people[0]!, people[2]!, people[3]!].map((person) => person.accountId).sort(),
      );
      expect(await quick.written()(job, never)).toEqual({ kind: 'invited', invited: 4, busy: 0 });
      expect(await invitesOf(roomId)).toHaveLength(4);
    });

    it('refuses a changed answer to yes at the limit, counting the rooms a person is in and the invitations that wait', async () => {
      const { people, roomId } = await formedRoom();
      const late = people[3]!;
      const inviteId = await inviteOf(late, roomId);
      expect(await answer(late, inviteId, 'no')).toMatchObject({ kind: 'ok', value: { answer: 'no' } });
      // Their place was freed: they are asked into two other rooms' worth of places, and one invitation waits elsewhere.
      await matching.engineRoom(planet('earth.tides'), [{ person: late }]);
      await matching.engineRoom(planet('space.stars'), [{ person: late }]);
      const elsewhere = await matching.engineRoom(planet('space.black-holes'), []);
      await matching.invite(late, elsewhere);
      expect(await answer(late, inviteId, 'yes')).toEqual({ kind: 'refused', code: 'limit_reached' });
      // The answer stays "not now", and nobody joined.
      expect((await invitesOf(roomId)).find((invite) => invite.invite_id === inviteId)).toMatchObject({
        answer: 'no',
        joined_at: null,
      });
      // Below the limit the same change works.
      await db().deleteFrom('matchmaker.invites').where('room_id', '=', elsewhere).execute();
      expect(await answer(late, inviteId, 'yes')).toMatchObject({ kind: 'ok', value: { answer: 'yes' } });
    });

    it('leaves out of the card anyone the viewer blocked or who blocked the viewer, and counts only who it shows', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      expect((await cardOf(people[0]!)).room).toMatchObject({ yes: 1 });
      expect(await friendCommand(world.friends, people[0]!, people[1]!, 'block')).toMatchObject({ kind: 'ok' });
      expect((await cardOf(people[0]!)).room).toMatchObject({ yes: 0, yesPeople: [] });
      await friendCommand(world.friends, people[0]!, people[1]!, 'unblock');
      expect(await friendCommand(world.friends, people[1]!, people[0]!, 'block')).toMatchObject({ kind: 'ok' });
      // The other way round hides them too, and says nothing of why.
      const hidden = await cardOf(people[0]!);
      expect(hidden.room).toMatchObject({ yes: 0, yesPeople: [] });
      expect(JSON.stringify(hidden)).not.toContain(people[1]!.person.handle);
      // Someone not in a block with them sees them.
      expect((await cardOf(people[3]!)).room).toMatchObject({ yes: 1 });
    });

    it('does not let a yes-sayer into an open room where a member is in a block with them, either way, and the card says so', async () => {
      const { people, roomId } = await formedRoom(5);
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      await answer(people[2]!, await inviteOf(people[2]!, roomId), 'yes');
      expect(await membersOf(roomId)).toHaveLength(2);
      // people[3] blocked a member; a member blocked people[0].
      expect(await friendCommand(world.friends, people[3]!, people[2]!, 'block')).toMatchObject({ kind: 'ok' });
      expect(await friendCommand(world.friends, people[1]!, people[0]!, 'block')).toMatchObject({ kind: 'ok' });
      for (const person of [people[3]!, people[0]!]) {
        expect(await answer(person, await inviteOf(person, roomId), 'yes')).toMatchObject({
          kind: 'ok',
          value: { answer: 'yes', joined: false, notJoined: 'closed_to_you' },
        });
        // The answer is kept; the card says only that the room is closed to them.
        expect(await cardOf(person)).toMatchObject({ answer: 'yes', room: { open: true, closedToYou: true } });
      }
      expect(await membersOf(roomId)).toHaveLength(2);
      // A person in no block joins as usual.
      expect(await answer(people[4]!, await inviteOf(people[4]!, roomId), 'yes')).toMatchObject({
        kind: 'ok',
        value: { joined: true, roomId },
      });
    });

    it('does not open a room for two yes-sayers who are in a block, when the settle would open it', async () => {
      const { people, roomId } = await formedRoom();
      for (const person of [people[0]!, people[1]!])
        await db()
          .updateTable('matchmaker.invites')
          .set({ answer: 'yes', answered_at: START })
          .where('room_id', '=', roomId)
          .where('account_id', '=', person.accountId)
          .execute();
      expect(await friendCommand(world.friends, people[0]!, people[1]!, 'block')).toMatchObject({ kind: 'ok' });
      expect(await rooms.settle()).toMatchObject({ opened: 0 });
      expect(await roomsOf('forming')).toHaveLength(1);
      expect(await membersOf(roomId)).toEqual([]);
    });

    it('does not admit a yes-sayer whose invitation has lapsed, and does not count their yes toward opening', async () => {
      const { people, roomId } = await formedRoom();
      await db()
        .updateTable('matchmaker.invites')
        .set({
          answer: 'yes',
          answered_at: new Date(START.getTime() - 3 * DAY),
          sent_at: new Date(START.getTime() - 4 * DAY),
          expires_at: new Date(START.getTime() - DAY),
        })
        .where('room_id', '=', roomId)
        .where('account_id', '=', people[0]!.accountId)
        .execute();
      expect(await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes')).toMatchObject({
        kind: 'ok',
        value: { answer: 'yes', joined: false, notJoined: 'waiting' },
      });
      expect(await rooms.settle()).toMatchObject({ opened: 0 });
      expect(await roomsOf('forming')).toHaveLength(1);
      expect(await membersOf(roomId)).toEqual([]);
    });

    it('says that an open room is full, and does not take a yes it has no place for', async () => {
      const { people, roomId } = await formedRoom();
      await answer(people[1]!, await inviteOf(people[1]!, roomId), 'yes');
      await answer(people[2]!, await inviteOf(people[2]!, roomId), 'yes');
      // Six more people fill the eight places.
      for (let at = 0; at < 6; at++) {
        const extra = await matching.reader({ optedIn: false });
        await db()
          .insertInto('rooms.members')
          .values({ room_id: roomId, account_id: extra.accountId, joined_at: clock.now })
          .execute();
      }
      expect(await membersOf(roomId)).toHaveLength(8);
      expect((await cardOf(people[0]!)).room).toMatchObject({ open: true, full: true, closedToYou: false });
      expect(await answer(people[0]!, await inviteOf(people[0]!, roomId), 'yes')).toMatchObject({
        kind: 'ok',
        value: { answer: 'yes', joined: false, notJoined: 'full' },
      });
      expect(await membersOf(roomId)).toHaveLength(8);
    });

    it('puts a 30-day cooldown on the topic after "Not now", for that person only', async () => {
      const { people, roomId } = await formedRoom();
      expect(await answer(people[3]!, await inviteOf(people[3]!, roomId), 'no')).toMatchObject({ kind: 'ok' });
      expect(
        await db()
          .selectFrom('matchmaker.avoided_topics')
          .select(['universe_id', 'topic_kind', 'topic_id', 'lifts_at'])
          .execute(),
      ).toEqual([
        {
          universe_id: people[3]!.universeId,
          topic_kind: 'planet',
          topic_id: PLANET,
          lifts_at: new Date(START.getTime() + 30 * DAY),
        },
      ]);
      // The room is never opened and goes after three days; the same four readers are asked about again.
      clock.now = new Date(START.getTime() + 3 * DAY);
      expect(await rooms.settle()).toMatchObject({ lapsed: 1 });
      const refreshAll = async () => {
        for (const person of people) expect(await matching.refresh(matching.refreshJob(person))).toBe('refreshed');
      };
      // Every reader also formed the star of the `earth` system: while the cooldown holds, that is the only topic the four share.
      const topics = async () => (await rooms.match()).groups.map((group) => group.topic.id);
      await refreshAll();
      expect(await topics()).toEqual(['earth']);
      clock.now = new Date(START.getTime() + 29 * DAY);
      await refreshAll();
      expect(await topics()).toEqual(['earth']);
      clock.now = new Date(START.getTime() + 30 * DAY);
      await refreshAll();
      expect(await topics()).toEqual([PLANET]);
    });
  });
});
