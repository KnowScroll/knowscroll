/**
 * Every room has a face (v3 R-4, D-170) over real PostgreSQL. A room wears the kit already stored as approved, or the
 * default its ID gives it. Nothing proposes or approves a kit any more (Rooms v6), so the rows here are written the way
 * an earlier operator left them, and the test reads what a member and a preview are shown.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RoomKitSchema, type RoomKit } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { joined, memberView, roomWorld, seedRoom, unwrap, type RoomWorld } from '../support/rooms.js';
import { seedFriend } from '../support/talk.js';

const START = new Date('2026-10-31T09:00:00Z');

const KIT = {
  version: 'station-kit.v1',
  palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
  emblem: { frame: 'hexagon', glyph: 'atom' },
  motif: 'circuit',
  motion: 'blink',
  cast: { explainer: 'atom', skeptic: 'gear' },
};

type ReviewState = 'pending' | 'approved' | 'rejected' | 'superseded';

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

  /** A kit row as an earlier operator's review left it. */
  async function storeKit(roomId: string, revision: number, state: ReviewState, kit: object = KIT): Promise<void> {
    const reviewed = state === 'pending' ? null : START;
    await world.db
      .insertInto('rooms.room_identity')
      .values({
        room_id: roomId,
        revision,
        kit: JSON.stringify(kit),
        kit_version: 'station-kit.v1',
        review_state: state,
        role_version: 'station-kit.2',
        model: 'ci-fixture',
        attempt_id: null,
        proposed_at: START,
        reviewed_at: reviewed,
        reviewed_by: reviewed === null ? null : 'cli:ci',
      })
      .execute();
  }

  /** The face a member of the room is shown. */
  async function shown(roomId: string) {
    const [member] = await joined(world, roomId, 1);
    return (await memberView(world, member!, roomId)).room.identity;
  }

  it('wears the default its ID gives it when no kit is approved, and the default always validates', async () => {
    const { roomId } = await room();
    const first = await shown(roomId);
    expect(RoomKitSchema.safeParse(first?.kit).success).toBe(true);
    expect(first).toEqual({ kit: first?.kit });
    expect((await shown(roomId))?.kit).toEqual(first?.kit);
    const other = await room('earth-and-sky');
    expect((await shown(other.roomId))?.kit).not.toEqual(first?.kit);
  });

  it('shows a stored approved kit to members and previews, and never one that waits or was rejected', async () => {
    const { roomId } = await room();
    const unchanged = await shown(roomId);
    await storeKit(roomId, 1, 'rejected');
    expect(await shown(roomId)).toEqual(unchanged);
    await storeKit(roomId, 2, 'pending');
    expect(await shown(roomId)).toEqual(unchanged);

    await sql`update rooms.room_identity set review_state = 'rejected', reviewed_at = now(), reviewed_by = 'cli:ci'
      where room_id = ${roomId}::uuid and revision = 2`.execute(world.db);
    await storeKit(roomId, 3, 'approved');
    const approved = (await shown(roomId))?.kit as RoomKit;
    expect(approved).toMatchObject(KIT);
    // A person who has not joined sees the same face in the room's preview.
    const stranger = await seedFriend(world.db, world.friends);
    const preview = unwrap(
      await world.rooms.read(stranger.authority, { version: 'rooms.v1', readId: randomUUID(), roomId }),
    );
    expect(preview).toMatchObject({ status: 'preview', room: { identity: { kit: { emblem: KIT.emblem } } } });
  });

  it('shows the approved kit and not the one it superseded', async () => {
    const { roomId } = await room();
    await storeKit(roomId, 1, 'superseded');
    await storeKit(roomId, 2, 'approved', {
      ...KIT,
      motion: 'ripple',
      emblem: { frame: 'arch', glyph: 'book' },
    });
    expect((await shown(roomId))?.kit).toMatchObject({ motion: 'ripple', emblem: { frame: 'arch', glyph: 'book' } });
  });

  it('draws the default again when an approved kit no longer passes today’s rules', async () => {
    const { roomId } = await room();
    const first = (await shown(roomId))?.kit;
    // Approved earlier and broken later (as if a swatch changed): the room shows its default instead.
    await storeKit(roomId, 1, 'approved', { ...KIT, palette: { ...KIT.palette, ink: 'forest' } });
    const broken = await shown(roomId);
    expect(RoomKitSchema.safeParse(broken?.kit).success).toBe(true);
    expect(broken?.kit).toEqual(first);
    await sql`update rooms.room_identity set kit = '{"motion":"<script>alert(1)</script>"}'::jsonb
      where room_id = ${roomId}::uuid`.execute(world.db);
    expect((await shown(roomId))?.kit).toEqual(first);
  });
});
