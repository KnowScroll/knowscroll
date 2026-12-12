/**
 * In-app notices for room mentions, and a room's notification setting (Rooms v6, #962) over real PostgreSQL. A message that names a
 * member leaves one notice for them in the sender's own transaction and hints only their inbox; the author, a person who left, a
 * person who turned the room Off and a person who blocked the author are told nothing, and no answer shows the author which. A notice
 * holds no text, so a hidden message drops out of the list and the badge. Clear keeps notices; deleting the actor's account deletes them.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eraseCurrentAccount, exportCurrentPerson } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { readBlockersAmong } from '@knowscroll/backend/modules/social/nest-providers';
import { openToEveryone } from '../support/audience.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { clearRecordingPerson, recordingPerson } from '../support/recording-person.js';
import {
  hideMessage,
  joined,
  joinRoom,
  makePrivateRoom,
  memberView,
  roomWorld,
  say,
  seedRoom,
  setPreferences,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { befriend, friendCommand, seedFriend, type Friend } from '../support/talk.js';

const START = new Date(Date.UTC(2026, 11, 12, 10, 0, 0));
const version = 'rooms.v1' as const;
const noticesVersion = 'notices.v1' as const;

describe('in-app notices for room mentions (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let boss: ReturnType<typeof createBoss>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('notices');
    world = await roomWorld(database, { now: START });
    boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
    await boss.start();
  });
  afterAll(async () => {
    await boss.stop({ graceful: false });
    await world.close();
    await database.drop();
  });

  /** A room of three people and General open. */
  async function gathering() {
    world.clock.now = START;
    const { roomId, slug } = await seedRoom(world);
    const [asha, ravi, kenji] = (await joined(world, roomId, 3)) as [Friend, Friend, Friend];
    const general = (await memberView(world, asha, roomId)).general.discussionId;
    // Everyone has joined by now; what is said next comes a moment after, as it does outside a test.
    world.clock.now = new Date(START.getTime() + 1_000);
    return { roomId, slug, general, asha, ravi, kenji };
  }

  const mention = (person: Friend) => `@${person.person.handle}`;
  const noticeRows = async (roomId: string) =>
    (
      await sql<{
        account: string;
        kind: string;
        actor: string | null;
        resident: string | null;
        discussion: string | null;
        sequence: string | null;
        read_at: Date | null;
      }>`select account_id as account, kind, actor_account_id as actor, actor_resident as resident, discussion_id as discussion,
          message_sequence::text as sequence, read_at
        from notices.notices where room_id = ${roomId}::uuid order by created_at, notice_id`.execute(world.db)
    ).rows;
  const revisionOf = async (person: Friend) =>
    Number(
      (
        await world.db
          .selectFrom('social.inbox_heads')
          .select('revision')
          .where('account_id', '=', person.accountId)
          .executeTakeFirst()
      )?.revision ?? 0,
    );
  const listOf = async (person: Friend) => {
    const page = unwrap(await world.notices.list(person.authority, { version: noticesVersion, readId: randomUUID() }));
    return page.items;
  };
  const roomItem = async (person: Friend, roomId: string) => {
    const list = unwrap(await world.rooms.list(person.authority, { version, readId: randomUUID() }));
    const item = list.items.find((entry) => entry.room.roomId === roomId);
    if (item === undefined) throw new Error('the room is not listed');
    return item;
  };

  /** Hints heard on the scope channel while `act` runs. */
  async function hearing(act: () => Promise<void>) {
    const listener = new pg.Client({ connectionString: database.settings.url });
    await listener.connect();
    const heard: { v: number; scope: { kind: string; id: string }; revision: number; eventId: string }[] = [];
    listener.on('notification', (message) => {
      if (message.payload) heard.push(JSON.parse(message.payload) as (typeof heard)[number]);
    });
    await listener.query('listen ks_scope_changed');
    try {
      await act();
      await new Promise((resolve) => setTimeout(resolve, 300));
    } finally {
      await listener.end();
    }
    return heard;
  }

  describe('a mention', () => {
    it('leaves one notice for the person named, hints only their inbox, and names no person or room in the hint', async () => {
      const room = await gathering();
      const before = {
        asha: await revisionOf(room.asha),
        ravi: await revisionOf(room.ravi),
        kenji: await revisionOf(room.kenji),
      };
      const heard = await hearing(async () => {
        unwrap(await say(world, room.asha, room.roomId, room.general, `Did you see this ${mention(room.ravi)}?`));
      });
      expect(await noticeRows(room.roomId)).toEqual([
        {
          account: room.ravi.accountId,
          kind: 'mention',
          actor: room.asha.accountId,
          resident: null,
          discussion: room.general,
          sequence: expect.any(String) as string,
          read_at: null,
        },
      ]);
      // Only the recipient's inbox moved, by one.
      expect(await revisionOf(room.ravi)).toBe(before.ravi + 1);
      expect(await revisionOf(room.asha)).toBe(before.asha);
      expect(await revisionOf(room.kenji)).toBe(before.kenji);
      const inboxHints = heard.filter((hint) => hint.scope.kind === 'inbox');
      expect(inboxHints.map((hint) => hint.scope.id)).toEqual([room.ravi.universeId]);
      expect(Object.keys(inboxHints[0]!).sort()).toEqual(['eventId', 'revision', 'scope', 'v']);
      // The hint never names the room, the author or the words.
      const payload = JSON.stringify(inboxHints);
      for (const secret of [room.roomId, room.asha.accountId, room.asha.person.handle, 'Did you see'])
        expect(payload).not.toContain(secret);
      // Nothing went to the room's own channel because of the notice.
      expect(heard.filter((hint) => hint.scope.kind === 'room').length).toBeGreaterThanOrEqual(1);
    });

    it('is listed for the person with who wrote it and the first words, and for nobody else', async () => {
      const room = await gathering();
      unwrap(await say(world, room.asha, room.roomId, room.general, `Did   you see\nthis ${mention(room.ravi)}?`));
      const [item] = await listOf(room.ravi);
      expect(item).toMatchObject({
        kind: 'mention',
        room: { roomId: room.roomId, name: 'Fixture room' },
        discussionId: room.general,
        actor: room.asha.person,
        preview: `Did you see this ${mention(room.ravi)}?`,
      });
      expect(item?.readAt).toBeUndefined();
      expect(await listOf(room.asha)).toEqual([]);
      expect(await listOf(room.kenji)).toEqual([]);
    });

    it('leaves one notice for a person named twice, and one for each person named', async () => {
      const room = await gathering();
      unwrap(
        await say(
          world,
          room.asha,
          room.roomId,
          room.general,
          `${mention(room.ravi)} and ${mention(room.kenji)} and ${mention(room.ravi)}`,
        ),
      );
      expect((await noticeRows(room.roomId)).map((row) => row.account).sort()).toEqual(
        [room.ravi.accountId, room.kenji.accountId].sort(),
      );
    });

    it('leaves nothing for an author who names themselves', async () => {
      const room = await gathering();
      unwrap(await say(world, room.asha, room.roomId, room.general, `note to self ${mention(room.asha)}`));
      expect(await noticeRows(room.roomId)).toEqual([]);
    });

    it('is still stored on the message when the person turned the room Off, with no notice and no badge', async () => {
      const room = await gathering();
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'off' }));
      const heads = await revisionOf(room.ravi);
      const sent = unwrap(await say(world, room.asha, room.roomId, room.general, `hello ${mention(room.ravi)}`));
      expect(await noticeRows(room.roomId)).toEqual([]);
      expect(await revisionOf(room.ravi)).toBe(heads);
      const stored = await sql<{ account_id: string }>`
        select account_id from rooms.message_mentions
        where discussion_id = ${room.general}::uuid and message_sequence = ${sent.messageSequence}`.execute(world.db);
      expect(stored.rows).toEqual([{ account_id: room.ravi.accountId }]);
      const item = await roomItem(room.ravi, room.roomId);
      expect(item).toMatchObject({ notify: 'off' });
      expect(item.mentions).toBeUndefined();
      expect(item.unread).toBeUndefined();
    });

    it('leaves nothing for a person who left the room, whose name then stays plain text', async () => {
      const room = await gathering();
      unwrap(await world.rooms.leave(room.ravi.authority, { version, commandId: randomUUID(), roomId: room.roomId }));
      unwrap(await say(world, room.asha, room.roomId, room.general, `are you there ${mention(room.ravi)}`));
      expect(await noticeRows(room.roomId)).toEqual([]);
    });

    it('leaves nothing for a person who blocked the author, still stores the mention and says nothing to the author', async () => {
      const room = await gathering();
      unwrap(await friendCommand(world.friends, room.ravi, room.asha, 'block'));
      const heads = await revisionOf(room.ravi);
      const sent = unwrap(await say(world, room.asha, room.roomId, room.general, `hello ${mention(room.ravi)}`));
      expect(await noticeRows(room.roomId)).toEqual([]);
      expect(await revisionOf(room.ravi)).toBe(heads);
      // The mention is stored and the answer is the same as for anyone else: the author learns nothing.
      const stored = await sql<{ n: string }>`
        select count(*)::text as n from rooms.message_mentions
        where discussion_id = ${room.general}::uuid and message_sequence = ${sent.messageSequence}`.execute(world.db);
      expect(stored.rows[0]?.n).toBe('1');
      expect(Object.keys(sent).sort()).toEqual(
        Object.keys(
          unwrap(await say(world, room.asha, room.roomId, room.general, `hello ${mention(room.kenji)}`)),
        ).sort(),
      );
    });

    it('leaves no notice behind when the send is refused', async () => {
      const room = await gathering();
      unwrap(await world.rooms.leave(room.asha.authority, { version, commandId: randomUUID(), roomId: room.roomId }));
      expect(await say(world, room.asha, room.roomId, room.general, `hi ${mention(room.ravi)}`)).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
      expect(await noticeRows(room.roomId)).toEqual([]);
    });

    it('is told once when the same send is retried under the same command', async () => {
      const room = await gathering();
      const command = {
        version,
        commandId: randomUUID(),
        roomId: room.roomId,
        discussionId: room.general,
        body: { kind: 'text' as const, text: `again ${mention(room.ravi)}` },
      };
      unwrap(await world.rooms.send(room.asha.authority, command));
      unwrap(await world.rooms.send(room.asha.authority, command));
      expect(await noticeRows(room.roomId)).toHaveLength(1);
    });
  });

  describe('the port that says who blocked someone', () => {
    it('answers which of the candidates blocked the account, and only those, and never the other way round', async () => {
      const room = await gathering();
      unwrap(await friendCommand(world.friends, room.ravi, room.asha, 'block'));
      const scoped = makeWithPersonalScope(world.db, { lockTimeoutMs: 10_000 });
      const read = async (account: Friend, candidates: string[]) => {
        const outcome = await scoped(account.authority, (scope) =>
          readBlockersAmong(scope, account.accountId, candidates),
        );
        if (outcome.kind !== 'entered') throw new Error('scope refused');
        return [...outcome.value];
      };
      // Asha was blocked by Ravi, not by Kenji.
      expect(await read(room.asha, [room.ravi.accountId, room.kenji.accountId])).toEqual([room.ravi.accountId]);
      // Ravi blocked Asha, but Asha has blocked nobody, so Ravi is blocked by no one.
      expect(await read(room.ravi, [room.asha.accountId, room.kenji.accountId])).toEqual([]);
      expect(await read(room.asha, [])).toEqual([]);
    });
  });

  describe('the badge of a room on Talk’s list', () => {
    it('counts the unread notices of a mention for Only when someone mentions me, and no unread count', async () => {
      const room = await gathering();
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ notify: 'mentions', mentions: 0 });
      expect((await roomItem(room.ravi, room.roomId)).unread).toBeUndefined();
      unwrap(await say(world, room.asha, room.roomId, room.general, `one ${mention(room.ravi)}`));
      unwrap(await say(world, room.kenji, room.roomId, room.general, `two ${mention(room.ravi)}`));
      unwrap(await say(world, room.asha, room.roomId, room.general, 'three, nobody named'));
      const item = await roomItem(room.ravi, room.roomId);
      expect(item.mentions).toBe(2);
      expect(item.unread).toBeUndefined();
      // The author's own row carries no mention of anyone else's.
      expect(await roomItem(room.asha, room.roomId)).toMatchObject({ mentions: 0 });
    });

    it('counts other people’s messages after the read marks for All messages, not one’s own, and stops at 99', async () => {
      const room = await gathering();
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'all' }));
      unwrap(await say(world, room.asha, room.roomId, room.general, 'a'));
      unwrap(await say(world, room.kenji, room.roomId, room.general, 'b'));
      const own = unwrap(await say(world, room.ravi, room.roomId, room.general, 'mine'));
      const third = unwrap(await say(world, room.asha, room.roomId, room.general, 'c'));
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ notify: 'all', unread: 3, mentions: 0 });
      // Reading up to the third message leaves what came after it.
      unwrap(
        await world.rooms.markRead(room.ravi.authority, {
          version,
          roomId: room.roomId,
          discussionId: room.general,
          throughSequence: own.messageSequence,
        }),
      );
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ unread: 1 });
      unwrap(
        await world.rooms.markRead(room.ravi.authority, {
          version,
          roomId: room.roomId,
          discussionId: room.general,
          throughSequence: third.messageSequence,
        }),
      );
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ unread: 0 });
      for (let n = 0; n < 101; n++) unwrap(await say(world, room.asha, room.roomId, room.general, `bulk ${String(n)}`));
      expect((await roomItem(room.ravi, room.roomId)).unread).toBe(99);
    }, 120_000);

    it('counts each room on its own, so an older room’s badge does not vanish behind a busy one', async () => {
      const older = await gathering();
      unwrap(await say(world, older.asha, older.roomId, older.general, `first ${mention(older.ravi)}`));
      // A busier room, newer by far: more unread mentions than any one list of the newest could hold.
      world.clock.now = new Date(START.getTime() + 60_000);
      const busy = await seedRoom(world);
      unwrap(await joinRoom(world, older.ravi, busy.roomId));
      unwrap(await joinRoom(world, older.asha, busy.roomId));
      const busyGeneral = (await memberView(world, older.asha, busy.roomId)).general.discussionId;
      world.clock.now = new Date(START.getTime() + 61_000);
      unwrap(await say(world, older.asha, busy.roomId, busyGeneral, `one ${mention(older.ravi)}`));
      await sql`insert into notices.notices (notice_id, account_id, kind, room_id, discussion_id, message_sequence, actor_account_id, created_at)
        select gen_random_uuid(), ${older.ravi.accountId}::uuid, 'mention', ${busy.roomId}::uuid, ${busyGeneral}::uuid, 1,
          ${older.asha.accountId}::uuid, ${new Date(START.getTime() + 62_000)}::timestamptz + make_interval(secs => n)
        from generate_series(1, 600) as n`.execute(world.db);
      expect((await roomItem(older.ravi, older.roomId)).mentions).toBe(1);
      expect((await roomItem(older.ravi, busy.roomId)).mentions).toBe(99);
    }, 120_000);

    it('counts nothing and lights no dot for a message by an author the reader blocked, and counts the rest', async () => {
      const room = await gathering();
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'all' }));
      const dotOf = async (person: Friend) => {
        const read = unwrap(
          await world.rooms.channels(person.authority, { version, readId: randomUUID(), roomId: room.roomId }),
        );
        if (read.status !== 'ready') throw new Error('expected a ready list');
        return read.channels.find((row) => row.discussionId === room.general)?.isNew;
      };
      unwrap(await say(world, room.asha, room.roomId, room.general, 'from the one who will be blocked'));
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ unread: 1 });
      expect(await dotOf(room.ravi)).toBe(true);
      unwrap(await friendCommand(world.friends, room.ravi, room.asha, 'block'));
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ unread: 0 });
      expect(await dotOf(room.ravi)).toBe(false);
      // Someone else's message still counts, and the block is the reader's own: kenji still sees asha's.
      unwrap(await say(world, room.kenji, room.roomId, room.general, 'from someone else'));
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ unread: 1 });
      expect(await dotOf(room.ravi)).toBe(true);
      expect(await roomItem(room.kenji, room.roomId)).toMatchObject({ mentions: 0 });
      expect(await dotOf(room.kenji)).toBe(true);
    });

    it('counts nothing and lights no dot for a resident’s own-voice message when the reader’s AI is Off', async () => {
      const room = await gathering();
      for (const person of [room.ravi, room.asha])
        unwrap(await setPreferences(world, person, room.roomId, { notify: 'all' }));
      unwrap(await setPreferences(world, room.ravi, room.roomId, { aiLevel: 'off' }));
      await sql`update rooms.discussions set last_sequence = 1, last_change_sequence = 1 where discussion_id = ${room.general}::uuid`.execute(
        world.db,
      );
      await sql`insert into rooms.messages (discussion_id, sequence, change_sequence, message_id, author_kind, resident_id, ai_kind, body_text, recorded_at, trigger)
        values (${room.general}::uuid, 1, 1, ${randomUUID()}::uuid, 'ai', 'r2', 'counterexample', 'Careful with that claim.', ${world.clock.now}, 'overstated_claim')`.execute(
        world.db,
      );
      const dotOf = async (person: Friend) => {
        const read = unwrap(
          await world.rooms.channels(person.authority, { version, readId: randomUUID(), roomId: room.roomId }),
        );
        if (read.status !== 'ready') throw new Error('expected a ready list');
        return read.channels.find((row) => row.discussionId === room.general)?.isNew;
      };
      expect(await roomItem(room.asha, room.roomId)).toMatchObject({ unread: 1 });
      expect(await dotOf(room.asha)).toBe(true);
      expect(await roomItem(room.ravi, room.roomId)).toMatchObject({ unread: 0 });
      expect(await dotOf(room.ravi)).toBe(false);
    });

    it('counts nothing that came before the person joined, and nothing for a message the operator hid', async () => {
      const room = await gathering();
      unwrap(await say(world, room.asha, room.roomId, room.general, 'before the newcomer'));
      world.clock.now = new Date(START.getTime() + 60_000);
      const [newcomer] = await joined(world, room.roomId, 1);
      unwrap(await setPreferences(world, newcomer!, room.roomId, { notify: 'all' }));
      // What came before they joined was never theirs to catch up on.
      expect((await roomItem(newcomer!, room.roomId)).unread).toBe(0);
      world.clock.now = new Date(START.getTime() + 120_000);
      const after = unwrap(await say(world, room.asha, room.roomId, room.general, 'after'));
      expect((await roomItem(newcomer!, room.roomId)).unread).toBe(1);
      expect(await hideMessage(world, room.roomId, after.messageId)).toBe('hidden');
      expect((await roomItem(newcomer!, room.roomId)).unread).toBe(0);
    });

    it('carries neither figure and no setting for a room the person is only invited to', async () => {
      const founder = await seedFriend(world.db, world.friends);
      const friend = await seedFriend(world.db, world.friends);
      await befriend(world.friends, founder, friend);
      const roomId = await makePrivateRoom(world, founder);
      unwrap(
        await world.rooms.invite(founder.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          friendPersonId: friend.person.personId,
        }),
      );
      const item = await roomItem(friend, roomId);
      expect(item.standing).toBe('invited');
      expect(item.notify).toBeUndefined();
      expect(item.unread).toBeUndefined();
      expect(item.mentions).toBeUndefined();
    });
  });

  describe('a message that is hidden', () => {
    it('drops out of the list and the badge', async () => {
      const room = await gathering();
      const sent = unwrap(await say(world, room.asha, room.roomId, room.general, `look ${mention(room.ravi)}`));
      expect(await listOf(room.ravi)).toHaveLength(1);
      expect((await roomItem(room.ravi, room.roomId)).mentions).toBe(1);
      expect(await hideMessage(world, room.roomId, sent.messageId)).toBe('hidden');
      expect(await listOf(room.ravi)).toEqual([]);
      expect((await roomItem(room.ravi, room.roomId)).mentions).toBe(0);
    });

    it('drops out when the person turns the room Off or leaves, and comes back when they turn it on again', async () => {
      const room = await gathering();
      unwrap(await say(world, room.asha, room.roomId, room.general, `look ${mention(room.ravi)}`));
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'off' }));
      expect(await listOf(room.ravi)).toEqual([]);
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'mentions' }));
      expect(await listOf(room.ravi)).toHaveLength(1);
      unwrap(await world.rooms.leave(room.ravi.authority, { version, commandId: randomUUID(), roomId: room.roomId }));
      expect(await listOf(room.ravi)).toEqual([]);
    });

    it('hands a person who comes back to a private room nothing that was said while they were away', async () => {
      world.clock.now = START;
      const founder = await seedFriend(world.db, world.friends);
      const ravi = await seedFriend(world.db, world.friends);
      await befriend(world.friends, founder, ravi);
      const roomId = await makePrivateRoom(world, founder, { friends: [ravi] });
      unwrap(await joinRoom(world, ravi, roomId));
      const general = (await memberView(world, founder, roomId)).general.discussionId;
      world.clock.now = new Date(START.getTime() + 1_000);
      unwrap(await say(world, founder, roomId, general, `before you go ${mention(ravi)}`));
      expect(await listOf(ravi)).toHaveLength(1);
      unwrap(await world.rooms.leave(ravi.authority, { version, commandId: randomUUID(), roomId }));
      world.clock.now = new Date(START.getTime() + 60_000);
      unwrap(await say(world, founder, roomId, general, `while you are away ${mention(ravi)}`));
      world.clock.now = new Date(START.getTime() + 120_000);
      unwrap(
        await world.rooms.invite(founder.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          friendPersonId: ravi.person.personId,
        }),
      );
      unwrap(await joinRoom(world, ravi, roomId));
      expect(await listOf(ravi)).toEqual([]);
    });

    it('leaves out the notices of a person the reader blocked afterwards, from the list and the badge', async () => {
      const room = await gathering();
      unwrap(await say(world, room.asha, room.roomId, room.general, `first ${mention(room.ravi)}`));
      unwrap(await say(world, room.kenji, room.roomId, room.general, `second ${mention(room.ravi)}`));
      unwrap(await friendCommand(world.friends, room.ravi, room.asha, 'block'));
      expect((await listOf(room.ravi)).map((item) => item.actor)).toEqual([room.kenji.person]);
      expect((await roomItem(room.ravi, room.roomId)).mentions).toBe(1);
    });
  });

  describe('a notice of another kind', () => {
    const leave = async (person: Friend, roomId: string) =>
      unwrap(await world.rooms.leave(person.authority, { version, commandId: randomUUID(), roomId }));
    const giveNotice = async (person: Friend, actor: Friend, roomId: string, kind: string) => {
      await sql`insert into notices.notices (notice_id, account_id, kind, room_id, actor_account_id, created_at)
        values (${randomUUID()}::uuid, ${person.accountId}::uuid, ${kind}, ${roomId}::uuid, ${actor.accountId}::uuid, ${world.clock.now})`.execute(
        world.db,
      );
    };

    it('drops a "member joined" notice when the person leaves or turns the room Off, as a mention does', async () => {
      const room = await gathering();
      world.clock.now = new Date(START.getTime() + 2_000);
      await giveNotice(room.ravi, room.asha, room.roomId, 'member_joined');
      expect((await listOf(room.ravi)).map((item) => item.kind)).toEqual(['member_joined']);
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'off' }));
      expect(await listOf(room.ravi)).toEqual([]);
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'all' }));
      expect(await listOf(room.ravi)).toHaveLength(1);
      await leave(room.ravi, room.roomId);
      expect(await listOf(room.ravi)).toEqual([]);
    });

    it('shows a match invitation to a person who is not a member, and not once they hide behind another rule', async () => {
      const room = await gathering();
      const [outsider] = await joined(world, (await seedRoom(world)).roomId, 1);
      world.clock.now = new Date(START.getTime() + 2_000);
      await giveNotice(outsider!, room.asha, room.roomId, 'match_invite');
      expect((await listOf(outsider!)).map((item) => [item.kind, item.room.roomId])).toEqual([
        ['match_invite', room.roomId],
      ]);
      // A person who blocked the one who invited them is not shown it either.
      unwrap(await friendCommand(world.friends, outsider!, room.asha, 'block'));
      expect(await listOf(outsider!)).toEqual([]);
    });
  });

  describe('marking notices read', () => {
    it('marks one room’s mentions only, and clears the badge, and tells the person’s other devices once', async () => {
      const first = await gathering();
      const second = await gathering();
      unwrap(await joinRoom(world, first.ravi, second.roomId));
      unwrap(await say(world, first.asha, first.roomId, first.general, `one ${mention(first.ravi)}`));
      unwrap(await say(world, first.asha, first.roomId, first.general, `two ${mention(first.ravi)}`));
      expect((await roomItem(first.ravi, first.roomId)).mentions).toBe(2);

      const before = await revisionOf(first.ravi);
      const heard = await hearing(async () => {
        const marked = unwrap(
          await world.notices.markRead(first.ravi.authority, {
            version: noticesVersion,
            target: { kind: 'room', roomId: first.roomId },
          }),
        );
        expect(marked.marked).toBe(2);
      });
      expect(await revisionOf(first.ravi)).toBe(before + 1);
      expect(heard.filter((hint) => hint.scope.id === first.ravi.universeId)).toHaveLength(1);
      expect((await roomItem(first.ravi, first.roomId)).mentions).toBe(0);
      expect((await listOf(first.ravi)).every((item) => item.readAt !== undefined)).toBe(true);

      // Reading again changes nothing and says nothing.
      const again = await hearing(async () => {
        expect(
          unwrap(
            await world.notices.markRead(first.ravi.authority, {
              version: noticesVersion,
              target: { kind: 'room', roomId: first.roomId },
            }),
          ).marked,
        ).toBe(0);
      });
      expect(again.filter((hint) => hint.scope.kind === 'inbox')).toEqual([]);
    });

    it('marks the notices named, and not another person’s', async () => {
      const room = await gathering();
      unwrap(await say(world, room.asha, room.roomId, room.general, `one ${mention(room.ravi)}`));
      unwrap(await say(world, room.asha, room.roomId, room.general, `two ${mention(room.kenji)}`));
      const [ravisNotice] = await listOf(room.ravi);
      const [kenjisNotice] = await listOf(room.kenji);
      // Kenji names Ravi's notice: nothing happens, and nothing says why.
      expect(
        unwrap(
          await world.notices.markRead(room.kenji.authority, {
            version: noticesVersion,
            target: { kind: 'notices', noticeIds: [ravisNotice!.noticeId] },
          }),
        ).marked,
      ).toBe(0);
      expect((await listOf(room.ravi))[0]?.readAt).toBeUndefined();
      expect(
        unwrap(
          await world.notices.markRead(room.kenji.authority, {
            version: noticesVersion,
            target: { kind: 'notices', noticeIds: [kenjisNotice!.noticeId, ravisNotice!.noticeId] },
          }),
        ).marked,
      ).toBe(1);
      expect((await listOf(room.kenji))[0]?.readAt).toBeDefined();
    });

    it('lists newest first a page at a time', async () => {
      const room = await gathering();
      for (let n = 0; n < 23; n++) {
        world.clock.now = new Date(START.getTime() + n * 1000);
        unwrap(await say(world, room.asha, room.roomId, room.general, `n${String(n)} ${mention(room.ravi)}`));
      }
      const first = unwrap(
        await world.notices.list(room.ravi.authority, { version: noticesVersion, readId: randomUUID() }),
      );
      expect(first.items).toHaveLength(20);
      expect(first.next).toBeDefined();
      const second = unwrap(
        await world.notices.list(room.ravi.authority, {
          version: noticesVersion,
          readId: randomUUID(),
          cursor: first.next,
        }),
      );
      expect(second.items).toHaveLength(3);
      expect(second.next).toBeUndefined();
      const times = [...first.items, ...second.items].map((item) => item.createdAt);
      expect(times).toEqual([...times].sort().reverse());
      expect(new Set([...first.items, ...second.items].map((item) => item.noticeId)).size).toBe(23);
    });
  });

  describe('a room’s notification setting', () => {
    it('defaults to Only when someone mentions me and is the member’s own', async () => {
      const room = await gathering();
      expect((await memberView(world, room.ravi, room.roomId)).you.notify).toBe('mentions');
      const set = unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'all' }));
      expect(set.you.notify).toBe('all');
      // Nobody else's setting moved, and nobody else can read it.
      expect((await memberView(world, room.asha, room.roomId)).you.notify).toBe('mentions');
    });

    it('is kept across leaving and joining a private room again', async () => {
      const founder = await seedFriend(world.db, world.friends);
      const ravi = await seedFriend(world.db, world.friends);
      await befriend(world.friends, founder, ravi);
      const roomId = await makePrivateRoom(world, founder, { friends: [ravi] });
      unwrap(await joinRoom(world, ravi, roomId));
      unwrap(await setPreferences(world, ravi, roomId, { notify: 'all' }));
      unwrap(await world.rooms.leave(ravi.authority, { version, commandId: randomUUID(), roomId }));
      unwrap(
        await world.rooms.invite(founder.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          friendPersonId: ravi.person.personId,
        }),
      );
      unwrap(await joinRoom(world, ravi, roomId));
      expect((await memberView(world, ravi, roomId)).you.notify).toBe('all');
    });

    it('is accepted again with the same value, and refused for a value outside the three', async () => {
      const room = await gathering();
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'off' }));
      unwrap(await setPreferences(world, room.ravi, room.roomId, { notify: 'off' }));
      expect(
        await world.rooms.setPreferences(room.ravi.authority, {
          version,
          commandId: randomUUID(),
          roomId: room.roomId,
          notify: 'loud',
        }),
      ).toEqual({ kind: 'refused', code: 'invalid_input' });
    });
  });

  describe('erasure', () => {
    /** A person made by the real operator sign-in (Clear and deletion need the real lifecycle), with a claimed profile. */
    async function namedPerson(): Promise<Friend> {
      const person = await recordingPerson(database);
      const set = await world.friends.setProfile(person.authority, {
        version: 'sharing.v1',
        commandId: randomUUID(),
        expectedProfileRevision: 0,
        handle: `ci.${person.accountId.replaceAll('-', '').slice(0, 14)}`,
        displayName: 'Fixture person',
      });
      if (set.kind !== 'ok') throw new Error('profile refused');
      const read = await world.friends.readProfile(person.authority);
      if (read.kind !== 'ok' || read.value.status !== 'claimed') throw new Error('profile unreadable');
      return { ...person, person: read.value.person };
    }
    const countFor = async (column: 'account_id' | 'actor_account_id', accountId: string) =>
      Number(
        (
          await sql<{
            n: string;
          }>`select count(*)::text as n from notices.notices where ${sql.ref(column)} = ${accountId}::uuid`.execute(
            world.db,
          )
        ).rows[0]!.n,
      );

    it('keeps a person’s notices through a Clear, and deletes them with the account', async () => {
      const { roomId, general } = await gathering();
      const reader = await namedPerson();
      const writer = await namedPerson();
      unwrap(await joinRoom(world, reader, roomId));
      unwrap(await joinRoom(world, writer, roomId));
      unwrap(await say(world, writer, roomId, general, `for you ${mention(reader)}`));
      expect(await countFor('account_id', reader.accountId)).toBe(1);

      await clearRecordingPerson(database, boss, reader);
      expect(await countFor('account_id', reader.accountId)).toBe(1);

      // The export says what kind, when and whether it was read, and names no room or person.
      const scoped = makeWithPersonalScope(world.db, { lockTimeoutMs: 10_000 });
      const cleared = { ...reader, authority: { ...reader.authority, privacyEpoch: 2 } };
      const exported = await scoped(cleared.authority, (scope) =>
        exportCurrentPerson(scope, { accountId: reader.accountId }, openToEveryone),
      );
      if (exported.kind !== 'entered') throw new Error('export refused');
      const section = JSON.stringify(exported.value.sections['notices']);
      expect(section).toContain('"kind":"mention"');
      expect(section).toContain('"read":false');
      for (const secret of [roomId, writer.accountId, writer.person.handle, 'for you'])
        expect(section).not.toContain(secret);

      // Deleting the one who wrote it deletes the notice it left, and keeps the reader's other notices.
      unwrap(await say(world, writer, roomId, general, `second ${mention(reader)}`));
      expect(await countFor('actor_account_id', writer.accountId)).toBe(2);
      const deleting = deleteAccountFor(database.db, boss, {
        eraseAccountData: eraseCurrentAccount,
        lockTimeoutMs: 5_000,
      });
      const receiptId = randomUUID();
      expect((await deleting.request(writer.authority, { receiptId })).kind).toBe('accepted');
      expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
      expect(await countFor('actor_account_id', writer.accountId)).toBe(0);
      expect(await countFor('account_id', reader.accountId)).toBe(0);
    });
  });
});
