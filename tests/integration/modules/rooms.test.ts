/** Rooms over real PostgreSQL: membership and access, discussions, pins, hidden messages, isolation from friend threads. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DiscussionView, RoomView } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  befriend,
  joinRoom,
  joined,
  hideMessage,
  makePrivateRoom,
  readDiscussion,
  roomWorld,
  say,
  seedRoom,
  startTopic,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { consumptionRows, friendCommand, seedContent, seedFriend, withdraw, type Friend } from '../support/talk.js';
import { addReelRevision, seedReel } from '../support/thread-fixtures.js';

const version = 'rooms.v1' as const;

describe('rooms (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms');
    world = await roomWorld(database);
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const readRoom = async (person: { authority: Friend['authority'] }, roomId: string): Promise<RoomView> =>
    unwrap(await world.rooms.read(person.authority, { version, readId: randomUUID(), roomId }));

  const send = (person: Friend, roomId: string, discussionId: string, body: object) =>
    world.rooms.send(person.authority, { version, commandId: randomUUID(), roomId, discussionId, body });

  describe('what an engine room shows', () => {
    it('labels its AI inhabitants for a member, and is no room at all for anyone outside it', async () => {
      const { roomId } = await seedRoom(world);
      const [member] = await joined(world, roomId, 1);
      const view = await readRoom(member!, roomId);
      if (view.status !== 'member') throw new Error('expected a member view');
      expect(view.inhabitants).toEqual([
        {
          residentId: 'r1',
          role: 'explainer',
          name: 'Vega',
          colour: 'mint',
          label: 'AI · Explainer',
          blurb: 'Explains, with finds from the library',
        },
        {
          residentId: 'r2',
          role: 'skeptic',
          name: 'Rook',
          colour: 'coral',
          label: 'AI · Skeptic',
          blurb: 'Pushes back when a claim goes too far',
        },
      ]);
      expect(view.room.kind).toBe('engine');
      const stranger = await seedFriend(world.db, world.friends);
      expect(await readRoom(stranger, roomId)).toMatchObject({ status: 'unavailable' });
    });
  });

  describe('membership and access', () => {
    it('lets a member read an engine room and leave it, and never takes them back by asking', async () => {
      const { roomId } = await seedRoom(world);
      const [asha] = await joined(world, roomId, 1);
      const member = await readRoom(asha!, roomId);
      expect(member).toMatchObject({ status: 'member', canPost: true, discussions: [] });
      const left = await world.rooms.leave(asha!.authority, { version, commandId: randomUUID(), roomId });
      expect(left.kind).toBe('ok');
      // Nobody outside an engine room is told it is there, and the engine does not match a person who left with it again.
      expect((await readRoom(asha!, roomId)).status).toBe('unavailable');
      expect((await joinRoom(world, asha!, roomId)).kind).toBe('refused');
      expect((await world.rooms.join(asha!.authority, { version, commandId: randomUUID(), roomId })).kind).toBe(
        'refused',
      );
    });

    it('replays a join with the same command, so a lost answer costs nothing', async () => {
      const founder = await seedFriend(world.db, world.friends);
      const friend = await seedFriend(world.db, world.friends);
      await befriend(world.friends, founder, friend);
      const roomId = await makePrivateRoom(world, founder, { friends: [friend] });
      const commandId = randomUUID();
      const joinedOnce = unwrap(await world.rooms.join(friend.authority, { version, commandId, roomId }));
      const again = unwrap(await world.rooms.join(friend.authority, { version, commandId, roomId }));
      expect(again).toMatchObject({ replayed: true, roomId });
      expect(again.recordedAt).toBe(joinedOnce.recordedAt);
      // A new command by someone who is already in is refused, not applied twice.
      expect((await joinRoom(world, friend, roomId)).kind).toBe('refused');
    });

    it('answers a stranger, a missing room and a left member with the same shapes', async () => {
      const { roomId } = await seedRoom(world);
      const [member, other] = await joined(world, roomId, 2);
      const discussionId = await startTopic(world, member!, roomId);
      const outsider = await seedFriend(world.db, world.friends);
      const read = async (person: Friend) =>
        unwrap(
          await world.rooms.readDiscussion(person.authority, {
            version,
            readId: randomUUID(),
            roomId,
            discussionId,
            limit: 20,
          }),
        );
      expect((await read(outsider)).status).toBe('unavailable');
      expect((await send(outsider, roomId, discussionId, { kind: 'text', text: 'hello' })).kind).toBe('refused');
      expect((await readRoom(outsider, randomUUID())).status).toBe('unavailable');
      await world.rooms.leave(other!.authority, { version, commandId: randomUUID(), roomId });
      expect((await read(other!)).status).toBe('unavailable');
    });

    it('lets a member invite a friend into a private room, and nobody else in, and shows it to no one else', async () => {
      const founder = await seedFriend(world.db, world.friends);
      const friend = await seedFriend(world.db, world.friends);
      const stranger = await seedFriend(world.db, world.friends);
      await befriend(world.friends, founder, friend);
      const roomId = await makePrivateRoom(world, founder);

      // A private room is a room that does not exist for anyone who was not invited.
      expect(await readRoom(friend, roomId)).toMatchObject({ status: 'unavailable' });
      const strangerInvite = await world.rooms.invite(founder.authority, {
        version,
        commandId: randomUUID(),
        roomId,
        friendPersonId: stranger.person.personId,
      });
      expect(strangerInvite.kind).toBe('refused');
      unwrap(
        await world.rooms.invite(founder.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          friendPersonId: friend.person.personId,
        }),
      );
      expect(await readRoom(friend, roomId)).toMatchObject({
        status: 'preview',
        invited: true,
        join: { allowed: true },
        room: { kind: 'private' },
      });
      const list = unwrap(await world.rooms.list(friend.authority, { version, readId: randomUUID() }));
      expect(list.items).toMatchObject([{ standing: 'invited', room: { roomId } }]);
      unwrap(await joinRoom(world, friend, roomId));
      expect((await readRoom(friend, roomId)).status).toBe('member');
      expect((await joinRoom(world, stranger, roomId)).kind).toBe('refused');
      expect((await readRoom(stranger, roomId)).status).toBe('unavailable');
    });

    it('lets members read a closed room but not post, and tells no outsider it is there', async () => {
      const { roomId } = await seedRoom(world);
      const [member] = await joined(world, roomId, 1);
      const discussionId = await startTopic(world, member!, roomId);
      await world.db.updateTable('rooms.rooms').set({ status: 'closed' }).where('room_id', '=', roomId).execute();
      expect(await readRoom(member!, roomId)).toMatchObject({ status: 'member', canPost: false });
      expect((await say(world, member!, roomId, discussionId, 'hello')).kind).toBe('refused');
      const outsider = await seedFriend(world.db, world.friends);
      expect(await readRoom(outsider, roomId)).toMatchObject({ status: 'unavailable' });
    });
  });

  describe('discussions and messages', () => {
    it('starts a plain discussion, lets members talk, and pages through history and changes', async () => {
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = await joined(world, roomId, 2);
      const discussionId = await startTopic(world, asha!, roomId, 'When does batching stop helping?');
      for (let index = 1; index <= 5; index++)
        unwrap(await say(world, index % 2 === 0 ? asha! : ravi!, roomId, discussionId, `message ${String(index)}`));

      const view = await readDiscussion(world, ravi!, roomId, discussionId);
      if (view.status !== 'ready') throw new Error('expected ready');
      expect(view.messages.map((message) => message.sequence)).toEqual([1, 2, 3, 4, 5]);
      expect(view.discussion.title).toBe('When does batching stop helping?');
      expect(view.content).toBeUndefined();

      const small = unwrap(
        await world.rooms.readDiscussion(ravi!.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId,
          limit: 2,
        }),
      );
      if (small.status !== 'ready' || small.history.kind !== 'more') throw new Error('expected more history');
      expect(small.messages.map((message) => message.sequence)).toEqual([4, 5]);
      const older = unwrap(
        await world.rooms.history(ravi!.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId,
          limit: 10,
          cursor: small.history.cursor,
        }),
      );
      if (older.status !== 'ready') throw new Error('expected a page');
      expect(older.messages.map((message) => message.sequence)).toEqual([1, 2, 3]);
      expect(older.continuation.kind).toBe('end');

      unwrap(await say(world, asha!, roomId, discussionId, 'one more'));
      const changes = unwrap(
        await world.rooms.changes(ravi!.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId,
          limit: 10,
          cursor: view.catchUpCursor,
        }),
      );
      if (changes.status !== 'ready') throw new Error('expected changes');
      expect(changes.changes.map((change) => change.message.sequence)).toEqual([6]);
      expect(changes.continuation.kind).toBe('caught_up');
    });

    it('treats a cursor of another discussion as stale and never substitutes a first page', async () => {
      const { roomId } = await seedRoom(world);
      const [asha] = await joined(world, roomId, 1);
      const first = await startTopic(world, asha!, roomId, 'First');
      const second = await startTopic(world, asha!, roomId, 'Second');
      const view = await readDiscussion(world, asha!, roomId, first);
      if (view.status !== 'ready') throw new Error('expected ready');
      const stale = unwrap(
        await world.rooms.changes(asha!.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId: second,
          limit: 10,
          cursor: view.catchUpCursor,
        }),
      );
      expect(stale.status).toBe('refresh_required');
    });

    it('retries a send safely: the same command is one message, another body under it is refused', async () => {
      const { roomId } = await seedRoom(world);
      const [asha] = await joined(world, roomId, 1);
      const discussionId = await startTopic(world, asha!, roomId);
      const commandId = randomUUID();
      const body = { kind: 'text', text: 'once' };
      const command = { version, commandId, roomId, discussionId, body };
      const first = unwrap(await world.rooms.send(asha!.authority, command));
      const second = unwrap(await world.rooms.send(asha!.authority, command));
      expect(second).toMatchObject({ replayed: true, messageId: first.messageId });
      const changed = await world.rooms.send(asha!.authority, {
        ...command,
        body: { kind: 'text', text: 'twice' },
      });
      expect(changed.kind === 'refused' ? changed.code : 'ok').toBe('command_key_reused');
      const view = await readDiscussion(world, asha!, roomId, discussionId);
      if (view.status !== 'ready') throw new Error('expected ready');
      expect(view.messages).toHaveLength(1);
    });

    it('starts a content thread from shared content and from a card in a discussion, and adds no evidence', async () => {
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = await joined(world, roomId, 2);
      const reel = await seedReel(world.db, { durationMs: 40_000, title: 'What one answer costs' });
      const before = await consumptionRows(world.db);

      const content = unwrap(
        await world.rooms.create(asha!.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          start: { kind: 'content', root: { assetId: reel.assetId, assetRevision: 1 } },
        }),
      );
      const rooted = await readDiscussion(world, ravi!, roomId, content.discussionId);
      if (rooted.status !== 'ready' || rooted.content === undefined) throw new Error('expected a content thread');
      expect(rooted.discussion.title).toBe('What one answer costs');
      expect(rooted.content.root).toMatchObject({ status: 'available', target: { assetId: reel.assetId } });
      expect(rooted.content.episodes).toMatchObject([{ assetId: reel.assetId, state: 'ready', visited: false }]);

      const talk = await startTopic(world, ravi!, roomId, 'Cards');
      const card = unwrap(
        await send(ravi!, roomId, talk, {
          kind: 'content',
          target: { assetId: reel.assetId, assetRevision: 1 },
          note: 'look',
        }),
      );
      const fromCard = unwrap(
        await world.rooms.create(asha!.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          start: { kind: 'message', discussionId: talk, messageId: card.messageId, title: 'This one' },
        }),
      );
      const thread = await readDiscussion(world, asha!, roomId, fromCard.discussionId);
      if (thread.status !== 'ready') throw new Error('expected ready');
      expect(thread.discussion.title).toBe('This one');
      expect(thread.content?.root).toMatchObject({ target: { assetId: reel.assetId } });
      // Starting a thread, sharing a card and talking about it are conversation, never consumption.
      expect(await consumptionRows(world.db)).toBe(before);
    });

    it('refuses a root that is not the current admitted revision', async () => {
      const { roomId } = await seedRoom(world);
      const [asha] = await joined(world, roomId, 1);
      const withdrawn = await seedContent(world.db, { title: 'Gone' });
      await withdraw(world.db, withdrawn.assetId);
      const refused = await world.rooms.create(asha!.authority, {
        version,
        commandId: randomUUID(),
        roomId,
        start: { kind: 'content', root: { assetId: withdrawn.assetId, assetRevision: 1 } },
      });
      expect(refused.kind).toBe('refused');
    });

    it('shares a Reel moment inside a content thread and opens it, and refuses a moment of other content', async () => {
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = await joined(world, roomId, 2);
      const reel = await seedReel(world.db, { durationMs: 40_000, title: 'Tokens' });
      const other = await seedReel(world.db, { durationMs: 40_000, title: 'Elsewhere' });
      const started = unwrap(
        await world.rooms.create(asha!.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          start: { kind: 'content', root: { assetId: reel.assetId, assetRevision: 1 } },
        }),
      );
      const moment = (target: string, startMs: number, endMs: number) => ({
        kind: 'snippet',
        target: { assetId: target, assetRevision: 1 },
        anchor: { kind: 'reel_range', startMs, endMs },
        note: 'this bit',
      });
      const sent = unwrap(await send(asha!, roomId, started.discussionId, moment(reel.assetId, 12_000, 24_000)));
      expect((await send(asha!, roomId, started.discussionId, moment(reel.assetId, 30_000, 50_000))).kind).toBe(
        'refused',
      );
      expect((await send(asha!, roomId, started.discussionId, moment(other.assetId, 1_000, 5_000))).kind).toBe(
        'refused',
      );
      const view = await readDiscussion(world, ravi!, roomId, started.discussionId);
      if (view.status !== 'ready') throw new Error('expected ready');
      expect(view.messages[0]).toMatchObject({
        body: { kind: 'snippet', snippet: { kind: 'reel_range', startMs: 12_000, endMs: 24_000 } },
      });
      const open = unwrap(
        await world.rooms.openSnippet(ravi!.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId: started.discussionId,
          messageId: sent.messageId,
        }),
      );
      expect(open).toMatchObject({ status: 'ready', anchor: { kind: 'reel_range', startMs: 12_000, endMs: 24_000 } });
      // A corrected Reel is never played at the old range.
      await addReelRevision(world.db, reel.assetId, 2, { durationMs: 40_000, title: 'Tokens v2' });
      const changed = unwrap(
        await world.rooms.openSnippet(ravi!.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId: started.discussionId,
          messageId: sent.messageId,
        }),
      );
      expect(changed.status).toBe('changed');
    });

    it('marks only the reader’s own visited episodes', async () => {
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = await joined(world, roomId, 2);
      const reel = await seedReel(world.db, { title: 'Visited' });
      const started = unwrap(
        await world.rooms.create(asha!.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          start: { kind: 'content', root: { assetId: reel.assetId, assetRevision: 1 } },
        }),
      );
      const { activateFor } = await import('../support/thread-fixtures.js');
      await activateFor(world.db, asha!, reel.assetId, 'reel');
      const episodes = async (person: Friend): Promise<DiscussionView> =>
        readDiscussion(world, person, roomId, started.discussionId);
      const ashaView = await episodes(asha!);
      const raviView = await episodes(ravi!);
      if (ashaView.status !== 'ready' || raviView.status !== 'ready') throw new Error('expected ready');
      expect(ashaView.content?.episodes[0]?.visited).toBe(true);
      expect(raviView.content?.episodes[0]?.visited).toBe(false);
    });
  });

  describe('pins and hidden messages', () => {
    it('lets only the maker pin, shows a pinned discussion first, and changes nobody’s universe', async () => {
      const maker = await seedFriend(world.db, world.friends);
      const friend = await seedFriend(world.db, world.friends);
      await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [friend] });
      unwrap(await joinRoom(world, friend, roomId));
      const quiet = await startTopic(world, friend, roomId, 'Quiet');
      const wanted = await startTopic(world, friend, roomId, 'Pin me');
      await startTopic(world, friend, roomId, 'Newest');
      const pin = (person: Friend, pinned: boolean) =>
        world.rooms.pin(person.authority, { version, commandId: randomUUID(), roomId, discussionId: wanted, pinned });
      const before = await consumptionRows(world.db);

      expect((await pin(friend, true)).kind).toBe('refused');
      unwrap(await pin(maker, true));
      const view = await readRoom(friend, roomId);
      if (view.status !== 'member') throw new Error('expected member');
      expect(view.discussions[0]).toMatchObject({ discussionId: wanted, pinned: true });
      // A person who is invited later reads the pin in the preview.
      const invitee = await seedFriend(world.db, world.friends);
      await befriend(world.friends, maker, invitee);
      unwrap(
        await world.rooms.invite(maker.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          friendPersonId: invitee.person.personId,
        }),
      );
      expect(await readRoom(invitee, roomId)).toMatchObject({ pinned: 'Pin me' });
      unwrap(await pin(maker, false));
      const after = await readRoom(friend, roomId);
      if (after.status !== 'member') throw new Error('expected member');
      expect(after.discussions.map((discussion) => discussion.discussionId)).toContain(quiet);
      expect(after.discussions.every((discussion) => !discussion.pinned)).toBe(true);
      expect(await consumptionRows(world.db)).toBe(before);
    });

    it('lets nobody in an engine room pin: the operator looks after it', async () => {
      const { roomId } = await seedRoom(world);
      const [member] = await joined(world, roomId, 1);
      const discussionId = await startTopic(world, member!, roomId);
      const pinned = await world.rooms.pin(member!.authority, {
        version,
        commandId: randomUUID(),
        roomId,
        discussionId,
        pinned: true,
      });
      expect(pinned.kind).toBe('refused');
    });

    it('shows a message the operator hid with its place kept, and to catch-up as removed', async () => {
      const { roomId } = await seedRoom(world);
      const [member, reader] = await joined(world, roomId, 2);
      const discussionId = await startTopic(world, member!, roomId);
      unwrap(await say(world, member!, roomId, discussionId, 'fine'));
      const bad = unwrap(await say(world, member!, roomId, discussionId, 'not fine'));
      const view = await readDiscussion(world, reader!, roomId, discussionId);
      if (view.status !== 'ready') throw new Error('expected ready');

      expect(await hideMessage(world, roomId, bad.messageId)).toBe('hidden');
      expect(await hideMessage(world, roomId, bad.messageId)).toBe('nothing_to_do');
      const changes = unwrap(
        await world.rooms.changes(reader!.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId,
          limit: 10,
          cursor: view.catchUpCursor,
        }),
      );
      if (changes.status !== 'ready') throw new Error('expected changes');
      expect(changes.changes).toMatchObject([
        { message: { status: 'removed', messageId: bad.messageId, sequence: 2 } },
      ]);
      const hidden = await readDiscussion(world, reader!, roomId, discussionId);
      if (hidden.status !== 'ready') throw new Error('expected ready');
      expect(hidden.messages.map((message) => message.status)).toEqual(['available', 'removed']);
      expect(JSON.stringify(hidden)).not.toContain('not fine');
    });
  });

  describe('isolation from friend threads', () => {
    it('never mixes a friend thread into a room, or a room discussion into a friend thread', async () => {
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = await joined(world, roomId, 2);
      await befriend(world.friends, asha!, ravi!);
      const reel = await seedReel(world.db, { title: 'Shared privately' });
      const privateThread = unwrap(
        await world.threads.create(asha!.authority, {
          version: 'content-thread.v1',
          commandId: randomUUID(),
          root: { assetId: reel.assetId, assetRevision: 1 },
          friendPersonIds: [ravi!.person.personId],
        }),
      );
      unwrap(
        await world.threads.send(asha!.authority, {
          version: 'content-thread.v1',
          commandId: randomUUID(),
          thread: privateThread.thread,
          body: { kind: 'text', text: 'PRIVATE-FRIEND-WORDS' },
        }),
      );

      const discussionId = await startTopic(world, asha!, roomId);
      unwrap(await say(world, asha!, roomId, discussionId, 'public room words'));
      // The friend thread's ID is nothing to the room, and a room discussion ID is nothing to the friend thread.
      const asDiscussion = await readDiscussion(world, ravi!, roomId, privateThread.thread.threadId);
      expect(asDiscussion.status).toBe('unavailable');
      const asThread = unwrap(
        await world.threads.read(asha!.authority, {
          version: 'content-thread.v1',
          readId: randomUUID(),
          thread: { threadId: discussionId, membershipId: randomUUID(), membershipRevision: 1 },
          limit: 10,
        }),
      );
      expect(asThread.status).toBe('unavailable');
      const room = await readRoom(ravi!, roomId);
      expect(JSON.stringify(room)).not.toContain('PRIVATE-FRIEND-WORDS');
      const view = await readDiscussion(world, ravi!, roomId, discussionId);
      expect(JSON.stringify(view)).not.toContain('PRIVATE-FRIEND-WORDS');
    });
  });
  describe('blocks between members', () => {
    it('collapses a blocked person’s words for the person who blocked them, and for no one else', async () => {
      const { roomId } = await seedRoom(world);
      const [asha, ravi, third] = (await joined(world, roomId, 3)) as [Friend, Friend, Friend];
      const discussionId = await startTopic(world, asha, roomId, 'A topic');
      unwrap(await say(world, asha, roomId, discussionId, 'words of Asha'));
      const first = await readDiscussion(world, asha, roomId, discussionId);
      if (first.status !== 'ready') throw new Error('expected ready');
      unwrap(await say(world, ravi, roomId, discussionId, 'BLOCKED-WORDS before'));
      expect(JSON.stringify(await readDiscussion(world, asha, roomId, discussionId))).toContain('BLOCKED-WORDS before');

      unwrap(await friendCommand(world.friends, asha, ravi, 'block'));
      unwrap(await say(world, ravi, roomId, discussionId, 'BLOCKED-WORDS after'));

      const blocker = await readDiscussion(world, asha, roomId, discussionId);
      if (blocker.status !== 'ready') throw new Error('expected ready');
      expect(blocker.messages.map((message) => message.status)).toEqual(['available', 'blocked', 'blocked']);
      expect(JSON.stringify(blocker)).not.toContain('BLOCKED-WORDS');
      expect(JSON.stringify(blocker)).not.toContain(ravi.person.handle);
      // Catch-up shows the same marker, never the words.
      const changes = unwrap(
        await world.rooms.changes(asha.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId,
          limit: 10,
          cursor: first.catchUpCursor,
        }),
      );
      if (changes.status !== 'ready') throw new Error('expected changes');
      expect(changes.changes.map((change) => change.message.status)).toEqual(['blocked', 'blocked']);
      expect(JSON.stringify(changes)).not.toContain('BLOCKED-WORDS');

      // The blocked person and everyone else read the room as before: nothing tells Ravi he was blocked.
      for (const reader of [ravi, third]) {
        const view = await readDiscussion(world, reader, roomId, discussionId);
        if (view.status !== 'ready') throw new Error('expected ready');
        expect(view.messages.map((message) => message.status)).toEqual(['available', 'available', 'available']);
      }
      // Unblocking restores the words: a block is a reader's choice, not a change to the room.
      unwrap(await friendCommand(world.friends, asha, ravi, 'unblock'));
      expect(JSON.stringify(await readDiscussion(world, asha, roomId, discussionId))).toContain('BLOCKED-WORDS after');
    });

    it('shows a message the operator hid as removed to everyone, a reader who blocked its author included', async () => {
      const { roomId } = await seedRoom(world);
      const [blocker, member] = (await joined(world, roomId, 2)) as [Friend, Friend];
      const discussionId = await startTopic(world, member, roomId, 'A topic');
      const said = unwrap(await say(world, member, roomId, discussionId, 'WORDS TO HIDE'));
      unwrap(await friendCommand(world.friends, blocker, member, 'block'));
      const asBlocker = await readDiscussion(world, blocker, roomId, discussionId);
      if (asBlocker.status !== 'ready') throw new Error('expected ready');
      expect(asBlocker.messages[0]).toMatchObject({ status: 'blocked' });
      expect(JSON.stringify(asBlocker)).not.toContain('WORDS TO HIDE');
      // A reader's block never carries words, and nobody is flagged: the marker is all there is.
      expect(JSON.stringify(asBlocker)).not.toContain('blockedByYou');

      expect(await hideMessage(world, roomId, said.messageId)).toBe('hidden');
      for (const reader of [blocker, member]) {
        const after = await readDiscussion(world, reader, roomId, discussionId);
        if (after.status !== 'ready') throw new Error('expected ready');
        expect(after.messages[0]).toMatchObject({ status: 'removed' });
      }
    });

    it('does not open a moment a blocked person shared', async () => {
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
      const reel = await seedReel(world.db, { durationMs: 40_000, title: 'Tokens' });
      const started = unwrap(
        await world.rooms.create(asha.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          start: { kind: 'content', root: { assetId: reel.assetId, assetRevision: 1 } },
        }),
      );
      const sent = unwrap(
        await send(ravi, roomId, started.discussionId, {
          kind: 'snippet',
          target: { assetId: reel.assetId, assetRevision: 1 },
          anchor: { kind: 'reel_range', startMs: 5_000, endMs: 15_000 },
        }),
      );
      const open = () =>
        world.rooms.openSnippet(asha.authority, {
          version,
          readId: randomUUID(),
          roomId,
          discussionId: started.discussionId,
          messageId: sent.messageId,
        });
      expect(unwrap(await open())).toMatchObject({ status: 'ready' });
      unwrap(await friendCommand(world.friends, asha, ravi, 'block'));
      expect(unwrap(await open())).toMatchObject({ status: 'unavailable' });
    });
  });
});
