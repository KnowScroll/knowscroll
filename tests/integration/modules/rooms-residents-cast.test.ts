/**
 * The cast an operator writes for an engine room (Rooms v6 PR 6, `rooms write-cast`), over real PostgreSQL: the fixed faces go through
 * `checkCast`, the room reads them back with names, role words and colours, a message by `r2` reads as that resident, a library room
 * keeps Nova and Halley, and nothing is written for a room the command must refuse.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { writeRoomCast } from '@knowscroll/backend/modules/rooms/nest-providers';
import { FIXED_FACES } from '../../../packages/backend/src/modules/rooms/application/residents/operator-cast.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  joined,
  makePrivateRoom,
  readDiscussion,
  roomWorld,
  say,
  seedRoom,
  startTopic,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { seedFriend, type Friend } from '../support/talk.js';

describe('a cast written for an engine room (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_residents_cast');
    world = await roomWorld(database);
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const castOf = (roomId: string) =>
    world.db.selectFrom('rooms.room_cast').selectAll().where('room_id', '=', roomId).orderBy('position').execute();

  /** A room two members talk in, turned into an engine room (the matchmaker that makes them arrives in PR 7). */
  async function engineRoom() {
    const { roomId } = await seedRoom(world);
    const [asha] = (await joined(world, roomId, 2)) as [Friend, Friend];
    const discussionId = await startTopic(world, asha, roomId, 'Why do stars burn out?');
    unwrap(await say(world, asha, roomId, discussionId, 'Do all stars burn out the same way?'));
    await world.db.updateTable('rooms.rooms').set({ kind: 'engine' }).where('room_id', '=', roomId).execute();
    return { roomId, asha, discussionId };
  }

  it('writes the fixed faces of the roles asked for, and the room reads a message by r2 with its name, role and colour', async () => {
    const { roomId, asha, discussionId } = await engineRoom();
    const outcome = await writeRoomCast(world.db, {
      roomId,
      roles: ['explainer', 'skeptic', 'storyteller'],
      now: world.clock.now,
    });
    expect(outcome).toMatchObject({ kind: 'written' });
    expect(await castOf(roomId)).toMatchObject([
      { resident_id: 'r1', role: 'explainer', name: FIXED_FACES.explainer.name, position: 1, written_by: 'operator' },
      { resident_id: 'r2', role: 'skeptic', name: FIXED_FACES.skeptic.name, position: 2, written_by: 'operator' },
      {
        resident_id: 'r3',
        role: 'storyteller',
        name: FIXED_FACES.storyteller.name,
        position: 3,
        written_by: 'operator',
      },
    ]);

    // A message the Skeptic of this room wrote, as the router's pass stores it.
    const last = await world.db
      .selectFrom('rooms.discussions')
      .select(['last_sequence', 'last_change_sequence'])
      .where('discussion_id', '=', discussionId)
      .executeTakeFirstOrThrow();
    const sequence = Number(last.last_sequence) + 1;
    await world.db
      .insertInto('rooms.messages')
      .values({
        discussion_id: discussionId,
        sequence: String(sequence),
        message_id: randomUUID(),
        change_sequence: String(Number(last.last_change_sequence) + 1),
        author_kind: 'ai',
        resident_id: 'r2',
        ai_kind: 'assumption',
        body_text: 'Is that so for every star?',
        recorded_at: world.clock.now,
      })
      .execute();
    await world.db
      .updateTable('rooms.discussions')
      .set({ last_sequence: String(sequence), last_change_sequence: String(Number(last.last_change_sequence) + 1) })
      .where('discussion_id', '=', discussionId)
      .execute();

    const view = await readDiscussion(world, asha, roomId, discussionId);
    if (view.status !== 'ready') throw new Error('expected ready');
    expect(view.messages.at(-1)).toMatchObject({
      author: {
        kind: 'ai',
        residentId: 'r2',
        role: 'skeptic',
        name: FIXED_FACES.skeptic.name,
        colour: FIXED_FACES.skeptic.colour,
        label: 'AI · Skeptic',
      },
    });
    expect(view.inhabitants).toMatchObject([
      { residentId: 'r1', role: 'explainer', name: FIXED_FACES.explainer.name, colour: FIXED_FACES.explainer.colour },
      {
        residentId: 'r2',
        role: 'skeptic',
        name: FIXED_FACES.skeptic.name,
        blurb: 'Pushes back when a claim goes too far',
      },
      { residentId: 'r3', role: 'storyteller', blurb: 'Tells the story behind it' },
    ]);
  });

  it('asks the resident of a role by its ID in a cast the operator wrote', async () => {
    const { roomId, asha, discussionId } = await engineRoom();
    await writeRoomCast(world.db, { roomId, roles: ['connector', 'explainer'], now: world.clock.now });
    expect((await castOf(roomId)).map((row) => [row.resident_id, row.role])).toEqual([
      ['r1', 'connector'],
      ['r2', 'explainer'],
    ]);
    // r1 is now the Connector, so an ask that names r1 is an ask of the Connector, and the answer says so.
    const before = world.queued.length;
    unwrap(
      await world.rooms.ask(asha.authority, {
        version: 'rooms.v1',
        commandId: randomUUID(),
        roomId,
        discussionId,
        residentId: 'r1',
      }),
    );
    expect(world.queued).toHaveLength(before + 1);
    const turn = await world.db
      .selectFrom('rooms.ai_turns')
      .select(['resident_id'])
      .where('room_id', '=', roomId)
      .executeTakeFirstOrThrow();
    expect(turn.resident_id).toBe('r1');
    // An ask for a resident the room does not have is the same refusal as for a stranger.
    expect(
      await world.rooms.ask(asha.authority, {
        version: 'rooms.v1',
        commandId: randomUUID(),
        roomId,
        discussionId,
        residentId: 'r3',
      }),
    ).toEqual({ kind: 'refused', code: 'unavailable' });
    // Their residents have now spoken, so the cast is not written again under them.
    expect(await writeRoomCast(world.db, { roomId, roles: ['explainer', 'skeptic'], now: world.clock.now })).toEqual({
      kind: 'has_history',
    });
    expect((await castOf(roomId)).map((row) => row.role)).toEqual(['connector', 'explainer']);
  });

  it('refuses a library room, a private room and an unknown room, and writes nothing', async () => {
    const { roomId } = await seedRoom(world);
    const before = await castOf(roomId);
    expect(await writeRoomCast(world.db, { roomId, roles: ['explainer', 'skeptic'], now: world.clock.now })).toEqual({
      kind: 'wrong_kind',
    });
    expect(await castOf(roomId)).toEqual(before);
    expect(before.map((row) => [row.resident_id, row.role, row.name, row.written_by])).toEqual([
      ['r1', 'explainer', 'Nova', 'library'],
      ['r2', 'skeptic', 'Halley', 'library'],
    ]);
    const maker = await seedFriend(world.db, world.friends);
    const privateRoom = await makePrivateRoom(world, maker);
    expect(
      await writeRoomCast(world.db, { roomId: privateRoom, roles: ['explainer', 'skeptic'], now: world.clock.now }),
    ).toEqual({ kind: 'wrong_kind' });
    expect(await castOf(privateRoom)).toEqual([]);
    expect(
      await writeRoomCast(world.db, { roomId: randomUUID(), roles: ['explainer', 'skeptic'], now: world.clock.now }),
    ).toEqual({ kind: 'unknown_room' });
  });

  it('refuses a cast the check refuses, and a fixed name that a member’s handle already is', async () => {
    const { roomId, asha } = await engineRoom();
    const before = await castOf(roomId);
    for (const roles of [
      ['explainer'],
      ['skeptic', 'storyteller'],
      ['explainer', 'explainer'],
      ['explainer', 'moderator'],
    ])
      expect(await writeRoomCast(world.db, { roomId, roles, now: world.clock.now }), roles.join()).toMatchObject({
        kind: 'refused',
      });
    await world.db
      .updateTable('social.profiles')
      .set({ handle: FIXED_FACES.skeptic.name.toLowerCase() })
      .where('account_id', '=', asha.accountId)
      .execute();
    expect(await writeRoomCast(world.db, { roomId, roles: ['explainer', 'skeptic'], now: world.clock.now })).toEqual({
      kind: 'refused',
      refusal: 'name_is_a_handle',
      index: 1,
    });
    expect(await castOf(roomId)).toEqual(before);
  });
});
