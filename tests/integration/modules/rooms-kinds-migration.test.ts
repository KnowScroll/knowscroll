/**
 * Migration 0143 over rooms that already exist (#963): a database that stops at schema 0142 gets the public rooms people joined, one
 * with a moderator, then applies the migrations through 0143, as `migrate` does on dev. Every old room becomes a `library` room with the rules it
 * had (no maker, invitations on, its topic), and the new checks hold the kinds to their shape: a private room has a maker and no topic, a
 * room of any other kind has a topic and no maker, and a deleted room may have lost its maker with the account.
 *
 * The rooms are written in SQL: the generated database types describe the schema after 0144, where `join_rule` is nullable and unused, so this test reads it in SQL and stops at 0143.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrateToLatest, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { loadMigrations } from '@knowscroll/migrations';
import { createEmptyDatabase } from '../support/empty-database.js';

describe('migration 0143 over existing rooms (real PostgreSQL)', () => {
  let empty: Awaited<ReturnType<typeof createEmptyDatabase>>;
  let handle: ReturnType<typeof createDatabase<Database>>;
  let migrator: ReturnType<typeof createDatabase<unknown>>;

  beforeAll(async () => {
    empty = await createEmptyDatabase('migration_0143');
    const settings = {
      url: empty.url,
      applicationName: 'knowscroll-it-migration-0137',
      poolMax: 3,
      statementTimeoutMs: 60_000,
    };
    handle = createDatabase<Database>(settings, { onIdleClientError: () => undefined });
    migrator = createDatabase<unknown>(settings, { onIdleClientError: () => undefined });
  });
  afterAll(async () => {
    await handle.close();
    await migrator.close();
    await empty.drop();
  });

  it('makes every old room a library room that behaves as before, and holds each kind to its shape', async () => {
    const migrations = loadMigrations();
    const before = migrations.slice(
      0,
      migrations.findIndex((migration) => migration.name.startsWith('0143_')),
    );
    expect(await migrateToLatest(migrator.db, before)).toMatchObject({ kind: 'migrated' });

    const created = new Date('2026-12-01T10:00:00Z');
    const rooms = [
      { roomId: randomUUID(), slug: 'old-open-room', rule: 'open', status: 'open' },
      { roomId: randomUUID(), slug: 'old-paused-room', rule: 'invite_only', status: 'paused' },
    ] as const;
    for (const room of rooms)
      await sql`insert into rooms.rooms (room_id, slug, name, description, topic_kind, topic_id, join_rule, status, created_at)
        values (${room.roomId}::uuid, ${room.slug}, ${room.slug}, 'A room made before kinds', 'system', 'machine-learning',
          ${room.rule}, ${room.status}, ${created})`.execute(handle.db);
    const accountId = randomUUID();
    await sql`insert into identity.accounts (id) values (${accountId}::uuid)`.execute(handle.db);
    await sql`insert into rooms.members (room_id, account_id, role, joined_at)
      values (${rooms[0].roomId}::uuid, ${accountId}::uuid, 'moderator', ${created})`.execute(handle.db);

    // Through 0143 only: the next migration lets `join_rule` be null (and PR 9 drops it), and this test reads and writes it as 0143 left it.
    const through = migrations.slice(
      0,
      migrations.findIndex((migration) => migration.name.startsWith('0144_')),
    );
    const rest = await migrateToLatest(migrator.db, through);
    expect(rest).toMatchObject({ kind: 'migrated' });
    expect(rest.kind === 'migrated' && rest.applied).toContain('0143_room_kinds_private');

    // Raw SQL: the generated types describe the schema after 0144, which has more columns than these.
    const after = (
      await sql<
        Record<string, unknown>
      >`select slug, kind, maker_account_id, invites_open, topic_kind, topic_id, status, join_rule
        from rooms.rooms order by slug`.execute(handle.db)
    ).rows;
    expect(after).toEqual([
      {
        slug: 'old-open-room',
        kind: 'library',
        maker_account_id: null,
        invites_open: true,
        topic_kind: 'system',
        topic_id: 'machine-learning',
        status: 'open',
        join_rule: 'open',
      },
      {
        slug: 'old-paused-room',
        kind: 'library',
        maker_account_id: null,
        invites_open: true,
        topic_kind: 'system',
        topic_id: 'machine-learning',
        status: 'paused',
        // Kept, and read by nothing: migration 0144 lets it be null and PR 9 drops it.
        join_rule: 'invite_only',
      },
    ]);
    // The member and the moderator role of an old room are untouched.
    expect(await handle.db.selectFrom('rooms.members').select(['account_id', 'role']).execute()).toEqual([
      { account_id: accountId, role: 'moderator' },
    ]);

    const insert = (kind: string, fields: { maker?: string | null; topic?: boolean; status?: string }) => {
      const id = randomUUID();
      return sql`insert into rooms.rooms (room_id, slug, name, description, kind, topic_kind, topic_id, maker_account_id, join_rule, status, created_at)
        values (${id}::uuid, ${`room-${id}`}, 'Room', 'A room', ${kind}, ${fields.topic === false ? null : 'system'},
          ${fields.topic === false ? null : 'machine-learning'}, ${fields.maker ?? null}::uuid, 'invite_only', ${fields.status ?? 'open'},
          ${created})`.execute(handle.db);
    };
    // A kind is always named: the default of the column is gone.
    await expect(
      sql`insert into rooms.rooms (room_id, slug, name, description, topic_kind, topic_id, join_rule, created_at)
        values (${randomUUID()}::uuid, 'no-kind-room', 'Room', 'A room', 'system', 'machine-learning', 'open', ${created})`.execute(
        handle.db,
      ),
    ).rejects.toThrow(/kind/);
    await expect(insert('public', { topic: true })).rejects.toThrow(/kind/);
    // A private room: a maker, no topic.
    await insert('private', { maker: accountId, topic: false });
    await expect(insert('private', { topic: false })).rejects.toThrow(/rooms_maker_by_kind/);
    await expect(insert('private', { maker: accountId, topic: true })).rejects.toThrow(/rooms_topic_by_kind/);
    // A room of any other kind: a topic, no maker.
    await expect(insert('library', { maker: accountId, topic: true })).rejects.toThrow(/rooms_maker_by_kind/);
    await expect(insert('engine', { topic: false })).rejects.toThrow(/rooms_topic_by_kind/);
    await insert('engine', { topic: true });
    // A deleted room may have lost its maker with the account, and the status is a closed set.
    await insert('private', { topic: false, status: 'deleted' });
    await expect(insert('library', { topic: true, status: 'gone' })).rejects.toThrow(/rooms_status_check/);
  }, 120_000);
});
