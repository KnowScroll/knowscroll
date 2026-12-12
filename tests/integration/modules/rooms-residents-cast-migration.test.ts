/**
 * Migration 0145 over rooms that already exist (Rooms v6 PR 6): a database that stops at schema 0144 gets a library room with its two
 * residents, their messages, asks, a mention, a notice and an away summary, then takes migration 0145. Nova and Halley stay (as `r1` and
 * `r2`, written by the library), every stored value that named a role now names the ID, and the new checks refuse what a cast
 * and its messages must never hold.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrateToLatest, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { loadMigrations } from '@knowscroll/migrations';
import { createEmptyDatabase } from '../support/empty-database.js';

describe('migration 0145 over existing library rooms (real PostgreSQL)', () => {
  let empty: Awaited<ReturnType<typeof createEmptyDatabase>>;
  let handle: ReturnType<typeof createDatabase<Database>>;
  let migrator: ReturnType<typeof createDatabase<unknown>>;
  const roomId = randomUUID();
  const discussionId = randomUUID();
  const accountId = randomUUID();
  const explainerMessage = randomUUID();
  const skepticMessage = randomUUID();
  const askTurn = randomUUID();
  const created = new Date('2026-12-01T10:00:00Z');

  beforeAll(async () => {
    empty = await createEmptyDatabase('migration_0145');
    const settings = {
      url: empty.url,
      applicationName: 'knowscroll-it-migration-0143',
      poolMax: 3,
      statementTimeoutMs: 30_000,
    };
    handle = createDatabase<Database>(settings, { onIdleClientError: () => undefined });
    migrator = createDatabase<unknown>(settings, { onIdleClientError: () => undefined });
  });
  afterAll(async () => {
    await handle.close();
    await migrator.close();
    await empty.drop();
  });

  it('keeps Nova and Halley as the library’s residents r1 and r2 and rewrites every stored role to its ID', async () => {
    const migrations = loadMigrations();
    const before = migrations.slice(
      0,
      migrations.findIndex((migration) => migration.name.startsWith('0145_')),
    );
    expect(await migrateToLatest(migrator.db, before)).toMatchObject({ kind: 'migrated' });

    await sql`
      insert into rooms.rooms (room_id, slug, name, description, topic_kind, topic_id, kind, created_at)
      values (${roomId}::uuid, 'machine-learning', 'Machine learning room', 'A library room', 'system', 'machine-learning',
        'library', ${created})`.execute(handle.db);
    // Schema 0144 names the residents by role, so the cast is written in those columns here.
    await sql`
      insert into rooms.room_cast (room_id, inhabitant, name, position)
      values (${roomId}::uuid, 'explainer', 'Nova', 1), (${roomId}::uuid, 'skeptic', 'Halley', 2)`.execute(handle.db);
    await handle.db.insertInto('identity.accounts').values({ id: accountId }).execute();
    await handle.db
      .insertInto('rooms.discussions')
      .values({
        discussion_id: discussionId,
        room_id: roomId,
        title: 'Before the IDs',
        last_sequence: 3,
        last_change_sequence: 3,
        last_activity_at: created,
        created_at: created,
      })
      .execute();
    await sql`
      insert into rooms.messages (discussion_id, sequence, message_id, change_sequence, command_id, author_kind, author_account_id,
        recorded_at, body_text)
      values (${discussionId}::uuid, 1, ${randomUUID()}::uuid, 1, ${randomUUID()}::uuid, 'person', ${accountId}::uuid, ${created},
        '@Nova what is a gradient?')`.execute(handle.db);
    await sql`
      insert into rooms.messages (discussion_id, sequence, message_id, change_sequence, author_kind, inhabitant, ai_kind,
        recorded_at, body_text)
      values (${discussionId}::uuid, 2, ${explainerMessage}::uuid, 2, 'ai', 'explainer', 'explanation', ${created},
        'A gradient points uphill.'),
        (${discussionId}::uuid, 3, ${skepticMessage}::uuid, 3, 'ai', 'skeptic', 'assumption', ${created},
        'Does it always?')`.execute(handle.db);
    await sql`
      insert into rooms.ai_turns (turn_id, room_id, discussion_id, inhabitant, requested_by_account_id, command_id, ask_kind,
        state, created_at, settled_at, message_id, role_version, prompt_version, model, dispatched)
      values (${askTurn}::uuid, ${roomId}::uuid, ${discussionId}::uuid, 'explainer', ${accountId}::uuid, ${randomUUID()}::uuid,
        'ask', 'completed', ${created}, ${created}, ${explainerMessage}::uuid, 'inhabitant.4', 'hp2', 'fixture-model-v1', true)`.execute(
      handle.db,
    );
    await sql`
      insert into rooms.message_mentions (discussion_id, message_sequence, start_at, length, target_kind, resident)
      values (${discussionId}::uuid, 1, 0, 5, 'resident', 'explainer')`.execute(handle.db);
    await sql`
      insert into notices.notices (notice_id, account_id, kind, room_id, discussion_id, message_sequence, actor_resident, created_at)
      values (${randomUUID()}::uuid, ${accountId}::uuid, 'mention', ${roomId}::uuid, ${discussionId}::uuid, 3, 'skeptic', ${created})`.execute(
      handle.db,
    );
    await sql`
      insert into rooms.summaries (summary_id, room_id, window_no, resident, state, covers_from, covers_through, created_at)
      values (${randomUUID()}::uuid, ${roomId}::uuid, 1, 'skeptic', 'queued', ${created}, ${created}, ${created})`.execute(
      handle.db,
    );

    // Every migration except 0153, which deletes the public rooms this test builds.
    const rest = await migrateToLatest(
      migrator.db,
      migrations.slice(
        0,
        migrations.findIndex((migration) => migration.name.startsWith('0153_')),
      ),
    );
    expect(rest).toMatchObject({ kind: 'migrated' });
    expect(rest.kind === 'migrated' && rest.applied).toContain('0145_room_written_casts');

    const cast = await handle.db
      .selectFrom('rooms.room_cast')
      .selectAll()
      .where('room_id', '=', roomId)
      .orderBy('position')
      .execute();
    expect(cast).toMatchObject([
      {
        resident_id: 'r1',
        role: 'explainer',
        name: 'Nova',
        position: 1,
        colour: 'sun',
        written_by: 'library',
        interests: ['Plain explanations', 'Finds from the library', 'Where an idea comes from'],
      },
      {
        resident_id: 'r2',
        role: 'skeptic',
        name: 'Halley',
        position: 2,
        colour: 'lilac',
        written_by: 'library',
        interests: ['Strong claims', 'What the evidence says', 'Myths that stick'],
      },
    ]);
    for (const row of cast) {
      expect(row.voice.length).toBeLessThanOrEqual(120);
      expect(new Date(row.written_at)).toEqual(created);
    }

    // Old messages still read with their authors: the same two residents, now by ID.
    const messages = await handle.db
      .selectFrom('rooms.messages')
      .select(['sequence', 'author_kind', 'resident_id'])
      .where('discussion_id', '=', discussionId)
      .orderBy('sequence')
      .execute();
    expect(messages.map((row) => [Number(row.sequence), row.author_kind, row.resident_id])).toEqual([
      [1, 'person', null],
      [2, 'ai', 'r1'],
      [3, 'ai', 'r2'],
    ]);
    expect(
      await handle.db.selectFrom('rooms.ai_turns').select('resident_id').where('turn_id', '=', askTurn).execute(),
    ).toEqual([{ resident_id: 'r1' }]);
    expect(
      await handle.db.selectFrom('ops.room_turns').select('resident_id').where('turn_id', '=', askTurn).execute(),
    ).toEqual([{ resident_id: 'r1' }]);
    expect(await handle.db.selectFrom('rooms.message_mentions').select('resident').execute()).toEqual([
      { resident: 'r1' },
    ]);
    expect(await handle.db.selectFrom('notices.notices').select('actor_resident').execute()).toEqual([
      { actor_resident: 'r2' },
    ]);
    expect(await handle.db.selectFrom('rooms.summaries').select('resident').execute()).toEqual([{ resident: 'r2' }]);
  }, 120_000);

  it('refuses a stored role where an ID belongs, and a cast a room must never have', async () => {
    const message = (sequence: number, residentId: string) =>
      sql`
        insert into rooms.messages (discussion_id, sequence, message_id, change_sequence, author_kind, resident_id, ai_kind,
          recorded_at, body_text)
        values (${discussionId}::uuid, ${sequence}, ${randomUUID()}::uuid, ${sequence}, 'ai', ${residentId}, 'explanation',
          now(), 'More.')`.execute(handle.db);
    await expect(message(4, 'explainer')).rejects.toThrow();
    await expect(message(4, 'r10')).rejects.toThrow();
    await message(4, 'r3');

    const resident = (values: {
      readonly id: string;
      readonly role: string;
      readonly name: string;
      readonly voice?: string;
      readonly interests?: readonly string[];
      readonly colour?: string;
      readonly writtenBy?: string;
      readonly position: number;
    }) =>
      sql`
        insert into rooms.room_cast (room_id, resident_id, role, name, voice, interests, colour, written_by, written_at, position)
        values (${roomId}::uuid, ${values.id}, ${values.role}, ${values.name}, ${values.voice ?? 'Plain and kind.'},
          ${[...(values.interests ?? ['Stars'])]}::text[], ${values.colour ?? 'mint'}, ${values.writtenBy ?? 'operator'}, now(),
          ${values.position})`.execute(handle.db);
    // The same role twice, the same name in another case, a fifth interest, a name of one letter, a role outside the four, a colour that
    // is not a word and a position past the fourth each break one rule of the table.
    await expect(resident({ id: 'r3', role: 'explainer', name: 'Vega', position: 3 })).rejects.toThrow();
    await expect(resident({ id: 'r3', role: 'storyteller', name: 'HALLEY', position: 3 })).rejects.toThrow();
    await expect(
      resident({ id: 'r3', role: 'storyteller', name: 'Wren', interests: ['a', 'b', 'c', 'd', 'e'], position: 3 }),
    ).rejects.toThrow();
    await expect(resident({ id: 'r3', role: 'storyteller', name: 'W', position: 3 })).rejects.toThrow();
    await expect(resident({ id: 'r3', role: 'moderator', name: 'Wren', position: 3 })).rejects.toThrow();
    await expect(
      resident({ id: 'r3', role: 'storyteller', name: 'Wren', colour: '#ff0000', position: 3 }),
    ).rejects.toThrow();
    await expect(
      resident({ id: 'r3', role: 'storyteller', name: 'Wren', writtenBy: 'a person', position: 3 }),
    ).rejects.toThrow();
    await expect(resident({ id: 'r3', role: 'storyteller', name: 'Wren', position: 5 })).rejects.toThrow();
    // A resident ID once in a room.
    await expect(resident({ id: 'r2', role: 'storyteller', name: 'Wren', position: 3 })).rejects.toThrow();
    await resident({ id: 'r3', role: 'storyteller', name: 'Wren', position: 3 });
    expect(
      (await handle.db.selectFrom('rooms.room_cast').select('resident_id').where('room_id', '=', roomId).execute())
        .length,
    ).toBe(3);
  });
});
