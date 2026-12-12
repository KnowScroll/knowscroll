/**
 * Private rooms (#963, Rooms v6 PR 5a) over real PostgreSQL: a person makes a room for friends, invites them, looks after it, and
 * it never has an AI. Rooms are a rule set by kind: what a private room allows comes from its kind, not from a stored rule. Evidence
 * label: CI fixture accounts, the real use cases and the real database, no model.
 *
 * What is proved here: making a room and its limits (five rooms, a deleted one frees a place, a room that does not fit), who may
 * invite, what only the maker may do, how the maker's role passes on and how an emptied room is deleted, that a deleted room is a
 * room that does not exist, that no resident job, ask, mention, find, memory or AI menu is made for a private room, that no private
 * room is on a map, and that a person who joins an invited room tells the members who asked to hear of it.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RoomView } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  ask,
  joinRoom,
  makePrivateRoom,
  makePrivateRoomInput,
  memberView,
  roomWorld,
  sampleLook,
  say,
  seedRoom,
  setPreferences,
  startTopic,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { feedHeartbeat, libraryScroll, never } from '../support/rooms-feed.js';
import { befriend, friendCommand, seedFriend, type Friend } from '../support/talk.js';
import { seedPerson } from '../support/fixtures.js';
import { seedAuthoredGeography } from '../support/visit-world.js';

const version = 'rooms.v1' as const;

describe('private rooms (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let resident: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_private');
    world = await roomWorld(
      database,
      { now: new Date('2026-12-12T08:00:00Z') },
      { privateRooms: { maxMembers: 4, perMaker: 5 } },
    );
    // A world where residents are on: a private room must queue nothing even there.
    resident = await roomWorld(database, { now: new Date('2026-12-12T08:00:00Z') }, { residentsEnabled: true });
  });
  afterAll(async () => {
    await resident.close();
    await world.close();
    await database.drop();
  });

  const person = () => seedFriend(world.db, world.friends);
  const friendsOf = async (maker: Friend, count: number) => {
    const friends: Friend[] = [];
    for (let index = 0; index < count; index++) {
      const friend = await person();
      await befriend(world.friends, maker, friend);
      friends.push(friend);
    }
    return friends;
  };
  const read = async (who: Friend, roomId: string, on: RoomWorld = world): Promise<RoomView> =>
    unwrap(await on.rooms.read(who.authority, { version, readId: randomUUID(), roomId }));
  const rowOf = (roomId: string) =>
    world.db.selectFrom('rooms.rooms').selectAll().where('room_id', '=', roomId).executeTakeFirstOrThrow();
  const leave = (who: Friend, roomId: string) =>
    world.rooms.leave(who.authority, { version, commandId: randomUUID(), roomId });
  const invite = (who: Friend, roomId: string, friend: Friend) =>
    world.rooms.invite(who.authority, {
      version,
      commandId: randomUUID(),
      roomId,
      friendPersonId: friend.person.personId,
    });
  const joinWith = async (who: Friend, roomId: string) => unwrap(await joinRoom(world, who, roomId));
  const listed = async (who: Friend) =>
    unwrap(await world.rooms.list(who.authority, { version, readId: randomUUID() })).items;

  describe('making a room', () => {
    it('makes a private room of any name with a look from the kit, with its maker the first member and no topic', async () => {
      const maker = await person();
      const [friend] = await friendsOf(maker, 1);
      const roomId = await makePrivateRoom(world, maker, { name: '  Sunday gang 🎲  ', friends: [friend!] });
      const row = await rowOf(roomId);
      expect(row).toMatchObject({
        kind: 'private',
        name: 'Sunday gang 🎲',
        status: 'open',
        maker_account_id: maker.accountId,
      });
      expect(row.topic_kind).toBeNull();
      expect(row.topic_id).toBeNull();
      const view = await memberView(world, maker, roomId);
      expect(view).toMatchObject({
        role: 'member',
        room: { kind: 'private', name: 'Sunday gang 🎲', joinRule: 'invite_only', status: 'open' },
        you: { isMaker: true, aiLevel: 'off' },
        maker: { personId: maker.person.personId },
        invitesOpen: true,
        memberTotal: 1,
        inhabitants: [],
        hasModerator: false,
      });
      expect(view.room.topic).toBeUndefined();
      expect(view.room.identity?.kit.palette).toEqual(sampleLook.palette);
      expect(view.general.title).toBe('General');
      // The friend is invited and shown the room as one they may join; nobody was joined.
      expect(await listed(friend!)).toMatchObject([{ standing: 'invited', room: { roomId, kind: 'private' } }]);
      expect(await read(friend!, roomId)).toMatchObject({
        status: 'preview',
        invited: true,
        join: { allowed: true },
        maker: { personId: maker.person.personId },
      });
    });

    it('refuses a name with nothing in it, a palette that does not read and a friend the maker does not have', async () => {
      const maker = await person();
      const stranger = await person();
      const refusal = async (input: object) => {
        const result = await world.rooms.createPrivateRoom(maker.authority, input);
        return result.kind === 'refused' ? result.code : 'made';
      };
      const valid = makePrivateRoomInput();
      expect(await refusal({ ...valid, name: '   ' })).toBe('invalid_input');
      expect(
        await refusal({ ...valid, look: { ...sampleLook, palette: { ground: 'cream', accent: 'sun', ink: 'paper' } } }),
      ).toBe('invalid_input');
      expect(await refusal({ ...valid, friendPersonIds: [stranger.person.personId] })).toBe('unavailable');
      expect(await refusal({ ...valid, friendPersonIds: [randomUUID()] })).toBe('unavailable');
      expect(await refusal({ ...valid, topic: { kind: 'system', id: 'physics' } })).toBe('invalid_input');
      expect(await listed(maker)).toEqual([]);
    });

    it('needs a sharing profile, which members show by', async () => {
      const unnamed = await seedPerson(world.db);
      expect(await world.rooms.createPrivateRoom(unnamed.authority, makePrivateRoomInput())).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
    });

    it('answers the same command again with the same room and says so, and refuses it with another body', async () => {
      const maker = await person();
      const input = makePrivateRoomInput();
      const first = unwrap(await world.rooms.createPrivateRoom(maker.authority, input));
      const again = unwrap(await world.rooms.createPrivateRoom(maker.authority, input));
      expect(again).toMatchObject({ roomId: first.roomId, replayed: true });
      expect(await listed(maker)).toHaveLength(1);
      const changed = await world.rooms.createPrivateRoom(maker.authority, { ...input, name: 'Another name' });
      expect(changed).toEqual({ kind: 'refused', code: 'command_key_reused' });
    });

    it('holds a person to five rooms, and a deleted one frees a place', async () => {
      const maker = await person();
      const made: string[] = [];
      for (let index = 0; index < 5; index++)
        made.push(await makePrivateRoom(world, maker, { name: `Room ${String(index)}` }));
      expect(await world.rooms.createPrivateRoom(maker.authority, makePrivateRoomInput())).toEqual({
        kind: 'refused',
        code: 'limit_reached',
      });
      // Nothing of the refused room is left behind.
      expect(await listed(maker)).toHaveLength(5);
      unwrap(await leave(maker, made[0]!));
      expect((await rowOf(made[0]!)).status).toBe('deleted');
      await makePrivateRoom(world, maker, { name: 'The sixth, after one went' });
      expect(await listed(maker)).toHaveLength(5);
    });

    it('takes the maker and the friends together up to the most a room holds, and no more', async () => {
      const maker = await person();
      const friends = await friendsOf(maker, 4);
      // The world allows four people in a room: the maker and three friends.
      expect(await world.rooms.createPrivateRoom(maker.authority, makePrivateRoomInput({ friends }))).toEqual({
        kind: 'refused',
        code: 'invalid_input',
      });
      const roomId = await makePrivateRoom(world, maker, { friends: friends.slice(0, 3) });
      for (const friend of friends.slice(0, 3)) await joinWith(friend, roomId);
      expect((await memberView(world, maker, roomId)).memberTotal).toBe(4);
      // A fourth friend invited later finds the room full, and is told so.
      expect(unwrap(await invite(maker, roomId, friends[3]!))).toMatchObject({ operation: 'room.invite' });
      expect(await read(friends[3]!, roomId)).toMatchObject({
        status: 'preview',
        join: { allowed: false, reason: 'full' },
      });
      expect((await joinRoom(world, friends[3]!, roomId)).kind).toBe('refused');
      // One leaves, and there is a place.
      unwrap(await leave(friends[0]!, roomId));
      expect(await read(friends[3]!, roomId)).toMatchObject({ join: { allowed: true } });
    });
  });

  describe('who sees a private room', () => {
    it('is a room that does not exist for anyone who was not invited, or who was removed', async () => {
      const maker = await person();
      const [invited, outsider] = await friendsOf(maker, 2);
      const roomId = await makePrivateRoom(world, maker, { friends: [invited!] });
      expect(await read(outsider!, roomId)).toMatchObject({ status: 'unavailable' });
      expect((await joinRoom(world, outsider!, roomId)).kind).toBe('refused');
      await joinWith(invited!, roomId);
      unwrap(
        await world.rooms.removeMember(maker.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          personId: invited!.person.personId,
        }),
      );
      expect(await read(invited!, roomId)).toMatchObject({ status: 'unavailable' });
      expect(await listed(invited!)).toEqual([]);
      // A removed person cannot be invited back in by anyone.
      expect((await invite(maker, roomId, invited!)).kind).toBe('refused');
      expect((await joinRoom(world, invited!, roomId)).kind).toBe('refused');
    });

    it('is never on anyone’s map, not even a member’s, and is in no count or list but its members’ own', async () => {
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      await seedAuthoredGeography(world.db, maker);
      const stations = unwrap(await world.rooms.stations(maker.authority, { version, readId: randomUUID() }));
      expect(stations.stations.map((station) => station.room.roomId)).not.toContain(roomId);
      expect(stations.stations.every((station) => station.room.kind !== 'private')).toBe(true);
      const outsider = await person();
      expect(await listed(outsider)).toEqual([]);
    });
  });

  describe('inviting friends', () => {
    it('lets any member invite while invites are on, and only the maker once the maker turns them off', async () => {
      const maker = await person();
      const [member, invitee, other] = await friendsOf(maker, 3);
      await befriend(world.friends, member!, invitee!);
      await befriend(world.friends, member!, other!);
      const roomId = await makePrivateRoom(world, maker, { friends: [member!] });
      await joinWith(member!, roomId);
      unwrap(await invite(member!, roomId, invitee!));
      const setOpen = (who: Friend, open: boolean) =>
        world.rooms.setInvitesOpen(who.authority, { version, commandId: randomUUID(), roomId, open });
      expect((await setOpen(member!, false)).kind).toBe('refused');
      unwrap(await setOpen(maker, false));
      expect(await memberView(world, member!, roomId)).toMatchObject({ invitesOpen: false });
      expect((await invite(member!, roomId, other!)).kind).toBe('refused');
      // The maker may still invite, and may turn invitations on again.
      unwrap(await setOpen(maker, true));
      unwrap(await invite(member!, roomId, other!));
      // The same value again is accepted.
      unwrap(await setOpen(maker, true));
    });

    it('refuses an invitation to a person who is not the inviter’s friend, and to a room of another kind', async () => {
      const maker = await person();
      const stranger = await person();
      const roomId = await makePrivateRoom(world, maker);
      expect((await invite(maker, roomId, stranger)).kind).toBe('refused');
      // A library room takes no invitations: anyone may join it.
      const library = await seedRoom(world);
      const [friend] = await friendsOf(maker, 1);
      await joinWith(maker, library.roomId);
      expect((await invite(maker, library.roomId, friend!)).kind).toBe('refused');
    });
  });

  describe('what only the maker does', () => {
    it('renames the room, changes its look and refuses everyone else, a palette that does not read and a person who is not in it', async () => {
      const maker = await person();
      const [member, outsider] = await friendsOf(maker, 2);
      const roomId = await makePrivateRoom(world, maker, { friends: [member!] });
      await joinWith(member!, roomId);
      const rename = (who: Friend, name: string) =>
        world.rooms.renameRoom(who.authority, { version, commandId: randomUUID(), roomId, name });
      const look = (who: Friend, palette: { ground: string; accent: string; ink: string }) =>
        world.rooms.setRoomLook(who.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          look: { ...sampleLook, palette },
        });
      unwrap(await rename(maker, '  Monday gang '));
      expect((await memberView(world, member!, roomId)).room.name).toBe('Monday gang');
      expect((await rename(member!, 'Mine now')).kind).toBe('refused');
      expect((await rename(outsider!, 'Mine now')).kind).toBe('refused');
      expect(await rename(maker, '')).toEqual({ kind: 'refused', code: 'invalid_input' });
      unwrap(await look(maker, { ground: 'forest', accent: 'mint', ink: 'paper' }));
      expect((await memberView(world, member!, roomId)).room.identity?.kit.palette.ground).toBe('forest');
      expect((await look(member!, { ground: 'plum', accent: 'lilac', ink: 'cream' })).kind).toBe('refused');
      expect(await look(maker, { ground: 'cream', accent: 'sun', ink: 'paper' })).toEqual({
        kind: 'refused',
        code: 'invalid_input',
      });
      expect((await memberView(world, maker, roomId)).room.identity?.kit.palette.ground).toBe('forest');
    });

    it('removes a member, who cannot come back, and never the maker themselves', async () => {
      const maker = await person();
      const [member, other] = await friendsOf(maker, 2);
      const roomId = await makePrivateRoom(world, maker, { friends: [member!, other!] });
      await joinWith(member!, roomId);
      await joinWith(other!, roomId);
      const remove = (who: Friend, target: Friend) =>
        world.rooms.removeMember(who.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          personId: target.person.personId,
        });
      expect((await remove(member!, other!)).kind).toBe('refused');
      expect((await remove(maker, maker)).kind).toBe('refused');
      unwrap(await remove(maker, member!));
      expect((await memberView(world, maker, roomId)).memberTotal).toBe(2);
      expect((await joinRoom(world, member!, roomId)).kind).toBe('refused');
      // A person who is not a member cannot be removed.
      expect((await remove(maker, member!)).kind).toBe('refused');
    });

    it('lets the maker pin and unpin a topic, and shows the pin to every member, who cannot pin', async () => {
      const maker = await person();
      const [member] = await friendsOf(maker, 1);
      const roomId = await makePrivateRoom(world, maker, { friends: [member!] });
      await joinWith(member!, roomId);
      const topicId = await startTopic(world, member!, roomId, 'A thing to keep at the top');
      const pin = (who: Friend, discussionId: string, pinned: boolean) =>
        world.rooms.pin(who.authority, { version, commandId: randomUUID(), roomId, discussionId, pinned });
      const pinnedFor = async (who: Friend) =>
        (await memberView(world, who, roomId)).discussions
          .filter((item) => item.pinned)
          .map((item) => item.discussionId);
      expect((await pin(member!, topicId, true)).kind).toBe('refused');
      expect(await pinnedFor(maker)).toEqual([]);
      unwrap(await pin(maker, topicId, true));
      expect(await pinnedFor(member!)).toEqual([topicId]);
      expect((await pin(member!, topicId, false)).kind).toBe('refused');
      expect(await pinnedFor(member!)).toEqual([topicId]);
      unwrap(await pin(maker, topicId, false));
      expect(await pinnedFor(member!)).toEqual([]);
      // General is where everyone lands: it is never pinned, not even by the maker.
      const general = (await memberView(world, maker, roomId)).general.discussionId;
      expect((await pin(maker, general, true)).kind).toBe('refused');
    });

    it('does not let a moderator’s command do what only the maker may, and has no moderator at all', async () => {
      const maker = await person();
      const [member] = await friendsOf(maker, 1);
      const roomId = await makePrivateRoom(world, maker, { friends: [member!] });
      await joinWith(member!, roomId);
      for (const who of [maker, member!])
        expect(
          (
            await world.rooms.moderate(who.authority, {
              version,
              commandId: randomUUID(),
              roomId,
              action: { kind: 'pause' },
            })
          ).kind,
        ).toBe('refused');
      expect((await memberView(world, maker, roomId)).hasModerator).toBe(false);
    });
  });

  describe('when people leave', () => {
    it('passes the maker’s role to the member who joined earliest when the maker leaves', async () => {
      const maker = await person();
      const [first, second] = await friendsOf(maker, 2);
      const roomId = await makePrivateRoom(world, maker, { friends: [first!, second!] });
      world.clock.now = new Date('2026-12-12T09:00:00Z');
      await joinWith(second!, roomId);
      world.clock.now = new Date('2026-12-12T09:05:00Z');
      await joinWith(first!, roomId);
      unwrap(await leave(maker, roomId));
      expect((await rowOf(roomId)).maker_account_id).toBe(second!.accountId);
      expect(await memberView(world, second!, roomId)).toMatchObject({
        you: { isMaker: true },
        maker: { personId: second!.person.personId },
      });
      expect((await memberView(world, first!, roomId)).you.isMaker).toBeUndefined();
      // The new maker looks after the room, and the old one cannot.
      expect(
        (
          await world.rooms.renameRoom(second!.authority, {
            version,
            commandId: randomUUID(),
            roomId,
            name: 'Taken over',
          })
        ).kind,
      ).toBe('ok');
      expect((await read(maker, roomId)).status).not.toBe('member');
    });

    it('deletes the room when the last member leaves, and it is then a room that does not exist', async () => {
      const maker = await person();
      const [friend] = await friendsOf(maker, 1);
      const roomId = await makePrivateRoom(world, maker, { friends: [friend!] });
      await joinWith(friend!, roomId);
      const discussionId = (await memberView(world, maker, roomId)).general.discussionId;
      unwrap(await leave(maker, roomId));
      expect((await rowOf(roomId)).status).toBe('open');
      unwrap(await leave(friend!, roomId));
      expect(await rowOf(roomId)).toMatchObject({ status: 'deleted' });
      // Nobody can read, list, join, invite or say anything in it, and an invitation to it is gone.
      for (const who of [maker, friend!]) {
        expect((await read(who, roomId)).status).toBe('unavailable');
        expect(await listed(who)).toEqual([]);
        expect((await joinRoom(world, who, roomId)).kind).toBe('refused');
        expect((await say(world, who, roomId, discussionId, 'anyone?')).kind).toBe('refused');
        expect((await invite(who, roomId, maker)).kind).toBe('refused');
        expect((await leave(who, roomId)).kind).toBe('refused');
      }
    });
  });

  describe('having no AI', () => {
    /** A private room in the world where residents are on, with two members talking. */
    async function talkingRoom() {
      const maker = await seedFriend(resident.db, resident.friends);
      const friend = await seedFriend(resident.db, resident.friends);
      await befriend(resident.friends, maker, friend);
      const roomId = unwrap(
        await resident.rooms.createPrivateRoom(maker.authority, makePrivateRoomInput({ friends: [friend] })),
      ).roomId;
      unwrap(await joinRoom(resident, friend, roomId));
      const discussionId = (await memberView(resident, maker, roomId)).general.discussionId;
      return { maker, friend, roomId, discussionId };
    }

    it('schedules no resident check for a message that reads as a question, and reads an @Name as plain words', async () => {
      const room = await talkingRoom();
      const before = resident.castChecks.length;
      unwrap(await say(resident, room.maker, room.roomId, room.discussionId, 'Why do we have seasons at all?'));
      const sent = unwrap(
        await say(resident, room.friend, room.roomId, room.discussionId, '@Nova can you explain that?'),
      );
      expect(resident.castChecks).toHaveLength(before);
      expect(resident.queued.filter((job) => job.universeId === room.maker.universeId)).toEqual([]);
      const discussion = unwrap(
        await resident.rooms.readDiscussion(room.maker.authority, {
          version,
          readId: randomUUID(),
          roomId: room.roomId,
          discussionId: room.discussionId,
          limit: 50,
        }),
      );
      if (discussion.status !== 'ready') throw new Error('the discussion should be readable');
      const message = discussion.messages.find(
        (entry) => entry.status === 'available' && entry.messageId === sent.messageId,
      );
      expect(message).toMatchObject({ body: { kind: 'text', text: '@Nova can you explain that?' } });
      expect(message).not.toHaveProperty('mentions');
      expect(
        await resident.db.selectFrom('rooms.ai_turns').select('turn_id').where('room_id', '=', room.roomId).execute(),
      ).toEqual([]);
    });

    it('refuses to ask a resident, and has no resident, no welcome, no "while you were away" and no limits to show', async () => {
      const room = await talkingRoom();
      expect((await ask(resident, room.maker, room.roomId, room.discussionId, 'explainer')).kind).toBe('refused');
      expect((await ask(resident, room.friend, room.roomId, room.discussionId, 'skeptic')).kind).toBe('refused');
      const view = await memberView(resident, room.maker, room.roomId);
      expect(view.inhabitants).toEqual([]);
      expect(view).not.toHaveProperty('limits');
      expect(view).not.toHaveProperty('welcome');
      expect(view).not.toHaveProperty('away');
      expect(
        unwrap(
          await resident.rooms.members(room.maker.authority, { version, readId: randomUUID(), roomId: room.roomId }),
        ),
      ).toMatchObject({
        residents: [],
      });
      const feed = unwrap(
        await resident.rooms.feed(room.maker.authority, { version, readId: randomUUID(), roomId: room.roomId }),
      );
      expect(feed).toMatchObject({ status: 'ready', residents: [], profiles: [], memory: { state: 'none' } });
      expect(
        await resident.db
          .selectFrom('rooms.room_cast')
          .select('resident_id')
          .where('room_id', '=', room.roomId)
          .execute(),
      ).toEqual([]);
    });

    it('is not looked at by the residents’ heartbeat, however much the library has, and an operator cannot name it', async () => {
      await libraryScroll(world.db, 'A Scroll a room might be told about');
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      unwrap(await setPreferences(world, maker, roomId, { aiLevel: 'lively' }));
      const { heartbeat, model } = feedHeartbeat(world);
      const looks = await heartbeat.lookAtAll({ signal: never });
      expect(looks.map((look) => look.room)).not.toContain((await rowOf(roomId)).slug);
      expect(await heartbeat.roomBySlug((await rowOf(roomId)).slug)).toBeUndefined();
      expect(model.calls.every((call) => !JSON.stringify(call).includes(roomId))).toBe(true);
      expect(
        await world.db.selectFrom('rooms.ai_turns').select('turn_id').where('room_id', '=', roomId).execute(),
      ).toEqual([]);
    });
  });

  describe('a person who comes in', () => {
    it('leaves a notice for each member who asked to hear everything, and for nobody else', async () => {
      const maker = await person();
      const [listener, quiet, newcomer] = await friendsOf(maker, 3);
      const roomId = await makePrivateRoom(world, maker, { friends: [listener!, quiet!, newcomer!] });
      await joinWith(listener!, roomId);
      await joinWith(quiet!, roomId);
      unwrap(await setPreferences(world, listener!, roomId, { notify: 'all' }));
      unwrap(await setPreferences(world, maker, roomId, { notify: 'off' }));
      world.clock.now = new Date(world.clock.now.getTime() + 60_000);
      await joinWith(newcomer!, roomId);
      const notices = await world.db
        .selectFrom('notices.notices')
        .select(['account_id', 'kind', 'actor_account_id', 'room_id'])
        .where('room_id', '=', roomId)
        .execute();
      expect(notices).toEqual([
        {
          account_id: listener!.accountId,
          kind: 'member_joined',
          actor_account_id: newcomer!.accountId,
          room_id: roomId,
        },
      ]);
    });

    it('leaves no notice for a member who blocked them, so they cannot tell', async () => {
      const maker = await person();
      const [blocker, newcomer] = await friendsOf(maker, 2);
      const roomId = await makePrivateRoom(world, maker, { friends: [blocker!, newcomer!] });
      await joinWith(blocker!, roomId);
      unwrap(await setPreferences(world, blocker!, roomId, { notify: 'all' }));
      await befriend(world.friends, blocker!, newcomer!);
      unwrap(await friendCommand(world.friends, blocker!, newcomer!, 'block'));
      world.clock.now = new Date(world.clock.now.getTime() + 60_000);
      await joinWith(newcomer!, roomId);
      expect(
        await world.db
          .selectFrom('notices.notices')
          .select('notice_id')
          .where('account_id', '=', blocker!.accountId)
          .execute(),
      ).toEqual([]);
    });
  });

  it('keeps the six old rooms as library rooms with the rules they had', async () => {
    const library = await seedRoom(world);
    expect(await rowOf(library.roomId)).toMatchObject({ kind: 'library', maker_account_id: null });
    const [first] = await (async () => {
      const people = [await person()];
      await joinWith(people[0]!, library.roomId);
      return people;
    })();
    const view = await memberView(world, first!, library.roomId);
    expect(view).toMatchObject({ room: { kind: 'library', joinRule: 'open' }, you: { aiLevel: 'lively' } });
    expect(view.room.topic).toBeDefined();
    expect(view.limits).toBeDefined();
    expect(view.maker).toBeUndefined();
    expect(view.invitesOpen).toBeUndefined();
    await startTopic(world, first!, library.roomId);
  });
});
