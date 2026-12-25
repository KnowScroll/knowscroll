/**
 * Replies, reactions and stored mentions on room messages (Rooms v6, #960) over real PostgreSQL. A reply answers an available message
 * of the same discussion, a resident's too; anything else is the one `unavailable`. A reaction is idempotent by state and moves the
 * message's change number. A mention is checked against the room's members and cast when it is sent, stored with the message, drawn as
 * a chip for everyone and tinted for the person it names, but never for a reader who blocked the author.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { MAX_REACTION_KINDS } from '@knowscroll/contracts';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  hideMessage,
  joined,
  memberView,
  reactTo,
  readDiscussion,
  replyTo,
  roomWorld,
  say,
  seedRoom,
  startTopic,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { friendCommand, type Friend } from '../support/talk.js';

const START = new Date(Date.UTC(2026, 9, 24, 10, 0, 0));
const version = 'rooms.v1' as const;

describe('replies, reactions and stored mentions (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_replies_reactions');
    world = await roomWorld(database, { now: START }, { residentsEnabled: true });
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  /** An engine room with three members. */
  async function gathering() {
    world.clock.now = START;
    const { roomId, slug } = await seedRoom(world);
    const [asha, ravi, kenji] = (await joined(world, roomId, 3)) as [Friend, Friend, Friend];
    const general = (await memberView(world, asha, roomId)).general.discussionId;
    return { roomId, slug, general, asha, ravi, kenji };
  }

  const view = async (person: Friend, roomId: string, discussionId: string) => {
    const read = await readDiscussion(world, person, roomId, discussionId);
    if (read.status !== 'ready') throw new Error('expected ready');
    return read;
  };
  const availableOf = async (person: Friend, roomId: string, discussionId: string, messageId: string) => {
    const message = (await view(person, roomId, discussionId)).messages.find((item) => item.messageId === messageId);
    if (message?.status !== 'available') throw new Error(`expected an available message, got ${message?.status}`);
    return message;
  };
  const messageCount = async (discussionId: string) =>
    Number(
      (
        await sql<{
          n: string;
        }>`select count(*)::text as n from rooms.messages where discussion_id = ${discussionId}::uuid`.execute(world.db)
      ).rows[0]!.n,
    );
  const reactionRows = async (discussionId: string) =>
    (
      await sql<{ sequence: string; kind: string; account: string }>`
        select message_sequence::text as sequence, kind, account_id as account
        from rooms.message_reactions where discussion_id = ${discussionId}::uuid order by 1, 2, 3`.execute(world.db)
    ).rows;
  const mentionRows = async (discussionId: string) =>
    (
      await sql<{
        sequence: string;
        start_at: number;
        length: number;
        target_kind: string;
        account: string | null;
        resident: string | null;
      }>`
        select message_sequence::text as sequence, start_at, length, target_kind, account_id as account, resident
        from rooms.message_mentions where discussion_id = ${discussionId}::uuid order by 1, 2`.execute(world.db)
    ).rows;

  /** A resident's message in a discussion, written the way a contribution is (the model run is not what these tests are about). */
  async function residentSays(discussionId: string, text: string) {
    const counters = await sql<{ last_sequence: string; last_change_sequence: string }>`
      update rooms.discussions set last_sequence = last_sequence + 1, last_change_sequence = last_change_sequence + 1
      where discussion_id = ${discussionId}::uuid returning last_sequence::text, last_change_sequence::text`.execute(
      world.db,
    );
    const { last_sequence: sequence, last_change_sequence: change } = counters.rows[0]!;
    const messageId = randomUUID();
    await sql`insert into rooms.messages (discussion_id, sequence, change_sequence, message_id, author_kind, resident_id, ai_kind, body_text, recorded_at)
      values (${discussionId}::uuid, ${sequence}::bigint, ${change}::bigint, ${messageId}::uuid, 'ai', 'r1', 'explanation', ${text}, now())`.execute(
      world.db,
    );
    return { messageId, sequence: Number(sequence) };
  }

  describe('replies', () => {
    it('quotes the original, to the replier and to everyone else', async () => {
      const room = await gathering();
      const original = unwrap(await say(world, room.asha, room.roomId, room.general, 'Tides follow the Moon'));
      const reply = unwrap(
        await replyTo(world, room.ravi, room.roomId, room.general, original.messageId, 'And the Sun a little'),
      );
      for (const reader of [room.ravi, room.kenji, room.asha]) {
        const message = await availableOf(reader, room.roomId, room.general, reply.messageId);
        expect(message.replyTo).toEqual({
          messageId: original.messageId,
          sequence: original.messageSequence,
          original: { status: 'available', author: room.asha.person, preview: 'Tides follow the Moon' },
        });
      }
      // A plain message has no quote.
      expect((await availableOf(room.kenji, room.roomId, room.general, original.messageId)).replyTo).toBeUndefined();
    });

    it('may answer a resident, whose quote carries an AI author', async () => {
      const room = await gathering();
      const spoken = await residentSays(room.general, 'A spring tide is the biggest tide.');
      const reply = unwrap(
        await replyTo(world, room.kenji, room.roomId, room.general, spoken.messageId, 'Why the biggest?'),
      );
      const message = await availableOf(room.asha, room.roomId, room.general, reply.messageId);
      expect(message.replyTo).toMatchObject({
        messageId: spoken.messageId,
        original: { status: 'available', author: { kind: 'ai', residentId: 'r1', role: 'explainer', name: 'Vega' } },
      });
    });

    it('refuses a message of another discussion or room, an unknown one and a hidden one as `unavailable`, and writes nothing', async () => {
      const room = await gathering();
      const topic = await startTopic(world, room.asha, room.roomId);
      const elsewhere = unwrap(await say(world, room.asha, room.roomId, topic, 'In the topic'));
      const other = await gathering();
      const foreign = unwrap(await say(world, other.asha, other.roomId, other.general, 'In another room'));
      const hidden = unwrap(await say(world, room.asha, room.roomId, room.general, 'Soon hidden'));
      expect(await hideMessage(world, room.roomId, hidden.messageId)).toBe('hidden');
      const before = await messageCount(room.general);
      for (const target of [elsewhere.messageId, foreign.messageId, hidden.messageId, randomUUID()]) {
        const refused = await replyTo(world, room.ravi, room.roomId, room.general, target, 'does not land');
        expect(refused).toEqual({ kind: 'refused', code: 'unavailable' });
      }
      expect(await messageCount(room.general)).toBe(before);
    });

    it('refuses the reply to a tombstone and to a message whose author the replier blocked', async () => {
      const room = await gathering();
      const spoken = unwrap(await say(world, room.ravi, room.roomId, room.general, 'From someone blocked'));
      unwrap(await friendCommand(world.friends, room.asha, room.ravi, 'block'));
      expect(await replyTo(world, room.asha, room.roomId, room.general, spoken.messageId, 'no')).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
      // Everyone else may still answer it.
      unwrap(await replyTo(world, room.kenji, room.roomId, room.general, spoken.messageId, 'yes'));
      await sql`update rooms.messages set author_account_id = null, command_id = null, body_text = null
        where message_id = ${spoken.messageId}::uuid`.execute(world.db);
      expect(await replyTo(world, room.kenji, room.roomId, room.general, spoken.messageId, 'gone')).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
    });

    it('refuses a card that tries to reply', async () => {
      const room = await gathering();
      const original = unwrap(await say(world, room.asha, room.roomId, room.general, 'Hello'));
      const refused = await world.rooms.send(room.ravi.authority, {
        version,
        commandId: randomUUID(),
        roomId: room.roomId,
        discussionId: room.general,
        replyTo: original.messageId,
        body: { kind: 'content', target: { assetId: randomUUID(), assetRevision: 1 } },
      });
      expect(refused).toEqual({ kind: 'refused', code: 'invalid_input' });
    });

    it('shows the quote as unavailable once the original is removed, and not to a reader who blocked its author', async () => {
      const room = await gathering();
      const original = unwrap(await say(world, room.ravi, room.roomId, room.general, 'Words that will go'));
      const reply = unwrap(await replyTo(world, room.kenji, room.roomId, room.general, original.messageId, 'Reply'));
      unwrap(await friendCommand(world.friends, room.asha, room.ravi, 'block'));
      expect((await availableOf(room.asha, room.roomId, room.general, reply.messageId)).replyTo).toEqual({
        messageId: original.messageId,
        sequence: original.messageSequence,
        original: { status: 'unavailable' },
      });
      expect(JSON.stringify(await view(room.asha, room.roomId, room.general))).not.toContain('Words that will go');
      expect(await hideMessage(world, room.roomId, original.messageId)).toBe('hidden');
      expect((await availableOf(room.kenji, room.roomId, room.general, reply.messageId)).replyTo?.original).toEqual({
        status: 'unavailable',
      });
    });
  });

  describe('reactions', () => {
    it('puts a reaction on once, answers a repeat without a change, takes it off and groups them as the reader sees them', async () => {
      const room = await gathering();
      const message = unwrap(await say(world, room.asha, room.roomId, room.general, 'A claim'));
      const commandId = randomUUID();
      const first = unwrap(
        await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, 'heart', true, commandId),
      );
      expect(first).toMatchObject({ operation: 'message.react', kind: 'heart', present: true, changed: true });
      // A retry with the same command and a second tap with a new one are both accepted, and change nothing.
      expect(
        unwrap(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, 'heart', true, commandId)),
      ).toMatchObject({
        replayed: true,
        changed: true,
      });
      expect(
        unwrap(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, 'heart')),
      ).toMatchObject({
        changed: false,
      });
      unwrap(await reactTo(world, room.kenji, room.roomId, room.general, message.messageId, 'heart'));
      unwrap(await reactTo(world, room.kenji, room.roomId, room.general, message.messageId, 'spark'));
      expect(await reactionRows(room.general)).toHaveLength(3);

      const asKenji = await availableOf(room.kenji, room.roomId, room.general, message.messageId);
      expect(asKenji.reactions?.map((group) => [group.kind, group.mine, group.people.length])).toEqual([
        ['spark', true, 1],
        ['heart', true, 2],
      ]);
      const asAsha = await availableOf(room.asha, room.roomId, room.general, message.messageId);
      expect(asAsha.reactions?.map((group) => [group.kind, group.mine])).toEqual([
        ['spark', false],
        ['heart', false],
      ]);

      expect(
        unwrap(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, 'heart', false)),
      ).toMatchObject({
        present: false,
        changed: true,
      });
      expect(
        unwrap(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, 'heart', false)),
      ).toMatchObject({
        changed: false,
      });
      expect(await reactionRows(room.general)).toHaveLength(2);
    });

    it('can be put on a resident’s message, and by the person who wrote the message', async () => {
      const room = await gathering();
      const spoken = await residentSays(room.general, 'Vega explains');
      unwrap(await reactTo(world, room.asha, room.roomId, room.general, spoken.messageId, 'mind_blown'));
      const own = unwrap(await say(world, room.asha, room.roomId, room.general, 'Mine'));
      unwrap(await reactTo(world, room.asha, room.roomId, room.general, own.messageId, 'ha'));
      expect(await reactionRows(room.general)).toHaveLength(2);
    });

    it('takes any emoji there is, and a page that cannot draw one is sent the five only (D-516)', async () => {
      const room = await gathering();
      const message = unwrap(await say(world, room.asha, room.roomId, room.general, 'We won'));
      const start = (await view(room.asha, room.roomId, room.general)).catchUpCursor;
      for (const kind of ['🎉', ':party-parrot:', 'heart'])
        unwrap(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, kind));
      expect(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, '🇫🇺')).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
      const shown = await availableOf(room.asha, room.roomId, room.general, message.messageId);
      expect(shown.reactions?.map((group) => group.kind)).toEqual(['heart', ':party-parrot:', '🎉']);

      const older = await readDiscussion(world, room.asha, room.roomId, room.general, false);
      const seen =
        older.status === 'ready' ? older.messages.find((item) => item.messageId === message.messageId) : undefined;
      expect(seen).toMatchObject({ reactions: [{ kind: 'heart', mine: false, people: [room.ravi.person] }] });
      const changes = async (emojiReactions?: true) =>
        unwrap(
          await world.rooms.changes(room.asha.authority, {
            version,
            readId: randomUUID(),
            roomId: room.roomId,
            discussionId: room.general,
            cursor: start,
            limit: 50,
            ...(emojiReactions ? { emojiReactions } : {}),
          }),
        );
      expect(JSON.stringify(await changes(true))).toContain(':party-parrot:');
      expect(JSON.stringify(await changes())).not.toContain(':party-parrot:');
      // The table itself holds no words either, whatever a later version of the server lets through.
      await expect(
        sql`insert into rooms.message_reactions (discussion_id, message_sequence, account_id, kind, reacted_at)
          values (${room.general}::uuid, ${message.messageSequence}, ${room.kenji.accountId}::uuid, 'thumbs_up', now())`.execute(
          world.db,
        ),
      ).rejects.toThrow();
    });

    it('has room for twenty different ones on a message, also when two people give the last one at once (D-516)', async () => {
      const room = await gathering();
      const message = unwrap(await say(world, room.asha, room.roomId, room.general, 'Everybody react'));
      const give = (person: Friend, kind: string) =>
        reactTo(world, person, room.roomId, room.general, message.messageId, kind);
      const kinds = async () => new Set((await reactionRows(room.general)).map((row) => row.kind)).size;
      const some = Array.from({ length: MAX_REACTION_KINDS - 1 }, (_, n) => String.fromCodePoint(0x1f600 + n));
      for (const kind of some) unwrap(await give(room.asha, kind));

      const answers = await Promise.all([give(room.ravi, '🎉'), give(room.kenji, '🦜')]);
      expect(answers.map((answer) => answer.kind).sort()).toEqual(['ok', 'refused']);
      expect(await kinds()).toBe(MAX_REACTION_KINDS);

      expect(await give(room.asha, '🚀')).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await give(room.asha, 'heart')).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(unwrap(await give(room.ravi, some[0]!))).toMatchObject({ changed: true });
      // One that goes makes room for another.
      unwrap(await reactTo(world, room.asha, room.roomId, room.general, message.messageId, some[1]!, false));
      expect(unwrap(await give(room.kenji, '🚀'))).toMatchObject({ changed: true });
      expect(await kinds()).toBe(MAX_REACTION_KINDS);
    });

    it('refuses a message of another room, an unknown one, a hidden one and a tombstone as `unavailable`', async () => {
      const room = await gathering();
      const other = await gathering();
      const foreign = unwrap(await say(world, other.asha, other.roomId, other.general, 'Over there'));
      const hidden = unwrap(await say(world, room.asha, room.roomId, room.general, 'Soon hidden'));
      expect(await hideMessage(world, room.roomId, hidden.messageId)).toBe('hidden');
      const topic = await startTopic(world, room.asha, room.roomId);
      const inTopic = unwrap(await say(world, room.asha, room.roomId, topic, 'In the topic'));
      for (const [discussionId, messageId] of [
        [room.general, foreign.messageId],
        [other.general, foreign.messageId],
        [room.general, randomUUID()],
        [room.general, hidden.messageId],
        // A real message of this room, named under the wrong discussion.
        [room.general, inTopic.messageId],
      ] as const)
        expect(await reactTo(world, room.ravi, room.roomId, discussionId, messageId, 'spark')).toEqual({
          kind: 'refused',
          code: 'unavailable',
        });
      expect(await reactionRows(room.general)).toEqual([]);
      expect(await reactionRows(other.general)).toEqual([]);
    });

    it('is refused to someone who is not a member, and for a message whose author the reactor blocked', async () => {
      const room = await gathering();
      const message = unwrap(await say(world, room.asha, room.roomId, room.general, 'A claim'));
      const stranger = (await joined(world, (await seedRoom(world)).roomId, 1))[0]!;
      expect(await reactTo(world, stranger, room.roomId, room.general, message.messageId, 'heart')).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
      unwrap(await friendCommand(world.friends, room.ravi, room.asha, 'block'));
      expect(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, 'heart')).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
    });

    it('leaves out the reaction of a person the reader blocked, and gives the message a new change number', async () => {
      const room = await gathering();
      const message = unwrap(await say(world, room.asha, room.roomId, room.general, 'A claim'));
      const before = await view(room.asha, room.roomId, room.general);
      unwrap(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, 'question'));
      const changes = unwrap(
        await world.rooms.changes(room.asha.authority, {
          version,
          readId: randomUUID(),
          roomId: room.roomId,
          discussionId: room.general,
          cursor: before.catchUpCursor,
          limit: 50,
        }),
      );
      if (changes.status !== 'ready') throw new Error('expected ready');
      expect(changes.changes).toHaveLength(1);
      expect(changes.changes[0]!.message).toMatchObject({
        messageId: message.messageId,
        status: 'available',
        reactions: [{ kind: 'question', mine: false, people: [room.ravi.person] }],
      });
      // Nobody else gave this emoji, so it goes with the person.
      unwrap(await reactTo(world, room.ravi, room.roomId, room.general, message.messageId, ':party-parrot:'));
      unwrap(await friendCommand(world.friends, room.asha, room.ravi, 'block'));
      expect((await availableOf(room.asha, room.roomId, room.general, message.messageId)).reactions).toBeUndefined();
      // Kenji does not read it the same way.
      expect((await availableOf(room.kenji, room.roomId, room.general, message.messageId)).reactions).toHaveLength(2);
    });
  });

  describe('mentions', () => {
    const handle = (person: Friend) => person.person.handle;

    it('stores a member by handle and a resident by name, draws them as chips for everyone and tints the message for the person named', async () => {
      const room = await gathering();
      const text = `@${handle(room.kenji)}, ask @Vega about tides`;
      const sent = unwrap(await say(world, room.asha, room.roomId, room.general, text));
      const length = handle(room.kenji).length + 1;
      expect(await mentionRows(room.general)).toEqual([
        {
          sequence: String(sent.messageSequence),
          start_at: 0,
          length,
          target_kind: 'person',
          account: room.kenji.accountId,
          resident: null,
        },
        {
          sequence: String(sent.messageSequence),
          start_at: length + 6,
          length: 5,
          target_kind: 'resident',
          account: null,
          resident: 'r1',
        },
      ]);
      const chips = [
        { kind: 'person', person: room.kenji.person, start: 0, length },
        {
          kind: 'resident',
          resident: {
            kind: 'ai',
            residentId: 'r1',
            role: 'explainer',
            name: 'Vega',
            colour: 'mint',
            label: 'AI · Explainer',
          },
          start: length + 6,
          length: 5,
        },
      ];
      const asRavi = await availableOf(room.ravi, room.roomId, room.general, sent.messageId);
      expect(asRavi.mentions).toEqual(chips);
      expect(asRavi.mentionsYou).toBeUndefined();
      const asKenji = await availableOf(room.kenji, room.roomId, room.general, sent.messageId);
      expect(asKenji.mentions).toEqual(chips);
      expect(asKenji.mentionsYou).toBe(true);
      // The span the chip covers is the `@` and the name as written.
      expect(text.slice(chips[0]!.start, chips[0]!.start + length)).toBe(`@${handle(room.kenji)}`);
      // Naming yourself is a chip, not a tint.
      const own = unwrap(await say(world, room.asha, room.roomId, room.general, `note to @${handle(room.asha)}`));
      expect((await availableOf(room.asha, room.roomId, room.general, own.messageId)).mentionsYou).toBeUndefined();
    });

    it('asks the resident named, once, as the old name check did', async () => {
      const room = await gathering();
      const queued = world.queued.length;
      const message = unwrap(
        await say(world, room.asha, room.roomId, room.general, `@${handle(room.ravi)} and @rook, @Vega too`),
      );
      expect(world.queued).toHaveLength(queued + 1);
      const turns = await world.db
        .selectFrom('rooms.ai_turns')
        .select(['ask_kind', 'resident_id', 'cause_message_id', 'trigger'])
        .where('room_id', '=', room.roomId)
        .execute();
      expect(turns).toEqual([
        { trigger: 'asked', ask_kind: 'mention', resident_id: 'r2', cause_message_id: message.messageId },
      ]);
      expect(await mentionRows(room.general)).toHaveLength(3);
    });

    it('leaves a person who left, was removed or never joined as plain text, and keeps one who left later as a chip', async () => {
      const room = await gathering();
      const [leaver, outsider] = await joined(world, room.roomId, 2);
      unwrap(await world.rooms.leave(leaver!.authority, { version, commandId: randomUUID(), roomId: room.roomId }));
      const never = await joined(world, (await seedRoom(world)).roomId, 1);
      const text = `@${handle(leaver!)} @${handle(never[0]!)} hi @${handle(outsider!)}`;
      const sent = unwrap(await say(world, room.asha, room.roomId, room.general, text));
      expect(await mentionRows(room.general)).toEqual([
        expect.objectContaining({ target_kind: 'person', account: outsider!.accountId }),
      ]);
      const message = await availableOf(room.ravi, room.roomId, room.general, sent.messageId);
      expect(message.body).toEqual({ kind: 'text', text });
      expect(message.mentions).toHaveLength(1);
      // Someone who leaves after they were named stays named: it is what the author wrote.
      unwrap(await world.rooms.leave(outsider!.authority, { version, commandId: randomUUID(), roomId: room.roomId }));
      expect((await availableOf(room.ravi, room.roomId, room.general, sent.messageId)).mentions).toHaveLength(1);
    });

    it('reads a name followed by a dot as the name alone, and a dotted handle whole', async () => {
      const room = await gathering();
      const text = `@Vega.thanks and @${handle(room.kenji)}.`;
      unwrap(await say(world, room.asha, room.roomId, room.general, text));
      const rows = await mentionRows(room.general);
      expect(rows.map((row) => [row.start_at, row.length, row.target_kind])).toEqual([
        [0, 5, 'resident'],
        [text.indexOf('@', 1), handle(room.kenji).length + 1, 'person'],
      ]);
    });

    it('treats @everyone and @here, an address and an unknown name as plain words', async () => {
      const room = await gathering();
      unwrap(await say(world, room.asha, room.roomId, room.general, '@everyone @here write to a@nova.example, @pixel'));
      expect(await mentionRows(room.general)).toEqual([]);
    });

    it('keeps the first ten', async () => {
      const room = await gathering();
      const crowd = await joined(world, room.roomId, 12);
      const text = crowd.map((person) => `@${handle(person)}`).join(' ');
      const sent = unwrap(await say(world, room.asha, room.roomId, room.general, text));
      const rows = await mentionRows(room.general);
      expect(rows).toHaveLength(10);
      expect(rows.map((row) => row.account)).toEqual(crowd.slice(0, 10).map((person) => person.accountId));
      expect((await availableOf(room.ravi, room.roomId, room.general, sent.messageId)).mentions).toHaveLength(10);
    });

    it('stores the mention of a person who blocked the author, shows its chip to others and tints nothing for the blocker', async () => {
      const room = await gathering();
      const lena = (await joined(world, room.roomId, 1))[0]!;
      unwrap(await friendCommand(world.friends, room.kenji, room.ravi, 'block'));
      unwrap(await friendCommand(world.friends, lena, room.ravi, 'block'));
      const sent = unwrap(
        await say(
          world,
          room.ravi,
          room.roomId,
          room.general,
          `@${handle(room.kenji)} @${handle(lena)} are you there?`,
        ),
      );
      // Stored all the same: the author never learns of the block.
      expect(await mentionRows(room.general)).toHaveLength(2);
      expect((await availableOf(room.asha, room.roomId, room.general, sent.messageId)).mentions).toHaveLength(2);
      expect((await availableOf(room.ravi, room.roomId, room.general, sent.messageId)).mentions).toHaveLength(2);
      // Each blocker reads it collapsed, with no words and no tint.
      for (const blocker of [room.kenji, lena]) {
        const collapsed = (await view(blocker, room.roomId, room.general)).messages.find(
          (item) => item.messageId === sent.messageId,
        );
        expect(collapsed).toEqual({ messageId: sent.messageId, sequence: sent.messageSequence, status: 'blocked' });
      }
    });

    it('shows nothing of a message that became a tombstone, its chips included', async () => {
      const room = await gathering();
      const sent = unwrap(await say(world, room.asha, room.roomId, room.general, `@${handle(room.kenji)} hello`));
      await sql`update rooms.messages set author_account_id = null, command_id = null, body_text = null
        where message_id = ${sent.messageId}::uuid`.execute(world.db);
      const message = (await view(room.ravi, room.roomId, room.general)).messages.find(
        (item) => item.messageId === sent.messageId,
      );
      expect(message).toEqual({ messageId: sent.messageId, sequence: sent.messageSequence, status: 'unavailable' });
    });
  });
});
