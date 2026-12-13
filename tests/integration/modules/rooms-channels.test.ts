/**
 * The room's channel list, people panel and read marks (Rooms v6, #961) over real PostgreSQL. The list is in the v5 order and each row
 * says whether it holds something new for its reader: a message from someone else that the reader can see, after the mark they moved
 * by looking. The people panel names who is here and, in a room of at most twenty, how long ago the others were, in steps and never as
 * a time. Everything is a member's own and nobody else's: a stranger, a person who left and a person who was removed all get one answer.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROOM_MEMBERS_LISTED_MAX, ROOM_THREADS_LISTED_MAX } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { engineOperator } from '@knowscroll/backend/modules/rooms/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { libraryReel, postFind, sourceLink } from '../support/rooms-feed.js';
import {
  hideMessage,
  joinRoom,
  joined,
  makePrivateRoom,
  memberView,
  roomWorld,
  say,
  seedRoom,
  setPresence,
  setPreferences,
  startTopic,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { befriend, friendCommand, seedFriend, type Friend } from '../support/talk.js';

const version = 'rooms.v1' as const;
const START = new Date(Date.UTC(2026, 11, 11, 10, 0, 0));
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('the channel list, the people panel and the read marks (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_channels');
    world = await roomWorld(database, { now: START });
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const at = (ms: number) => {
    world.clock.now = new Date(START.getTime() + ms);
  };

  /** A room with some members and its General's ID, at the start of the day. */
  async function gathering(count = 3) {
    at(0);
    const { roomId, slug } = await seedRoom(world);
    const people = await joined(world, roomId, count);
    const general = (await memberView(world, people[0]!, roomId)).general.discussionId;
    return { roomId, slug, general, people };
  }

  const channelsOf = async (person: Friend, roomId: string) => {
    const read = unwrap(await world.rooms.channels(person.authority, { version, readId: randomUUID(), roomId }));
    if (read.status !== 'ready') throw new Error('expected a ready list');
    return read;
  };
  const membersOf = async (person: Friend, roomId: string) => {
    const read = unwrap(await world.rooms.members(person.authority, { version, readId: randomUUID(), roomId }));
    if (read.status !== 'ready') throw new Error('expected a ready panel');
    return read;
  };
  const markRead = (person: Friend, roomId: string, discussionId: string, throughSequence: number) =>
    world.rooms.markRead(person.authority, { version, roomId, discussionId, throughSequence });
  const rowOf = async (person: Friend, roomId: string, discussionId: string) => {
    const list = await channelsOf(person, roomId);
    const row = [...list.channels, ...list.threads.rows].find((candidate) => candidate.discussionId === discussionId);
    if (row === undefined) throw new Error('the row is not in the list');
    return row;
  };
  const isNew = async (person: Friend, roomId: string, discussionId: string) =>
    (await rowOf(person, roomId, discussionId)).isNew;
  const markOf = async (person: Friend, discussionId: string) =>
    (
      await world.db
        .selectFrom('rooms.discussion_reads')
        .select('read_through_sequence')
        .where('discussion_id', '=', discussionId)
        .where('account_id', '=', person.accountId)
        .executeTakeFirst()
    )?.read_through_sequence;
  const refusalOf = (result: { kind: string; code?: string }) =>
    result.kind === 'refused' ? result.code : `not refused: ${result.kind}`;
  /** The operator removes a person from an engine room: they read nothing more and are never matched with it again. */
  const removeByOperator = async (roomId: string, person: Friend) =>
    expect(
      await engineOperator(world.db).removePerson({ roomId, accountId: person.accountId, now: world.clock.now }),
    ).toBe('removed');
  const pin = async (person: Friend, roomId: string, discussionId: string) =>
    unwrap(
      await world.rooms.pin(person.authority, { version, commandId: randomUUID(), roomId, discussionId, pinned: true }),
    );

  describe('the list', () => {
    it('is General alone in a room that has nothing else: no Feed, no threads, nothing live', async () => {
      const { roomId, general, people } = await gathering(1);
      const list = await channelsOf(people[0]!, roomId);
      expect(list.channels.map((row) => [row.kind, row.discussionId, row.isNew])).toEqual([
        ['general', general, false],
      ]);
      expect(list.threads).toEqual({ rows: [], total: 0 });
      expect(list).not.toHaveProperty('watch');
    });

    it('lists General, then the Feed, then the threads, in an engine room, where nobody pins', async () => {
      const { roomId, general, people } = await gathering(3);
      const [asha, ravi, kenji] = people as [Friend, Friend, Friend];
      at(MINUTE);
      const quiet = await startTopic(world, ravi, roomId, 'A quiet thread');
      const busy = await startTopic(world, kenji, roomId, 'A busy thread');
      for (let index = 0; index < 5; index++) unwrap(await say(world, ravi, roomId, busy, `reply ${String(index)}`));
      const weighing = unwrap(
        await world.rooms.create(ravi.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          start: { kind: 'topic', title: 'How do they weigh a star?', tag: 'question' },
        }),
      ).discussionId;
      const average = unwrap(
        await world.rooms.create(kenji.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          start: {
            kind: 'topic',
            title: 'Is the Sun an average star?',
            tag: 'debate',
            debate: { sides: ['Yes', 'No'], closesInHours: 48 },
          },
        }),
      ).discussionId;
      unwrap(await postFind(world, ravi, roomId, { link: sourceLink('https://example.org/halo'), title: 'A halo' }));

      const list = await channelsOf(asha, roomId);
      expect(list.channels.map((row) => row.kind)).toEqual(['general', 'feed']);
      expect(list.channels[0]).toMatchObject({ discussionId: general, title: 'General' });
      // The Feed names its newest post and whose it is.
      expect(list.channels[1]).toMatchObject({ title: 'Feed', isNew: true, lastReplyBy: { ai: false } });
      expect(list.channels[1]!.lastReplyBy!.name).toBe(ravi.person.displayName);
      // The busy thread leads the Hot order.
      expect(list.threads.total).toBe(4);
      expect(list.threads.rows.map((row) => row.discussionId)[0]).toBe(busy);
      expect(new Set(list.threads.rows.map((row) => row.discussionId))).toEqual(
        new Set([busy, quiet, weighing, average]),
      );
      const byId = new Map(list.threads.rows.map((row) => [row.discussionId, row]));
      expect(byId.get(weighing)).toMatchObject({ kind: 'question', waiting: true });
      expect(byId.get(average)).toMatchObject({ kind: 'debate' });
      expect(Date.parse(byId.get(average)!.closesAt!)).toBe(START.getTime() + MINUTE + 48 * HOUR);
      expect(byId.get(busy)).toMatchObject({ kind: 'topic', replyCount: 5 });
      expect(byId.get(quiet)).not.toHaveProperty('closesAt');
      expect(JSON.stringify(list)).not.toContain('Today');
    });

    it('lists a topic the maker pinned as a channel of its own, after General and not among the threads, in a private room', async () => {
      at(0);
      const maker = await seedFriend(world.db, world.friends);
      const friend = await seedFriend(world.db, world.friends);
      await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [friend] });
      unwrap(await joinRoom(world, friend, roomId));
      const general = (await memberView(world, maker, roomId)).general.discussionId;
      at(MINUTE);
      const telescopes = await startTopic(world, friend, roomId, 'telescopes');
      const quiet = await startTopic(world, friend, roomId, 'A quiet thread');
      await pin(maker, roomId, telescopes);
      const list = await channelsOf(maker, roomId);
      expect(list.channels.map((row) => [row.kind, row.discussionId])).toEqual([
        ['general', general],
        ['pinned', telescopes],
      ]);
      expect(list.threads.rows.map((row) => row.discussionId)).toEqual([quiet]);
    });

    it('names the first few threads and says how many there are', async () => {
      const { roomId, people } = await gathering(2);
      const [asha] = people as [Friend, Friend];
      const made: string[] = [];
      for (let index = 0; index < ROOM_THREADS_LISTED_MAX + 3; index++)
        made.push(await startTopic(world, asha, roomId, `Thread ${String(index)}`));
      const list = await channelsOf(asha, roomId);
      expect(list.threads.rows).toHaveLength(ROOM_THREADS_LISTED_MAX);
      expect(list.threads.total).toBe(made.length);
    });

    it('opens the Feed row only for a post the reader may see: a reader whose AI is Off is shown none a resident made', async () => {
      const reel = await libraryReel(world.db, 'Light that bends');
      const { roomId, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      expect((await channelsOf(asha, roomId)).channels.map((row) => row.kind)).toEqual(['general']);
      at(MINUTE);
      // A resident's find, written the way the heartbeat writes one (the model run is not what this test is about).
      const discussionId = randomUUID();
      await sql`insert into rooms.discussions (discussion_id, room_id, kind, title, root_asset_id, root_asset_revision, last_sequence, last_change_sequence, last_activity_at, created_at)
        values (${discussionId}::uuid, ${roomId}::uuid, 'find', 'A find', ${reel}::uuid, 1, 1, 1, ${world.clock.now}, ${world.clock.now})`.execute(
        world.db,
      );
      await sql`insert into rooms.messages (discussion_id, sequence, change_sequence, message_id, author_kind, resident_id, ai_kind, body_text, recorded_at, trigger)
        values (${discussionId}::uuid, 1, 1, ${randomUUID()}::uuid, 'ai', 'r1', 'explanation', 'Worth a look.', ${world.clock.now}, 'feed_find')`.execute(
        world.db,
      );
      at(2 * MINUTE);
      const lively = (await channelsOf(asha, roomId)).channels.find((row) => row.kind === 'feed');
      expect(lively).toMatchObject({ discussionId, isNew: true, lastReplyBy: { name: 'Vega', ai: true } });
      unwrap(await setPreferences(world, ravi, roomId, { aiLevel: 'off' }));
      expect((await channelsOf(ravi, roomId)).channels.map((row) => row.kind)).toEqual(['general']);
      // A post by a person does appear for them.
      unwrap(await postFind(world, asha, roomId, { link: sourceLink('https://example.org/a') }));
      expect((await channelsOf(ravi, roomId)).channels.map((row) => row.kind)).toEqual(['general', 'feed']);
    });

    it('puts a live Watch together row at the top while a session is on, and takes it away when it stops', async () => {
      const reel = await libraryReel(world.db, 'A Star in Balance');
      const { roomId, people } = await gathering(2);
      const [asha] = people as [Friend, Friend];
      const sessionId = randomUUID();
      await sql`insert into rooms.watch_sessions (session_id, room_id, asset_id, asset_revision, title, duration_ms, started_by, starts_at)
        values (${sessionId}::uuid, ${roomId}::uuid, ${reel}::uuid, 1, 'A Star in Balance', 600000, ${asha.accountId}::uuid, ${world.clock.now})`.execute(
        world.db,
      );
      at(2 * MINUTE);
      const live = await channelsOf(asha, roomId);
      expect(live.watch).toEqual({ sessionId, title: 'A Star in Balance', live: true });
      expect(JSON.stringify(live.watch)).not.toContain(asha.accountId);
      await sql`update rooms.watch_sessions set stopped_at = ${world.clock.now} where session_id = ${sessionId}::uuid`.execute(
        world.db,
      );
      expect(await channelsOf(asha, roomId)).not.toHaveProperty('watch');
    });
  });

  describe('what is new', () => {
    it('is a message from someone else after the mark: your own words never make a row new, and looking clears it', async () => {
      const { roomId, general, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      expect(await isNew(asha, roomId, general)).toBe(false);
      at(MINUTE);
      const first = unwrap(await say(world, ravi, roomId, general, 'anyone read How Stars Age yet?'));
      expect(await isNew(asha, roomId, general)).toBe(true);
      expect(await isNew(ravi, roomId, general)).toBe(false);
      const marked = unwrap(await markRead(asha, roomId, general, first.messageSequence));
      expect(marked.readThroughSequence).toBe(first.messageSequence);
      expect(await isNew(asha, roomId, general)).toBe(false);
      at(2 * MINUTE);
      const second = unwrap(await say(world, ravi, roomId, general, 'this one. part 2 is the good bit'));
      expect(await isNew(asha, roomId, general)).toBe(true);
      // Asha's own reply leaves the row new: a mark moves only when she looks.
      unwrap(await say(world, asha, roomId, general, 'on it'));
      expect(await isNew(asha, roomId, general)).toBe(true);
      unwrap(await markRead(asha, roomId, general, second.messageSequence + 1));
      expect(await isNew(asha, roomId, general)).toBe(false);
    });

    it('is new in a channel never opened only for a message that came after you joined', async () => {
      at(0);
      const { roomId } = await seedRoom(world);
      const [asha] = await joined(world, roomId, 1);
      const general = (await memberView(world, asha!, roomId)).general.discussionId;
      at(MINUTE);
      unwrap(await say(world, asha!, roomId, general, 'said before ravi came'));
      at(2 * MINUTE);
      const [ravi] = await joined(world, roomId, 1);
      expect(await isNew(ravi!, roomId, general)).toBe(false);
      at(3 * MINUTE);
      unwrap(await say(world, asha!, roomId, general, 'welcome'));
      expect(await isNew(ravi!, roomId, general)).toBe(true);
    });

    it('never counts a message the operator hid', async () => {
      const { roomId, general, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      at(MINUTE);
      const spoken = unwrap(await say(world, ravi, roomId, general, 'something that will be removed'));
      expect(await isNew(asha, roomId, general)).toBe(true);
      expect(await hideMessage(world, roomId, spoken.messageId)).toBe('hidden');
      expect(await isNew(asha, roomId, general)).toBe(false);
      // A mark already past the earlier messages: a removed later one still leaves nothing new.
      unwrap(await markRead(asha, roomId, general, spoken.messageSequence));
      at(2 * MINUTE);
      const next = unwrap(await say(world, ravi, roomId, general, 'and this one too'));
      expect(await isNew(asha, roomId, general)).toBe(true);
      expect(await hideMessage(world, roomId, next.messageId)).toBe('hidden');
      expect(await isNew(asha, roomId, general)).toBe(false);
    });

    it('does not make General new for a card that only points at a topic, and makes the topic new', async () => {
      const { roomId, general, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      at(MINUTE);
      const left = unwrap(
        await world.rooms.leaveQuestion(ravi.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          text: 'Why do heavier stars live shorter lives?',
          askNow: false,
          notify: false,
        }),
      );
      // The card for it sits in General, and is Ravi's; the question is what is new.
      const cards = await world.db
        .selectFrom('rooms.messages')
        .select('message_id')
        .where('discussion_id', '=', general)
        .where('topic_discussion_id', '=', left.discussionId)
        .execute();
      expect(cards).toHaveLength(1);
      expect(await isNew(asha, roomId, general)).toBe(false);
      expect(await isNew(asha, roomId, left.discussionId)).toBe(true);
    });

    it('does not make a row new for a resident’s own speech when the reader’s AI is Off, and does for what they asked', async () => {
      const { roomId, general, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      unwrap(await setPreferences(world, ravi, roomId, { aiLevel: 'off' }));
      at(MINUTE);
      await sql`update rooms.discussions set last_sequence = 1, last_change_sequence = 1 where discussion_id = ${general}::uuid`.execute(
        world.db,
      );
      await sql`insert into rooms.messages (discussion_id, sequence, change_sequence, message_id, author_kind, resident_id, ai_kind, body_text, recorded_at, trigger)
        values (${general}::uuid, 1, 1, ${randomUUID()}::uuid, 'ai', 'r2', 'counterexample', 'Careful with that claim.', ${world.clock.now}, 'overstated_claim')`.execute(
        world.db,
      );
      expect(await isNew(asha, roomId, general)).toBe(true);
      expect(await isNew(ravi, roomId, general)).toBe(false);
    });

    it('is new for the Feed after a post from someone else and clear once the reader has looked, the Feed having no one sequence', async () => {
      const { roomId, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      at(MINUTE);
      const first = unwrap(await postFind(world, ravi, roomId, { link: sourceLink('https://example.org/one') }));
      const feedOf = async (person: Friend) =>
        (await channelsOf(person, roomId)).channels.find((row) => row.kind === 'feed')!;
      expect(await feedOf(asha)).toMatchObject({ discussionId: first.discussionId, isNew: true });
      expect((await feedOf(ravi)).isNew).toBe(false);
      at(2 * MINUTE);
      unwrap(await markRead(asha, roomId, first.discussionId, 1));
      expect((await feedOf(asha)).isNew).toBe(false);
      at(3 * MINUTE);
      const second = unwrap(await postFind(world, ravi, roomId, { link: sourceLink('https://example.org/two') }));
      expect(await feedOf(asha)).toMatchObject({ discussionId: second.discussionId, isNew: true });
      // Looking at the newest post clears the whole Feed.
      at(4 * MINUTE);
      unwrap(await markRead(asha, roomId, second.discussionId, 1));
      expect((await feedOf(asha)).isNew).toBe(false);
    });

    it('does not light the Feed for a post by an author the reader blocked', async () => {
      const { roomId, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      at(MINUTE);
      unwrap(await postFind(world, ravi, roomId, { link: sourceLink('https://example.org/blocked') }));
      const feedOf = async () => (await channelsOf(asha, roomId)).channels.find((row) => row.kind === 'feed')!;
      expect((await feedOf()).isNew).toBe(true);
      unwrap(await friendCommand(world.friends, asha, ravi, 'block'));
      expect((await feedOf()).isNew).toBe(false);
    });
  });

  describe('the read mark', () => {
    it('moves forward only, is the same on a repeat, and never covers a message that does not exist yet', async () => {
      const { roomId, general, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      for (const text of ['one', 'two', 'three']) unwrap(await say(world, ravi, roomId, general, text));
      expect(unwrap(await markRead(asha, roomId, general, 2)).readThroughSequence).toBe(2);
      // Again, and an older one arriving late: no change.
      expect(unwrap(await markRead(asha, roomId, general, 2)).readThroughSequence).toBe(2);
      expect(unwrap(await markRead(asha, roomId, general, 1)).readThroughSequence).toBe(2);
      expect(await markOf(asha, general)).toBe('2');
      // Past the newest message counts as the newest.
      expect(unwrap(await markRead(asha, roomId, general, 500)).readThroughSequence).toBe(3);
      unwrap(await say(world, ravi, roomId, general, 'four'));
      expect(await isNew(asha, roomId, general)).toBe(true);
      // The answer names the room and the caller's scope and nothing else.
      expect(Object.keys(unwrap(await markRead(asha, roomId, general, 1))).sort()).toEqual(
        ['discussionId', 'readThroughSequence', 'roomId', 'scope', 'version'].sort(),
      );
    });

    it('is the member’s own: another member’s mark does not move it, and no one else reads it', async () => {
      const { roomId, general, people } = await gathering(3);
      const [asha, ravi, kenji] = people as [Friend, Friend, Friend];
      at(MINUTE);
      const spoken = unwrap(await say(world, ravi, roomId, general, 'hello'));
      unwrap(await markRead(asha, roomId, general, spoken.messageSequence));
      expect(await isNew(asha, roomId, general)).toBe(false);
      expect(await isNew(kenji, roomId, general)).toBe(true);
      expect(await markOf(kenji, general)).toBeUndefined();
    });

    it('refuses a discussion of another room as the one unavailable, and writes nothing', async () => {
      const { roomId, people } = await gathering(1);
      const other = await seedRoom(world);
      unwrap(await joinRoom(world, people[0]!, other.roomId));
      const otherGeneral = (await memberView(world, people[0]!, other.roomId)).general.discussionId;
      expect(refusalOf(await markRead(people[0]!, roomId, otherGeneral, 1))).toBe('unavailable');
      expect(refusalOf(await markRead(people[0]!, roomId, randomUUID(), 1))).toBe('unavailable');
      expect(await markOf(people[0]!, otherGeneral)).toBeUndefined();
    });

    it('refuses what is not a mark', async () => {
      const { roomId, general, people } = await gathering(1);
      for (const throughSequence of [0, -1, 1.5])
        expect(
          refusalOf(
            await world.rooms.markRead(people[0]!.authority, {
              version,
              roomId,
              discussionId: general,
              throughSequence,
            }),
          ),
        ).toBe('invalid_input');
    });

    it('goes when the member leaves or is removed, so a return starts fresh', async () => {
      const { roomId, general, people } = await gathering(3);
      const [asha, ravi, kenji] = people as [Friend, Friend, Friend];
      const spoken = unwrap(await say(world, asha, roomId, general, 'hello'));
      unwrap(await markRead(ravi, roomId, general, spoken.messageSequence));
      unwrap(await markRead(kenji, roomId, general, spoken.messageSequence));
      unwrap(await markRead(asha, roomId, general, spoken.messageSequence));
      unwrap(await world.rooms.leave(ravi.authority, { version, commandId: randomUUID(), roomId }));
      await removeByOperator(roomId, kenji);
      expect(await markOf(ravi, general)).toBeUndefined();
      expect(await markOf(kenji, general)).toBeUndefined();
      expect(await markOf(asha, general)).toBe(String(spoken.messageSequence));
    });
  });

  describe('who may read', () => {
    it('answers a stranger, a person who left and a person who was removed with the same shape as a room that is not there', async () => {
      const { roomId, general, people } = await gathering(3);
      const [, ravi, kenji] = people as [Friend, Friend, Friend];
      const stranger = await seedFriend(world.db, world.friends);
      unwrap(await world.rooms.leave(ravi.authority, { version, commandId: randomUUID(), roomId }));
      await removeByOperator(roomId, kenji);
      const missing = randomUUID();
      const readsOf = async (person: Friend, id: string) => [
        unwrap(await world.rooms.channels(person.authority, { version, readId: randomUUID(), roomId: id })),
        unwrap(await world.rooms.members(person.authority, { version, readId: randomUUID(), roomId: id })),
      ];
      for (const person of [stranger, ravi, kenji]) {
        const refused = await readsOf(person, roomId);
        const absent = await readsOf(person, missing);
        for (const [index, read] of refused.entries()) {
          expect(read.status).toBe('unavailable');
          expect({ ...read, readId: undefined }).toEqual({ ...absent[index]!, readId: undefined });
        }
        expect(refusalOf(await markRead(person, roomId, general, 1))).toBe('unavailable');
      }
      expect(await markOf(stranger, general)).toBeUndefined();
    });
  });

  describe('the people panel', () => {
    it('lists who is here with the reader first, the others by how long ago they were, and the residents', async () => {
      const { roomId, people } = await gathering(4);
      const [asha, ravi, kenji, sana] = people as [Friend, Friend, Friend, Friend];
      // Ravi was here two days ago; Kenji closed the room an hour ago; Sana never opened it.
      at(-2 * DAY);
      unwrap(await setPresence(world, ravi, roomId));
      at(-HOUR);
      unwrap(await setPresence(world, kenji, roomId));
      at(-HOUR + 30_000);
      unwrap(await setPresence(world, kenji, roomId, 'away'));
      at(0);
      unwrap(await setPresence(world, asha, roomId));
      const panel = await membersOf(asha, roomId);
      expect(panel.here).toEqual([{ person: asha.person, you: true, joinedAt: expect.any(String) as string }]);
      expect(panel.notHere).toEqual([
        { person: kenji.person, lastHere: { kind: 'today_hours', hours: 1 }, joinedAt: expect.any(String) as string },
        { person: ravi.person, lastHere: { kind: 'days', days: 2 }, joinedAt: expect.any(String) as string },
        { person: sana.person, joinedAt: expect.any(String) as string },
      ]);
      expect(panel.memberCount).toBe(4);
      expect(panel.residents.map((resident) => [resident.name, resident.label, resident.blurb])).toEqual([
        ['Vega', 'AI · Explainer', expect.any(String)],
        ['Rook', 'AI · Skeptic', expect.any(String)],
      ]);
      // A time of day appears nowhere in the answer, but when each person joined (an engine room says "joined Tuesday").
      expect(JSON.stringify(panel, (key, value: unknown) => (key === 'joinedAt' ? undefined : value))).not.toMatch(
        /\d{4}-\d{2}-\d{2}T/,
      );
    });

    it('moves a person from "here" to "not here" when they close the room, and keeps when they were last here', async () => {
      const { roomId, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      unwrap(await setPresence(world, ravi, roomId));
      expect((await membersOf(asha, roomId)).here.map((face) => [face.person.handle, face.you])).toEqual([
        [asha.person.handle, true],
        [ravi.person.handle, false],
      ]);
      expect((await membersOf(asha, roomId)).notHere).toEqual([]);
      at(20_000);
      unwrap(await setPresence(world, ravi, roomId, 'away'));
      const panel = await membersOf(asha, roomId);
      expect(panel.here.map((face) => face.person.handle)).toEqual([asha.person.handle]);
      expect(panel.notHere).toEqual([
        { person: ravi.person, lastHere: { kind: 'today_hours', hours: 1 }, joinedAt: expect.any(String) as string },
      ]);
      // The time moves on and the step with it; closing a room that is already closed changes nothing.
      at(3 * HOUR);
      unwrap(await setPresence(world, ravi, roomId, 'away'));
      expect((await membersOf(asha, roomId)).notHere).toEqual([
        { person: ravi.person, lastHere: { kind: 'today_hours', hours: 3 }, joinedAt: expect.any(String) as string },
      ]);
    });

    it('says last night for yesterday evening seen in the morning', async () => {
      at(-HOUR);
      const { roomId, people } = await gathering(2);
      const [asha, ravi] = people as [Friend, Friend];
      // The room's day is 2026-12-11: Ravi was last here at 21:00 on 2026-12-10, and Asha reads at 09:00.
      world.clock.now = new Date(Date.UTC(2026, 11, 10, 21, 0, 0));
      unwrap(await setPresence(world, ravi, roomId));
      unwrap(await setPresence(world, ravi, roomId, 'away'));
      world.clock.now = new Date(Date.UTC(2026, 11, 11, 9, 0, 0));
      expect((await membersOf(asha, roomId)).notHere).toEqual([
        { person: ravi.person, lastHere: { kind: 'last_night' }, joinedAt: expect.any(String) as string },
      ]);
    });

    it('leaves out a person the reader blocked, for the reader only, and a person who left or was removed', async () => {
      const { roomId, people } = await gathering(4);
      const [asha, ravi, kenji, sana] = people as [Friend, Friend, Friend, Friend];
      for (const person of [asha, ravi, kenji, sana]) unwrap(await setPresence(world, person, roomId));
      unwrap(await friendCommand(world.friends, asha, ravi, 'block'));
      const blocker = await membersOf(asha, roomId);
      expect(blocker.here.map((face) => face.person.handle)).not.toContain(ravi.person.handle);
      expect(JSON.stringify(blocker)).not.toContain(ravi.person.handle);
      // Everyone else, and the blocked person themselves, read the room as before.
      expect((await membersOf(kenji, roomId)).here.map((face) => face.person.handle)).toContain(ravi.person.handle);
      expect((await membersOf(ravi, roomId)).here.map((face) => face.person.handle)).toContain(asha.person.handle);
      unwrap(await friendCommand(world.friends, asha, ravi, 'unblock'));
      unwrap(await world.rooms.leave(kenji.authority, { version, commandId: randomUUID(), roomId }));
      await removeByOperator(roomId, sana);
      at(10 * MINUTE);
      const after = await membersOf(asha, roomId);
      expect(JSON.stringify(after)).not.toContain(kenji.person.handle);
      expect(JSON.stringify(after)).not.toContain(sana.person.handle);
      expect(after.memberCount).toBe(2);
    });

    it('lists the others only in a room of at most twenty people', async () => {
      const { roomId, people } = await gathering(ROOM_MEMBERS_LISTED_MAX);
      const [asha] = people as [Friend];
      const small = await membersOf(asha, roomId);
      expect(small.notHere).toHaveLength(ROOM_MEMBERS_LISTED_MAX - 1);
      expect(small.memberCount).toBe(ROOM_MEMBERS_LISTED_MAX);
      await joined(world, roomId, 1);
      const large = await membersOf(asha, roomId);
      expect(large.memberCount).toBe(ROOM_MEMBERS_LISTED_MAX + 1);
      expect(large).not.toHaveProperty('notHere');
      expect(large.here.map((face) => face.you)).toEqual([true]);
    });
  });
});
