/**
 * Deleting a private room and purging its rows (#963, Rooms v6 PR 5b) over real PostgreSQL. The maker deletes the room: it is gone for
 * every member at once, and a worker job deletes its rows later. The same job runs when the last person leaves, and a sweep hands it
 * every deleted room that still holds rows (an account deletion deletes a room without a job). Evidence label: CI fixture accounts, the
 * real use cases and the real database, no model.
 *
 * What is proved here: only the maker deletes; the room, its links and its invitations answer as a room that does not exist at once; a
 * second delete changes nothing and queues nothing; the purge removes every row of the room (every table of the `rooms` schema is back
 * to exactly what another, untouched room holds) and nothing of the other room; it leaves a live room alone, never fails on a room
 * that is already gone, and is safe to run again; and the sweep finds a deleted room whose job was never queued.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { reelFeedStore } from '@knowscroll/backend/modules/rooms/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedTwin } from '../support/cutroom-v2-twin.js';
import { seedReel } from '../support/thread-fixtures.js';
import {
  joinRoom,
  makePrivateRoom,
  memberView,
  roomWorld,
  say,
  setPresence,
  startTopic,
  startTopicFrom,
  reactTo,
  replyTo,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { befriend, seedFriend, type Friend } from '../support/talk.js';

const version = 'rooms.v1' as const;

describe('deleting a private room and purging its rows (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_delete');
    world = await roomWorld(database, { now: new Date('2026-12-12T08:00:00Z') });
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const person = () => seedFriend(world.db, world.friends);
  const deleteRoom = (who: Friend, roomId: string, commandId: string = randomUUID()) =>
    world.rooms.deleteRoom(who.authority, { version, commandId, roomId });
  const statusOf = async (roomId: string) =>
    (await world.db.selectFrom('rooms.rooms').select('status').where('room_id', '=', roomId).executeTakeFirst())
      ?.status;
  const listed = async (who: Friend) =>
    unwrap(await world.rooms.list(who.authority, { version, readId: randomUUID() })).items;

  /** The tables of the `rooms` schema and how many rows each holds. */
  const counts = async (): Promise<Record<string, number>> => {
    const tables = await sql<{ table_name: string }>`
      -- The days on which the room scope ran out of budget are the world's: no room owns them, so no room purge removes them.
      select table_name from information_schema.tables where table_schema = 'rooms' and table_name <> 'residents_rest' order by 1`.execute(
      world.db,
    );
    const found: Record<string, number> = {};
    for (const { table_name: table } of tables.rows) {
      const row = await sql<{ n: string }>`select count(*)::text as n from ${sql.table(`rooms.${table}`)}`.execute(
        world.db,
      );
      found[table] = Number(row.rows[0]!.n);
    }
    return found;
  };

  /**
   * A private room with a row in every table of the `rooms` schema that a room can fill: members, an invitation, a link, messages with
   * a reply, a reaction and a mention, a topic made from a message, a read mark, a lease, and (written directly, as no use case of a
   * private room makes them) the sky, a debate, a watch session, a turn and the memory that points at it, a summary, a mark of Useful,
   * a vote on a post and a typing hold.
   */
  async function fullRoom(name: string) {
    const maker = await person();
    const [one, two, invited] = [await person(), await person(), await person()];
    for (const friend of [one, two, invited]) await befriend(world.friends, maker, friend);
    const roomId = await makePrivateRoom(world, maker, { name, friends: [one, two, invited] });
    unwrap(await joinRoom(world, one, roomId));
    unwrap(await joinRoom(world, two, roomId));
    const general = (await memberView(world, maker, roomId)).general.discussionId;
    const hello = unwrap(await say(world, maker, roomId, general, `hello @${one.person.handle}`));
    const reply = unwrap(await replyTo(world, one, roomId, general, hello.messageId, 'hi back'));
    unwrap(await reactTo(world, two, roomId, general, reply.messageId, 'heart'));
    const topicId = unwrap(
      await startTopicFrom(world, maker, roomId, { discussionId: general, messageId: hello.messageId }),
    ).discussionId;
    const other = await startTopic(world, one, roomId, 'Another thing');
    await say(world, two, roomId, other, 'a word in the other topic');
    unwrap(
      await world.rooms.markRead(maker.authority, {
        version,
        roomId,
        discussionId: general,
        throughSequence: reply.messageSequence,
      }),
    );
    unwrap(await setPresence(world, maker, roomId, 'here'));
    // A second beat a few seconds on: the time between them is time the room was open, and the room adds it up.
    world.clock.now = new Date(world.clock.now.getTime() + 10_000);
    unwrap(await setPresence(world, maker, roomId, 'here'));
    unwrap(await world.rooms.createRoomLink(maker.authority, { version, commandId: randomUUID(), roomId }));
    // A second link ended long ago and one revoked: both are rows of the room.
    unwrap(await world.rooms.createRoomLink(one.authority, { version, commandId: randomUUID(), roomId }));

    const now = world.clock.now;
    const later = new Date(now.getTime() + 86_400_000);
    const db = world.db;
    await sql`insert into rooms.constellations (room_id, no, completed_at, candidates, vote_closes_at)
      values (${roomId}::uuid, 1, ${now}, ${['A', 'B', 'C']}::text[], ${later})`.execute(db);
    await sql`insert into rooms.constellation_votes (room_id, no, account_id, candidate, voted_at)
      values (${roomId}::uuid, 1, ${one.accountId}::uuid, 0, ${now})`.execute(db);
    await sql`insert into rooms.stars (star_id, room_id, act, source_key, earned_at, earned_on, constellation_no)
      values (${randomUUID()}::uuid, ${roomId}::uuid, 'answer_useful', ${randomUUID()}::uuid, ${now}, ${now.toISOString().slice(0, 10)}::date, 1)`.execute(
      db,
    );
    await sql`insert into rooms.debates (discussion_id, side_a, side_b, closes_at, state)
      values (${other}::uuid, 'Yes', 'No', ${later}, 'open')`.execute(db);
    await sql`insert into rooms.debate_votes (discussion_id, account_id, side, voted_at)
      values (${other}::uuid, ${one.accountId}::uuid, 'a', ${now})`.execute(db);
    await sql`insert into rooms.post_votes (discussion_id, account_id, voted_at)
      values (${topicId}::uuid, ${two.accountId}::uuid, ${now})`.execute(db);
    await sql`insert into rooms.message_useful (message_id, account_id, marked_at)
      values (${hello.messageId}::uuid, ${two.accountId}::uuid, ${now})`.execute(db);
    await sql`insert into rooms.typing_holds (discussion_id, held_until) values (${general}::uuid, ${later})`.execute(
      db,
    );
    await sql`insert into rooms.room_cast (room_id, resident_id, role, name, voice, interests, colour, written_by, written_at, position)
      values (${roomId}::uuid, 'r1', 'explainer', 'Vega', 'Explains plainly.', array['Stars'], 'sun', 'operator', now(), 1)`.execute(
      db,
    );
    const turnId = randomUUID();
    await sql`insert into rooms.ai_turns (turn_id, room_id, discussion_id, resident_id, requested_by_account_id, command_id, state, created_at, settled_at, cause_message_id, trigger, ask_kind, dispatched)
      values (${turnId}::uuid, ${roomId}::uuid, ${general}::uuid, 'r1', ${one.accountId}::uuid, ${randomUUID()}::uuid, 'failed', ${now}, ${now}, ${hello.messageId}::uuid, 'asked', 'about', true)`.execute(
      db,
    );
    await sql`insert into rooms.message_snippets (message_id, kind, start_ms, end_ms)
      values (${hello.messageId}::uuid, 'reel_range', 0, 1000)`.execute(db);
    await sql`insert into rooms.room_memory (room_id, state, source, turn_id, updated_at)
      values (${roomId}::uuid, 'stale', 'derived', ${turnId}::uuid, ${now})`.execute(db);
    await sql`insert into rooms.summaries (summary_id, room_id, window_no, resident, state, covers_from, covers_through, created_at, settled_at, dispatched)
      values (${randomUUID()}::uuid, ${roomId}::uuid, 1, 'r2', 'stale', ${now}, ${now}, ${now}, ${now}, true)`.execute(
      db,
    );
    const sessionId = randomUUID();
    await sql`insert into rooms.watch_sessions (session_id, room_id, asset_id, asset_revision, title, duration_ms, started_by, starts_at)
      values (${sessionId}::uuid, ${roomId}::uuid, ${randomUUID()}::uuid, 1, 'A reel', 60000, ${one.accountId}::uuid, ${now})`.execute(
      db,
    );
    await sql`insert into rooms.watch_viewers (session_id, account_id) values (${sessionId}::uuid, ${one.accountId}::uuid)`.execute(
      db,
    );
    // A request for a Reel that the queue then made, and the card it posted: a Scroll of the library asked about on `hello`.
    const scrollId = randomUUID();
    await seedTwin(db, { assetId: scrollId, explanationUnitId: `ci-reel-unit-${scrollId.slice(0, 8)}` });
    const reel = await seedReel(db, { title: 'A Reel made for the room' });
    const recipeKey = `ci-recipe-${scrollId.slice(0, 8)}`;
    await sql`insert into rooms.reel_requests (request_id, room_id, discussion_id, message_id, account_id, scroll_asset_id, scroll_revision,
        recipe_key, state, day, created_at, updated_at)
      values (${randomUUID()}::uuid, ${roomId}::uuid, ${general}::uuid, ${hello.messageId}::uuid, ${one.accountId}::uuid, ${scrollId}::uuid, 1,
        ${recipeKey}, 'queued', ${now.toISOString().slice(0, 10)}::date, ${now}, ${now})`.execute(db);
    expect(await reelFeedStore(db).settleReady(recipeKey, { assetId: reel.assetId, assetRevision: 1 }, now)).toEqual({
      requests: 1,
      cards: 1,
    });
    return { roomId, maker, members: [one, two], invited: invited, general, topicId, other };
  }

  describe('deleting the room', () => {
    it('is the maker’s alone, hides the room from everyone at once and queues the purge', async () => {
      const maker = await person();
      const [member, outsider] = [await person(), await person()];
      await befriend(world.friends, maker, member);
      await befriend(world.friends, maker, outsider);
      const roomId = await makePrivateRoom(world, maker, { friends: [member, outsider] });
      unwrap(await joinRoom(world, member, roomId));
      const link = unwrap(
        await world.rooms.createRoomLink(maker.authority, { version, commandId: randomUUID(), roomId }),
      );
      if (link.delivery.status !== 'available') throw new Error('secret');
      // A member who is not the maker, and a person outside the room, cannot.
      expect(await deleteRoom(member, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await deleteRoom(outsider, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await statusOf(roomId)).toBe('open');
      expect(world.purges).not.toContainEqual({ v: 1, roomId });

      const result = unwrap(await deleteRoom(maker, roomId));
      expect(result).toMatchObject({ operation: 'room.delete', roomId, replayed: false });
      expect(await statusOf(roomId)).toBe('deleted');
      expect(world.purges.filter((job) => job.roomId === roomId)).toEqual([{ v: 1, roomId }]);
      // The room is a room that does not exist for every member, at once.
      for (const who of [maker, member, outsider]) {
        expect(await world.rooms.read(who.authority, { version, readId: randomUUID(), roomId })).toMatchObject({
          kind: 'ok',
          value: { status: 'unavailable' },
        });
        expect((await listed(who)).map((item) => item.room.roomId)).not.toContain(roomId);
      }
      // Its link and its invitation answer as nothing.
      expect(
        unwrap(
          await world.rooms.resolveRoomLink(outsider.authority, {
            version,
            readId: randomUUID(),
            token: link.delivery.token,
          }),
        ),
      ).toMatchObject({ status: 'unavailable' });
      expect(
        await world.rooms.joinRoomByLink(outsider.authority, {
          version,
          commandId: randomUUID(),
          token: link.delivery.token,
        }),
      ).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
      expect((await joinRoom(world, outsider, roomId)).kind).toBe('refused');
    });

    it('frees a place for the maker, who may make the sixth room', async () => {
      const maker = await person();
      const made: string[] = [];
      for (let index = 0; index < 5; index++)
        made.push(await makePrivateRoom(world, maker, { name: `Room ${String(index)}` }));
      expect(
        await world.rooms.createPrivateRoom(maker.authority, {
          version,
          commandId: randomUUID(),
          name: 'Sixth',
          look: {
            palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
            emblem: { frame: 'circle', glyph: 'ringed-planet' },
            motif: 'constellation',
            motion: 'twinkle',
            cast: { explainer: 'star', skeptic: 'hourglass' },
          },
          friendPersonIds: [],
        }),
      ).toEqual({ kind: 'refused', code: 'limit_reached' });
      unwrap(await deleteRoom(maker, made[0]!));
      await makePrivateRoom(world, maker, { name: 'Sixth, after a delete' });
    });

    it('does nothing a second time: it is a room that is not there, and no second job is queued', async () => {
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      unwrap(await deleteRoom(maker, roomId));
      const queued = world.purges.filter((job) => job.roomId === roomId).length;
      expect(await deleteRoom(maker, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(world.purges.filter((job) => job.roomId === roomId)).toHaveLength(queued);
      expect(queued).toBe(1);
      // Not a room of another kind either.
      expect(await deleteRoom(maker, randomUUID())).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await world.rooms.deleteRoom(maker.authority, { version, commandId: randomUUID() })).toEqual({
        kind: 'refused',
        code: 'invalid_input',
      });
    });

    it('queues the same purge when the last person leaves a private room', async () => {
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      unwrap(await world.rooms.leave(maker.authority, { version, commandId: randomUUID(), roomId }));
      expect(await statusOf(roomId)).toBe('deleted');
      expect(world.purges.filter((job) => job.roomId === roomId)).toEqual([{ v: 1, roomId }]);
    });
  });

  describe('purging a deleted room', () => {
    it('deletes every row of the room and nothing of any other room', async () => {
      const kept = await fullRoom('The room that stays');
      const baseline = await counts();
      const doomed = await fullRoom('The room that goes');
      const filled = await counts();
      // The builder reached every table of the schema it can reach, so the check below is not about empty tables.
      for (const table of Object.keys(baseline))
        expect(filled[table], `${table} gained rows`).toBeGreaterThan(baseline[table]!);

      unwrap(await deleteRoom(doomed.maker, doomed.roomId));
      expect(world.purges).toContainEqual({ v: 1, roomId: doomed.roomId });
      const purge = world.purge();
      const first = await purge({ v: 1, roomId: doomed.roomId });
      expect(first.removed).toBeGreaterThan(0);
      // Every table of the schema is back to what the other room alone holds.
      expect(await counts()).toEqual(baseline);
      expect(await statusOf(doomed.roomId)).toBeUndefined();
      expect(
        await world.db
          .selectFrom('receipts.shared_commands')
          .select('command_id')
          .where('scope_id', '=', doomed.roomId)
          .execute(),
      ).toEqual([]);
      // The other room is whole and readable.
      expect(await statusOf(kept.roomId)).toBe('open');
      expect((await memberView(world, kept.maker, kept.roomId)).memberTotal).toBe(3);
      // Running it again, or for a room that was never there, changes nothing and does not fail.
      expect(await purge({ v: 1, roomId: doomed.roomId })).toEqual({ removed: 0 });
      expect(await purge({ v: 1, roomId: randomUUID() })).toEqual({ removed: 0 });
      expect(await counts()).toEqual(baseline);
    });

    it('leaves a room that is not deleted alone, whatever the job says', async () => {
      const live = await fullRoom('A live room');
      const baseline = await counts();
      expect(await world.purge()({ v: 1, roomId: live.roomId })).toEqual({ removed: 0 });
      expect(await counts()).toEqual(baseline);
      expect(await statusOf(live.roomId)).toBe('open');
    });

    it('deletes the rows of a room in batches, so a large room is not one long statement', async () => {
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      const general = (await memberView(world, maker, roomId)).general.discussionId;
      // More messages than one batch holds, each replying to the one before it.
      let previous: string | undefined;
      for (let index = 0; index < 12; index++) {
        const sent = unwrap(
          previous === undefined
            ? await say(world, maker, roomId, general, `message ${String(index)}`)
            : await replyTo(world, maker, roomId, general, previous, `message ${String(index)}`),
        );
        previous = sent.messageId;
      }
      unwrap(await deleteRoom(maker, roomId));
      const removed = await world.purge({ batchSize: 5 })({ v: 1, roomId });
      expect(removed.removed).toBeGreaterThanOrEqual(12);
      expect(await statusOf(roomId)).toBeUndefined();
      expect(
        await world.db.selectFrom('rooms.messages').select('message_id').where('discussion_id', '=', general).execute(),
      ).toEqual([]);
    });
  });

  describe('the sweep of deleted rooms', () => {
    it('hands every deleted room that still holds rows to a purge job, and no live room', async () => {
      const maker = await person();
      const lost = await makePrivateRoom(world, maker, { name: 'Deleted with no job' });
      const live = await makePrivateRoom(world, maker, { name: 'Still here' });
      // A room deleted the way account deletion deletes one: the status changes, and no job is sent.
      await world.db.updateTable('rooms.rooms').set({ status: 'deleted' }).where('room_id', '=', lost).execute();
      const jobs = async (roomId: string) =>
        (
          await sql<{
            id: string;
          }>`select id from pgboss.job where name = 'rooms.purge-room' and data ->> 'roomId' = ${roomId}`.execute(
            world.db,
          )
        ).rows;
      expect(await jobs(lost)).toEqual([]);
      const handed = await world.sweepDeleted();
      expect(handed.handedOver).toBeGreaterThanOrEqual(1);
      expect(await jobs(lost)).toHaveLength(1);
      expect(await jobs(live)).toEqual([]);
    });

    it('goes on from where the last run stopped: a room that cannot be purged never keeps the 101st from being reached', async () => {
      const inserted: string[] = [];
      // 101 deleted rooms, older than any other here, deleted one second after another. Nothing purges them in this test, as if the
      // first could not be purged and kept being handed over.
      for (let i = 0; i < 101; i += 1) {
        const roomId = randomUUID();
        inserted.push(roomId);
        await sql`insert into rooms.rooms (room_id, slug, name, description, kind, status, deleted_at, created_at)
          values (${roomId}::uuid, ${`swept-${i}-${roomId}`}, 'Gone', 'A room', 'private', 'deleted',
            ${new Date(Date.UTC(2000, 0, 1, 0, 0, i))}, ${new Date(Date.UTC(1999, 0, 1))})`.execute(world.db);
      }
      const jobCount = async (roomId: string) =>
        (
          await sql<{
            n: string;
          }>`select count(*)::text as n from pgboss.job where name = 'rooms.purge-room' and data ->> 'roomId' = ${roomId}`.execute(
            world.db,
          )
        ).rows[0]?.n;
      const first = await world.sweepDeleted();
      expect(first.handedOver).toBe(100);
      expect(await jobCount(inserted[0]!)).toBe('1');
      expect(await jobCount(inserted[100]!)).toBe('0');
      // The next run goes on from the hundredth, so the 101st is reached, and the walk comes round to the first again.
      const second = await world.sweepDeleted();
      expect(second.handedOver).toBeGreaterThanOrEqual(1);
      expect(await jobCount(inserted[100]!)).toBe('1');
    });
  });
});
