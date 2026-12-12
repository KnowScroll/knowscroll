/**
 * Every room has a face (v3 R-4, D-170) over real PostgreSQL. A room wears the highest revision of the kit stored for it, or the
 * default its ID gives it. Nothing proposes or approves a kit any more (Rooms v6, migration 0139 removed the review state), so
 * the rows here are written directly, and the test reads what a member and a preview are shown.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RoomKitSchema, type RoomKit } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  joined,
  makePrivateRoom,
  memberView,
  roomWorld,
  sampleLook,
  seedRoom,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { befriend, seedFriend } from '../support/talk.js';

const START = new Date('2026-10-31T09:00:00Z');

const KIT = {
  version: 'station-kit.v1',
  palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
  emblem: { frame: 'hexagon', glyph: 'atom' },
  motif: 'circuit',
  motion: 'blink',
  cast: { explainer: 'atom', skeptic: 'gear' },
};

describe('every room has a face (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_face');
    world = await roomWorld(database, { now: START });
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const room = async (topicId = 'machine-learning') => seedRoom(world, { topic: { kind: 'system', id: topicId } });

  /** A kit row as a later room writer will leave it: one revision of the room's kit. */
  async function storeKit(roomId: string, revision: number, kit: object = KIT): Promise<void> {
    await world.db
      .insertInto('rooms.room_identity')
      .values({
        room_id: roomId,
        revision,
        kit: JSON.stringify(kit),
        kit_version: 'station-kit.v1',
        role_version: 'station-kit.2',
        model: 'ci-fixture',
        attempt_id: null,
        proposed_at: START,
      })
      .execute();
  }

  /** The face a member of the room is shown. */
  async function shown(roomId: string) {
    const [member] = await joined(world, roomId, 1);
    return (await memberView(world, member!, roomId)).room.identity;
  }

  it('wears the default its ID gives it when no kit is stored, and the default always validates', async () => {
    const { roomId } = await room();
    const first = await shown(roomId);
    expect(RoomKitSchema.safeParse(first?.kit).success).toBe(true);
    expect(first).toEqual({ kit: first?.kit });
    expect((await shown(roomId))?.kit).toEqual(first?.kit);
    const other = await room('earth-and-sky');
    expect((await shown(other.roomId))?.kit).not.toEqual(first?.kit);
  });

  it('shows the stored kit to members, and the kit of a private room to an invited person', async () => {
    const { roomId } = await room();
    await storeKit(roomId, 1);
    const kit = (await shown(roomId))?.kit as RoomKit;
    expect(kit).toMatchObject(KIT);
    // An engine room shows nothing to a person outside it.
    const stranger = await seedFriend(world.db, world.friends);
    const outside = unwrap(
      await world.rooms.read(stranger.authority, { version: 'rooms.v1', readId: randomUUID(), roomId }),
    );
    expect(outside).toMatchObject({ status: 'unavailable' });
    // A person invited to a private room sees the same face in the room's preview.
    const maker = await seedFriend(world.db, world.friends);
    const invited = await seedFriend(world.db, world.friends);
    await befriend(world.friends, maker, invited);
    const privateId = await makePrivateRoom(world, maker, { friends: [invited] });
    const preview = unwrap(
      await world.rooms.read(invited.authority, { version: 'rooms.v1', readId: randomUUID(), roomId: privateId }),
    );
    expect(preview).toMatchObject({ status: 'preview', room: { identity: { kit: { emblem: sampleLook.emblem } } } });
  });

  it('shows the highest revision and not an earlier one', async () => {
    const { roomId } = await room();
    await storeKit(roomId, 1);
    await storeKit(roomId, 2, {
      ...KIT,
      motion: 'ripple',
      emblem: { frame: 'arch', glyph: 'book' },
    });
    expect((await shown(roomId))?.kit).toMatchObject({ motion: 'ripple', emblem: { frame: 'arch', glyph: 'book' } });
    // A new revision takes the place of the earlier ones, whatever the order they were written in.
    await storeKit(roomId, 3, { ...KIT, motion: 'blink' });
    expect((await shown(roomId))?.kit).toMatchObject({ motion: 'blink' });
  });

  it('draws the default again when a stored kit no longer passes today’s rules', async () => {
    const { roomId } = await room();
    const first = (await shown(roomId))?.kit;
    // Stored earlier and broken later (as if a swatch changed): the room shows its default instead.
    await storeKit(roomId, 1, { ...KIT, palette: { ...KIT.palette, ink: 'forest' } });
    const broken = await shown(roomId);
    expect(RoomKitSchema.safeParse(broken?.kit).success).toBe(true);
    expect(broken?.kit).toEqual(first);
    await sql`update rooms.room_identity set kit = '{"motion":"<script>alert(1)</script>"}'::jsonb
      where room_id = ${roomId}::uuid`.execute(world.db);
    expect((await shown(roomId))?.kit).toEqual(first);
  });
});
