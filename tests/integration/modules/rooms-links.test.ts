/**
 * Invite links of private rooms (#963, Rooms v6 PR 5b) over real PostgreSQL: a member makes a link, a person who holds it reads what it
 * shows and joins by it, and joining sends the person who made the link a friend request when nothing stands between them. Evidence
 * label: CI fixture accounts, the real use cases and the real database, no model.
 *
 * What is proved here: the secret is shown once and only its hash is stored; one active link for each member of a room, and a new one ends that member's old one; who may
 * make a link and who takes which back (the maker every link, a member their own); that every link that cannot be used reads the same to a stranger; that a person who holds a real link is
 * told exactly why it did not work (ended, taken back, room full) and never why they were kept out (a block, a removal, a room that is
 * gone); a block never shows through a different answer; joining twice and joining by one's own link change nothing; the friend
 * request is made only when the two are not friends, nothing is pending either way and neither blocked the other, and never accepts
 * anything; and the notice to members who asked to hear of it.
 */
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { JoinRoomByLinkResult } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  joinRoom,
  makePrivateRoom,
  memberView,
  roomWorld,
  sampleLook,
  seedRoom,
  setPreferences,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { befriend, friendCommand, seedFriend, type Friend } from '../support/talk.js';
import { seedPerson } from '../support/fixtures.js';

const version = 'rooms.v1' as const;
const DAY_MS = 24 * 60 * 60 * 1000;

describe('private room invite links (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_links');
    // A room holds four people here, so "full" is quick to reach.
    world = await roomWorld(
      database,
      { now: new Date('2026-12-12T08:00:00Z') },
      { privateRooms: { maxMembers: 4, perMaker: 5 } },
    );
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const person = () => seedFriend(world.db, world.friends);
  const advance = (ms: number) => {
    world.clock.now = new Date(world.clock.now.getTime() + ms);
  };
  const createLink = (who: Friend, roomId: string, commandId: string = randomUUID()) =>
    world.rooms.createRoomLink(who.authority, { version, commandId, roomId });
  /** A member makes a link and the secret comes back. */
  const linkFor = async (who: Friend, roomId: string): Promise<string> => {
    const made = unwrap(await createLink(who, roomId));
    if (made.delivery.status !== 'available') throw new Error('the first answer must carry the secret');
    return made.delivery.token;
  };
  const revokeLink = (who: Friend, roomId: string) =>
    world.rooms.revokeRoomLink(who.authority, { version, commandId: randomUUID(), roomId });
  const resolve = async (who: Friend, token: string) =>
    unwrap(await world.rooms.resolveRoomLink(who.authority, { version, readId: randomUUID(), token }));
  const joinByLink = (who: Friend, token: string, commandId: string = randomUUID()) =>
    world.rooms.joinRoomByLink(who.authority, { version, commandId, token });
  const joinedBy = async (who: Friend, token: string): Promise<JoinRoomByLinkResult> =>
    unwrap(await joinByLink(who, token));
  const unavailable = (who: Friend) =>
    ({
      version,
      scope: { accountId: who.accountId, privacyEpoch: who.authority.privacyEpoch },
      status: 'unavailable',
    }) as const;
  /** The answer to a read with the read's own ID taken out, so two answers can be compared. */
  const withoutReadId = ({ readId: _readId, ...rest }: { readonly readId: string }) => rest;
  const pairState = async (a: Friend, b: Friend) => {
    const result = await world.friends.readPair(a.authority, {
      version: 'sharing.v1',
      peerPersonId: b.person.personId,
    });
    if (result.kind !== 'ok' || result.value.status !== 'available') throw new Error('CI pair');
    return result.value.pair.state;
  };
  const memberTotal = async (who: Friend, roomId: string) => (await memberView(world, who, roomId)).memberTotal;
  const isMember = async (who: Friend, roomId: string) => {
    const row = await world.db
      .selectFrom('rooms.members')
      .select('ended_at')
      .where('room_id', '=', roomId)
      .where('account_id', '=', who.accountId)
      .executeTakeFirst();
    return row !== undefined && row.ended_at === null;
  };
  const linkRows = (roomId: string) =>
    world.db.selectFrom('rooms.invite_links').selectAll().where('room_id', '=', roomId).orderBy('created_at').execute();
  const sha256 = (token: string) => createHash('sha256').update(token).digest();

  describe('making a link', () => {
    it('gives the secret once, stores only its hash, and lasts seven days', async () => {
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      const commandId = randomUUID();
      const made = unwrap(await createLink(maker, roomId, commandId));
      if (made.delivery.status !== 'available') throw new Error('secret');
      const token = made.delivery.token;
      expect(token).toMatch(/^ksri_[A-Za-z0-9_-]{43}$/);
      expect(made.acceptance).toMatchObject({
        operation: 'room.link-create',
        roomId,
        replayed: false,
        expiresAt: new Date(world.clock.now.getTime() + 7 * DAY_MS).toISOString(),
      });
      const [row, ...others] = await linkRows(roomId);
      expect(others).toEqual([]);
      expect(row).toMatchObject({
        link_id: made.acceptance.linkId,
        created_by_account_id: maker.accountId,
        revoked_at: null,
      });
      expect(row!.token_hash.equals(sha256(token))).toBe(true);
      // The secret is in no row of the table and in no receipt.
      expect(JSON.stringify(row)).not.toContain(token);
      const receipts = await world.db
        .selectFrom('receipts.shared_commands')
        .select('outcome')
        .where('scope_id', '=', roomId)
        .execute();
      expect(JSON.stringify(receipts)).not.toContain(token);
      // The same command again: the same link, no second copy of the secret.
      const again = unwrap(await createLink(maker, roomId, commandId));
      expect(again.acceptance).toMatchObject({ replayed: true, linkId: made.acceptance.linkId });
      expect(again.delivery).toEqual({ status: 'unavailable' });
      expect(await linkRows(roomId)).toHaveLength(1);
    });

    it('ends a member’s own old link when they make a new one, so there is one active link for each member', async () => {
      const maker = await person();
      const [friend] = [await person()];
      await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker);
      const first = await linkFor(maker, roomId);
      const second = await linkFor(maker, roomId);
      expect(first).not.toBe(second);
      const rows = await linkRows(roomId);
      expect(rows.filter((row) => row.revoked_at === null)).toHaveLength(1);
      expect(rows).toHaveLength(2);
      expect(await joinedBy(friend, first)).toMatchObject({ outcome: 'refused', reason: 'link_revoked' });
      expect(await resolve(friend, first)).toMatchObject({ status: 'unavailable' });
      expect(await resolve(friend, second)).toMatchObject({ status: 'available' });
      expect(await joinedBy(friend, second)).toMatchObject({ outcome: 'accepted', joined: true });
    });

    it('lets each member hold a link of their own: a member making one leaves the maker’s link alone', async () => {
      const maker = await person();
      const [member, guest] = [await person(), await person()];
      await befriend(world.friends, maker, member);
      const roomId = await makePrivateRoom(world, maker, { friends: [member] });
      unwrap(await joinRoom(world, member, roomId));
      const byMaker = await linkFor(maker, roomId);
      const byMember = await linkFor(member, roomId);
      const rows = await linkRows(roomId);
      expect(rows.filter((row) => row.revoked_at === null)).toHaveLength(2);
      expect(await resolve(guest, byMaker)).toMatchObject({ status: 'available' });
      expect(await resolve(guest, byMember)).toMatchObject({ status: 'available' });
      // The member making a second link ends only their first.
      const again = await linkFor(member, roomId);
      expect(await resolve(guest, byMember)).toMatchObject({ status: 'unavailable' });
      expect(await resolve(guest, again)).toMatchObject({ status: 'available' });
      expect(await resolve(guest, byMaker)).toMatchObject({ status: 'available' });
      expect((await linkRows(roomId)).filter((row) => row.revoked_at === null)).toHaveLength(2);
    });

    it('lets any member make one while invites are on, and only the maker once they are off', async () => {
      const maker = await person();
      const [member] = [await person()];
      await befriend(world.friends, maker, member);
      const roomId = await makePrivateRoom(world, maker, { friends: [member] });
      unwrap(await joinRoom(world, member, roomId));
      expect(typeof (await linkFor(member, roomId))).toBe('string');
      unwrap(
        await world.rooms.setInvitesOpen(maker.authority, { version, commandId: randomUUID(), roomId, open: false }),
      );
      expect(await createLink(member, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(typeof (await linkFor(maker, roomId))).toBe('string');
    });

    it('refuses a person who is not in the room, a room of another kind and a room that is gone, all as unavailable', async () => {
      const maker = await person();
      const outsider = await person();
      const roomId = await makePrivateRoom(world, maker);
      expect(await createLink(outsider, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      const library = await seedRoom(world);
      unwrap(await joinRoom(world, maker, library.roomId));
      expect(await createLink(maker, library.roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await createLink(maker, randomUUID())).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(
        await world.rooms.createRoomLink(maker.authority, { version, commandId: randomUUID(), roomId, extra: 1 }),
      ).toEqual({ kind: 'refused', code: 'invalid_input' });
    });

    it('is refused when the room has been deleted', async () => {
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      unwrap(await world.rooms.deleteRoom(maker.authority, { version, commandId: randomUUID(), roomId }));
      expect(await createLink(maker, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
    });
  });

  describe('taking a link back', () => {
    it('lets the maker of the room, and the member who made the link, and nobody else', async () => {
      const maker = await person();
      const [one, two] = [await person(), await person()];
      for (const friend of [one, two]) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [one, two] });
      unwrap(await joinRoom(world, one, roomId));
      unwrap(await joinRoom(world, two, roomId));
      const first = await linkFor(one, roomId);
      // A member who made no link has none to take back, and may not take back another's.
      expect(await revokeLink(two, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await resolve(maker, first)).toMatchObject({ status: 'available' });
      // The member who made it does.
      expect(unwrap(await revokeLink(one, roomId))).toMatchObject({ operation: 'room.link-revoke', roomId });
      expect(await resolve(maker, first)).toMatchObject({ status: 'unavailable' });
      // The maker takes back a link a member made.
      const second = await linkFor(two, roomId);
      unwrap(await revokeLink(maker, roomId));
      expect(await resolve(maker, second)).toMatchObject({ status: 'unavailable' });
      // Nothing is left to take back, and a person outside the room is told nothing.
      expect(await revokeLink(maker, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      const outsider = await person();
      await linkFor(maker, roomId);
      expect(await revokeLink(outsider, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
    });

    it('lets the maker take back every link of the room at once, and a member only their own', async () => {
      const maker = await person();
      const [one, two] = [await person(), await person()];
      for (const friend of [one, two]) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [one, two] });
      unwrap(await joinRoom(world, one, roomId));
      unwrap(await joinRoom(world, two, roomId));
      const [byMaker, byOne, byTwo] = [
        await linkFor(maker, roomId),
        await linkFor(one, roomId),
        await linkFor(two, roomId),
      ];
      // A member's revoke is their own and leaves the other two.
      unwrap(await revokeLink(one, roomId));
      expect(await resolve(maker, byOne)).toMatchObject({ status: 'unavailable' });
      expect(await resolve(maker, byMaker)).toMatchObject({ status: 'available' });
      expect(await resolve(maker, byTwo)).toMatchObject({ status: 'available' });
      // The member who has none left has nothing to take back.
      expect(await revokeLink(one, roomId)).toEqual({ kind: 'refused', code: 'unavailable' });
      // The maker's revoke takes back every active link, their own included, and no link of another room.
      const other = await makePrivateRoom(world, maker, { name: 'Other' });
      const otherLink = await linkFor(maker, other);
      unwrap(await revokeLink(maker, roomId));
      expect(await resolve(maker, byMaker)).toMatchObject({ status: 'unavailable' });
      expect(await resolve(maker, byTwo)).toMatchObject({ status: 'unavailable' });
      expect((await linkRows(roomId)).filter((row) => row.revoked_at === null)).toEqual([]);
      expect(await resolve(maker, otherLink)).toMatchObject({ status: 'available' });
    });

    it('tells each member whether they have a link and when it ends, and the maker how many links the room has, never the secret', async () => {
      const maker = await person();
      const [one, two] = [await person(), await person()];
      for (const friend of [one, two]) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [one, two] });
      unwrap(await joinRoom(world, one, roomId));
      unwrap(await joinRoom(world, two, roomId));
      expect((await memberView(world, one, roomId)).you.link).toBeUndefined();
      expect((await memberView(world, maker, roomId)).activeLinks).toBe(0);
      const made = unwrap(await createLink(one, roomId));
      await linkFor(maker, roomId);
      const own = await memberView(world, one, roomId);
      expect(own.you.link).toEqual({ expiresAt: made.acceptance.expiresAt });
      expect(JSON.stringify(own)).not.toContain('ksri_');
      expect((await memberView(world, two, roomId)).you.link).toBeUndefined();
      // Only the maker is told how many links the room has: members see their own and nothing about anyone else's.
      expect(own.activeLinks).toBeUndefined();
      expect((await memberView(world, maker, roomId)).activeLinks).toBe(2);
      // A link that ran out or was taken back is not active.
      unwrap(await revokeLink(one, roomId));
      expect((await memberView(world, one, roomId)).you.link).toBeUndefined();
      expect((await memberView(world, maker, roomId)).activeLinks).toBe(1);
      advance(7 * DAY_MS);
      expect((await memberView(world, maker, roomId)).activeLinks).toBe(0);
      expect((await memberView(world, maker, roomId)).you.link).toBeUndefined();
      // A member's link does not work once invites are off, so it is neither theirs nor counted.
      await linkFor(two, roomId);
      unwrap(
        await world.rooms.setInvitesOpen(maker.authority, { version, commandId: randomUUID(), roomId, open: false }),
      );
      expect((await memberView(world, two, roomId)).you.link).toBeUndefined();
      expect((await memberView(world, maker, roomId)).activeLinks).toBe(0);
      advance(-7 * DAY_MS);
    });

    it('is ended when the member who made the link leaves the room, or is removed, and holders are told it ended', async () => {
      const maker = await person();
      const [leaver, removed, guest] = [await person(), await person(), await person()];
      for (const friend of [leaver, removed]) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [leaver, removed] });
      unwrap(await joinRoom(world, leaver, roomId));
      unwrap(await joinRoom(world, removed, roomId));
      const byLeaver = await linkFor(leaver, roomId);
      unwrap(await world.rooms.leave(leaver.authority, { version, commandId: randomUUID(), roomId }));
      expect(await joinedBy(guest, byLeaver)).toMatchObject({ outcome: 'refused', reason: 'link_revoked' });
      const byRemoved = await linkFor(removed, roomId);
      unwrap(
        await world.rooms.removeMember(maker.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          personId: removed.person.personId,
        }),
      );
      expect(await joinedBy(guest, byRemoved)).toMatchObject({ outcome: 'refused', reason: 'link_revoked' });
      expect(await resolve(guest, byRemoved)).toMatchObject({ status: 'unavailable' });
    });

    it('stops a member’s link when the maker turns invites off, and not the maker’s own', async () => {
      const maker = await person();
      const [member, guest, second] = [await person(), await person(), await person()];
      await befriend(world.friends, maker, member);
      const roomId = await makePrivateRoom(world, maker, { friends: [member] });
      unwrap(await joinRoom(world, member, roomId));
      const byMember = await linkFor(member, roomId);
      unwrap(
        await world.rooms.setInvitesOpen(maker.authority, { version, commandId: randomUUID(), roomId, open: false }),
      );
      expect(await joinedBy(guest, byMember)).toMatchObject({ outcome: 'refused', reason: 'link_revoked' });
      const byMaker = await linkFor(maker, roomId);
      expect(await joinedBy(second, byMaker)).toMatchObject({ outcome: 'accepted', joined: true });
    });
  });

  describe('what a link shows its holder', () => {
    it('shows the room’s name and look, who made the link, up to three faces and how many are inside, and no room ID', async () => {
      const maker = await person();
      const friends = [await person(), await person(), await person()];
      for (const friend of friends) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { name: 'Sunday gang', friends });
      for (const friend of friends) unwrap(await joinRoom(world, friend, roomId));
      const guest = await person();
      // The link is made by a member, so "<member> invited you".
      const token = await linkFor(friends[0]!, roomId);
      const seen = await resolve(guest, token);
      if (seen.status !== 'available') throw new Error('available');
      expect(seen).toMatchObject({
        name: 'Sunday gang',
        maker: { personId: friends[0]!.person.personId },
        memberCount: 4,
      });
      expect(seen.identity.kit.palette).toEqual(sampleLook.palette);
      expect(seen.faces).toHaveLength(3);
      const inside = new Set([maker, ...friends].map((entry) => entry.person.personId));
      for (const face of seen.faces) expect(inside.has(face.personId)).toBe(true);
      expect(JSON.stringify(seen)).not.toContain(roomId);
      // Looking joins nobody and writes nothing.
      expect(await isMember(guest, roomId)).toBe(false);
      expect(await memberTotal(maker, roomId)).toBe(4);
    });

    it('leaves out of the faces a person the holder blocked or who blocked them', async () => {
      const maker = await person();
      const [one, two] = [await person(), await person()];
      for (const friend of [one, two]) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [one, two] });
      unwrap(await joinRoom(world, one, roomId));
      unwrap(await joinRoom(world, two, roomId));
      const guest = await person();
      unwrap(await friendCommand(world.friends, guest, one, 'block'));
      unwrap(await friendCommand(world.friends, two, guest, 'block'));
      const token = await linkFor(maker, roomId);
      const seen = await resolve(guest, token);
      if (seen.status !== 'available') throw new Error('available');
      expect(seen.faces.map((face) => face.personId)).toEqual([maker.person.personId]);
    });

    it('says the same unavailable for a secret nobody made, one that ended, one taken back, a room that is gone and a block either way', async () => {
      const maker = await person();
      const guest = await person();
      const blockedMaker = await person();
      const blocker = await person();
      const removedGuest = await person();
      for (const friend of [blockedMaker, blocker, removedGuest]) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [removedGuest] });
      unwrap(await joinRoom(world, removedGuest, roomId));
      const taken = await linkFor(maker, roomId);
      unwrap(await revokeLink(maker, roomId));
      const live = await linkFor(maker, roomId);

      const never = `ksri_${'z'.repeat(43)}`;
      expect(await resolve(guest, never)).toMatchObject({ status: 'unavailable' });
      const expected = withoutReadId(await resolve(guest, never));
      expect(expected).toEqual(unavailable(guest));
      expect(withoutReadId(await resolve(guest, taken))).toEqual(expected);

      // A person the holder blocked, a person who blocked the holder, and a person who was removed from the room.
      unwrap(await friendCommand(world.friends, blockedMaker, maker, 'block'));
      unwrap(await friendCommand(world.friends, maker, blocker, 'block'));
      unwrap(
        await world.rooms.removeMember(maker.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          personId: removedGuest.person.personId,
        }),
      );
      for (const holder of [blockedMaker, blocker, removedGuest])
        expect(withoutReadId(await resolve(holder, live)), holder.person.handle).toEqual(unavailable(holder));
      // A link that ran out.
      advance(8 * DAY_MS);
      expect(withoutReadId(await resolve(guest, live))).toEqual(expected);
      // A malformed secret is an invalid request, the one place a stranger is told the shape is wrong.
      expect(
        await world.rooms.resolveRoomLink(guest.authority, { version, readId: randomUUID(), token: 'ksri_short' }),
      ).toEqual({ kind: 'refused', code: 'invalid_input' });
      advance(-8 * DAY_MS);
      // A room that is gone.
      const second = await makePrivateRoom(world, maker, { name: 'Gone soon' });
      const gone = await linkFor(maker, second);
      unwrap(await world.rooms.deleteRoom(maker.authority, { version, commandId: randomUUID(), roomId: second }));
      expect(withoutReadId(await resolve(guest, gone))).toEqual(expected);
    });

    it('is the same to a person who holds no sharing profile of their own: the page works, only joining is refused', async () => {
      const maker = await person();
      const roomId = await makePrivateRoom(world, maker);
      const token = await linkFor(maker, roomId);
      const unnamed = await seedPerson(world.db);
      expect(
        unwrap(await world.rooms.resolveRoomLink(unnamed.authority, { version, readId: randomUUID(), token })),
      ).toMatchObject({ status: 'available' });
      expect(await joinByLink(unnamed as unknown as Friend, token)).toEqual({ kind: 'refused', code: 'unavailable' });
    });
  });

  describe('joining by a link', () => {
    it('joins the holder as a member with the AI off, takes up their invitation and sends the friend request', async () => {
      const maker = await person();
      const guest = await person();
      const roomId = await makePrivateRoom(world, maker);
      const token = await linkFor(maker, roomId);
      expect(await pairState(guest, maker)).toBe('none');
      const result = await joinedBy(guest, token);
      expect(result).toMatchObject({
        outcome: 'accepted',
        operation: 'room.link-join',
        roomId,
        joined: true,
        replayed: false,
      });
      expect(await isMember(guest, roomId)).toBe(true);
      expect(await memberTotal(maker, roomId)).toBe(2);
      expect(await memberView(world, guest, roomId)).toMatchObject({
        you: { aiLevel: 'off' },
        room: { kind: 'private' },
      });
      // The new member asked the maker to be friends. Nothing was accepted.
      expect(await pairState(guest, maker)).toBe('outgoing');
      expect(await pairState(maker, guest)).toBe('incoming');
    });

    it('keeps a join that has committed when the friend request then fails, and logs the failure without a name', async () => {
      const events: { readonly event: string; readonly fields: unknown }[] = [];
      const failing = await roomWorld(database, world.clock, {
        privateRooms: { maxMembers: 4, perMaker: 5 },
        requestFriendship: () => Promise.reject(new Error('canceling statement due to lock timeout')),
        logEvent: (event, fields) => {
          events.push({ event, fields });
        },
      });
      try {
        const maker = await person();
        const guest = await person();
        const roomId = await makePrivateRoom(world, maker);
        const token = await linkFor(maker, roomId);
        const result = unwrap(
          await failing.rooms.joinRoomByLink(guest.authority, { version, commandId: randomUUID(), token }),
        );
        expect(result).toMatchObject({ outcome: 'accepted', operation: 'room.link-join', roomId, joined: true });
        expect(await isMember(guest, roomId)).toBe(true);
        expect(await pairState(guest, maker)).toBe('none');
        expect(events).toHaveLength(1);
        expect(events[0]?.event).toBe('rooms.link_join_friend_request_failed');
        // Only the error: no room, no account, no link.
        expect(Object.keys(events[0]?.fields as object)).toEqual(['error']);
      } finally {
        await failing.close();
      }
    });

    it('leaves a standing invitation used up, and the holder is a member only once', async () => {
      const maker = await person();
      const guest = await person();
      await befriend(world.friends, maker, guest);
      const roomId = await makePrivateRoom(world, maker, { friends: [guest] });
      const token = await linkFor(maker, roomId);
      expect(await joinedBy(guest, token)).toMatchObject({ joined: true });
      const invitations = await world.db
        .selectFrom('rooms.invitations')
        .select('invitee_account_id')
        .where('room_id', '=', roomId)
        .execute();
      expect(invitations).toEqual([]);
      // Friends already: nothing was asked of anyone.
      expect(await pairState(guest, maker)).toBe('friends');
    });

    it('sends no friend request when a request is pending either way, and accepts none that is pending', async () => {
      const maker = await person();
      const [askedByMaker, askedByGuest] = [await person(), await person()];
      const roomId = await makePrivateRoom(world, maker);
      const token = await linkFor(maker, roomId);
      // The maker asked first: the new member's join does not accept it.
      const request = (from: Friend, to: Friend) =>
        world.friends.command(from.authority, 'request', {
          version: 'sharing.v1',
          commandId: randomUUID(),
          expectedPeerPersonId: to.person.personId,
          expectedPairRevision: 0,
          target: { kind: 'handle', handle: to.person.handle },
        });
      unwrap(await request(maker, askedByMaker));
      unwrap(await request(askedByGuest, maker));
      expect(await joinedBy(askedByMaker, token)).toMatchObject({ joined: true });
      expect(await pairState(maker, askedByMaker)).toBe('outgoing');
      expect(await pairState(askedByMaker, maker)).toBe('incoming');
      expect(await joinedBy(askedByGuest, token)).toMatchObject({ joined: true });
      expect(await pairState(askedByGuest, maker)).toBe('outgoing');
      expect(await pairState(maker, askedByGuest)).toBe('incoming');
    });

    it('keeps out a holder who blocked the maker or whom the maker blocked, with the same answer a closed room gives, and sends no request', async () => {
      const maker = await person();
      const [blocksMaker, blockedByMaker] = [await person(), await person()];
      const roomId = await makePrivateRoom(world, maker);
      const token = await linkFor(maker, roomId);
      unwrap(await friendCommand(world.friends, blocksMaker, maker, 'block'));
      unwrap(await friendCommand(world.friends, maker, blockedByMaker, 'block'));
      for (const holder of [blocksMaker, blockedByMaker]) {
        expect(await joinByLink(holder, token), holder.person.handle).toEqual({ kind: 'refused', code: 'unavailable' });
        expect(await isMember(holder, roomId)).toBe(false);
      }
      // A blocked holder is told nothing different when the link has also ended.
      unwrap(await revokeLink(maker, roomId));
      for (const holder of [blocksMaker, blockedByMaker])
        expect(await joinByLink(holder, token), holder.person.handle).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await pairState(maker, blockedByMaker)).toBe('blocked');
    });

    it('keeps out a person with no claimed sharing profile, a removed person and a room that is gone, as unavailable', async () => {
      const maker = await person();
      const [removed] = [await person()];
      await befriend(world.friends, maker, removed);
      const roomId = await makePrivateRoom(world, maker, { friends: [removed] });
      unwrap(await joinRoom(world, removed, roomId));
      const token = await linkFor(maker, roomId);
      const unnamed = await seedPerson(world.db);
      expect(await joinByLink(unnamed as unknown as Friend, token)).toEqual({ kind: 'refused', code: 'unavailable' });
      unwrap(
        await world.rooms.removeMember(maker.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          personId: removed.person.personId,
        }),
      );
      expect(await joinByLink(removed, token)).toEqual({ kind: 'refused', code: 'unavailable' });
      const second = await makePrivateRoom(world, maker, { name: 'Gone soon' });
      const gone = await linkFor(maker, second);
      unwrap(await world.rooms.deleteRoom(maker.authority, { version, commandId: randomUUID(), roomId: second }));
      const guest = await person();
      expect(await joinByLink(guest, gone)).toEqual({ kind: 'refused', code: 'unavailable' });
      // A secret nobody made.
      expect(await joinByLink(guest, `ksri_${'q'.repeat(43)}`)).toEqual({ kind: 'refused', code: 'unavailable' });
    });

    it('tells a holder exactly when the link ran out, was taken back or the room is full, and changes nothing', async () => {
      const maker = await person();
      const guest = await person();
      const roomId = await makePrivateRoom(world, maker);
      const token = await linkFor(maker, roomId);
      // Full: the maker and three others are in; a fifth holder is told so.
      for (let index = 0; index < 3; index++) unwrap(await joinByLink(await person(), token));
      expect(await memberTotal(maker, roomId)).toBe(4);
      expect(await joinedBy(guest, token)).toMatchObject({
        outcome: 'refused',
        reason: 'room_full',
        commandId: expect.any(String) as string,
      });
      expect(await isMember(guest, roomId)).toBe(false);
      expect(await pairState(guest, maker)).toBe('none');
      // One leaves and there is room.
      const leaver = (
        await world.db
          .selectFrom('rooms.members')
          .select('account_id')
          .where('room_id', '=', roomId)
          .where('account_id', '<>', maker.accountId)
          .executeTakeFirstOrThrow()
      ).account_id;
      await world.db
        .updateTable('rooms.members')
        .set({ ended_at: world.clock.now, ended_by: 'left' })
        .where('room_id', '=', roomId)
        .where('account_id', '=', leaver)
        .execute();
      expect(await joinedBy(guest, token)).toMatchObject({ outcome: 'accepted', joined: true });
      // Ran out.
      const roomTwo = await makePrivateRoom(world, maker, { name: 'Two' });
      const second = await linkFor(maker, roomTwo);
      advance(7 * DAY_MS);
      const late = await person();
      expect(await joinedBy(late, second)).toMatchObject({ outcome: 'refused', reason: 'link_expired' });
      expect(await isMember(late, roomTwo)).toBe(false);
      expect(await pairState(late, maker)).toBe('none');
      // Taken back, and one that was taken back before it ran out says taken back.
      advance(-7 * DAY_MS);
      const third = await linkFor(maker, roomTwo);
      unwrap(await revokeLink(maker, roomTwo));
      advance(8 * DAY_MS);
      expect(await joinedBy(late, third)).toMatchObject({ outcome: 'refused', reason: 'link_revoked' });
      advance(-8 * DAY_MS);
    });

    it('changes nothing for a person who is a member already, or who made the link, and answers the same command again', async () => {
      const maker = await person();
      const guest = await person();
      const roomId = await makePrivateRoom(world, maker);
      const token = await linkFor(maker, roomId);
      // The maker opening their own link.
      expect(await joinedBy(maker, token)).toMatchObject({ outcome: 'accepted', joined: false, roomId });
      expect(await memberTotal(maker, roomId)).toBe(1);
      const commandId = randomUUID();
      expect(unwrap(await joinByLink(guest, token, commandId))).toMatchObject({ joined: true, replayed: false });
      expect(unwrap(await joinByLink(guest, token, commandId))).toMatchObject({ joined: true, replayed: true });
      // Another command by a member already in: nothing happens.
      const again = unwrap(await joinByLink(guest, token));
      expect(again).toMatchObject({ outcome: 'accepted', joined: false, roomId });
      expect(await memberTotal(maker, roomId)).toBe(2);
      // The same command ID with another secret is refused, as for every command.
      const other = await linkFor(maker, roomId);
      expect(await joinByLink(guest, other, commandId)).toEqual({ kind: 'refused', code: 'command_key_reused' });
    });

    it('lets a person who left come back by a link, and the notice goes only to members who asked to hear of everything', async () => {
      const maker = await person();
      const [listener, quiet, comer] = [await person(), await person(), await person()];
      for (const friend of [listener, quiet]) await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [listener, quiet] });
      unwrap(await joinRoom(world, listener, roomId));
      unwrap(await joinRoom(world, quiet, roomId));
      unwrap(await setPreferences(world, listener, roomId, { notify: 'all' }));
      unwrap(await setPreferences(world, maker, roomId, { notify: 'off' }));
      const token = await linkFor(maker, roomId);
      advance(60_000);
      expect(await joinedBy(comer, token)).toMatchObject({ joined: true });
      const notices = await world.db
        .selectFrom('notices.notices')
        .select(['account_id', 'kind', 'actor_account_id'])
        .where('room_id', '=', roomId)
        .execute();
      expect(notices).toEqual([
        { account_id: listener.accountId, kind: 'member_joined', actor_account_id: comer.accountId },
      ]);
      // They leave and come back by the same link.
      unwrap(await world.rooms.leave(comer.authority, { version, commandId: randomUUID(), roomId }));
      expect(await joinedBy(comer, token)).toMatchObject({ joined: true });
      expect(await isMember(comer, roomId)).toBe(true);
    });

    it('never joins a room of another kind, whatever the secret', async () => {
      const guest = await person();
      const library = await seedRoom(world);
      // Even a row that should not exist cannot open a library room: the rule is the room's kind.
      const maker = await person();
      unwrap(await joinRoom(world, maker, library.roomId));
      const secret = `ksri_${'k'.repeat(43)}`;
      await world.db
        .insertInto('rooms.invite_links')
        .values({
          link_id: randomUUID(),
          room_id: library.roomId,
          token_hash: sha256(secret),
          created_by_account_id: maker.accountId,
          created_at: world.clock.now,
          expires_at: new Date(world.clock.now.getTime() + DAY_MS),
        })
        .execute();
      expect(await joinByLink(guest, secret)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await isMember(guest, library.roomId)).toBe(false);
    });
  });
});
