/**
 * Migration 0142 over rooms that already exist (#963, 5b): a database that stops at schema 0141 gets a public room and a private
 * room, then takes every pending migration as `migrate` does on dev. The rooms keep everything but the stored join rule, which is
 * gone, and the new table holds a room to one live invite link and a secret of exactly 32 bytes.
 *
 * The rooms are written in SQL: the generated database types describe the schema after 0142.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrateToLatest, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { loadMigrations } from '@knowscroll/migrations';
import { createEmptyDatabase } from '../support/empty-database.js';

describe('migration 0142 over existing rooms (real PostgreSQL)', () => {
  let empty: Awaited<ReturnType<typeof createEmptyDatabase>>;
  let handle: ReturnType<typeof createDatabase<Database>>;
  let migrator: ReturnType<typeof createDatabase<unknown>>;

  beforeAll(async () => {
    empty = await createEmptyDatabase('migration_0142');
    const settings = {
      url: empty.url,
      applicationName: 'knowscroll-it-migration-0138',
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

  it('drops the stored join rule, keeps every room and holds a member to one live link in a room', async () => {
    const migrations = loadMigrations();
    const before = migrations.slice(
      0,
      migrations.findIndex((migration) => migration.name.startsWith('0142_')),
    );
    expect(await migrateToLatest(migrator.db, before)).toMatchObject({ kind: 'migrated' });

    const created = new Date('2026-12-01T10:00:00Z');
    const accountId = randomUUID();
    await sql`insert into identity.accounts (id) values (${accountId}::uuid)`.execute(handle.db);
    const libraryId = randomUUID();
    const privateId = randomUUID();
    await sql`insert into rooms.rooms (room_id, slug, name, description, kind, topic_kind, topic_id, join_rule, created_at)
      values (${libraryId}::uuid, 'old-library-room', 'Library', 'A room', 'library', 'system', 'machine-learning', 'open', ${created})`.execute(
      handle.db,
    );
    await sql`insert into rooms.rooms (room_id, slug, name, description, kind, maker_account_id, join_rule, created_at)
      values (${privateId}::uuid, 'old-private-room', 'Private', 'A room', 'private', ${accountId}::uuid, 'invite_only', ${created})`.execute(
      handle.db,
    );

    const rest = await migrateToLatest(migrator.db, migrations);
    expect(rest).toMatchObject({ kind: 'migrated' });
    expect(rest.kind === 'migrated' && rest.applied).toContain('0142_room_invite_links');

    // The stored rule is gone; every other column of both rooms is as it was.
    const columns = await sql<{ column_name: string }>`
      select column_name from information_schema.columns where table_schema = 'rooms' and table_name = 'rooms'`.execute(
      handle.db,
    );
    expect(columns.rows.map((row) => row.column_name)).not.toContain('join_rule');
    expect(
      await handle.db
        .selectFrom('rooms.rooms')
        .select(['slug', 'kind', 'maker_account_id', 'topic_id'])
        .orderBy('slug')
        .execute(),
    ).toEqual([
      { slug: 'old-library-room', kind: 'library', maker_account_id: null, topic_id: 'machine-learning' },
      { slug: 'old-private-room', kind: 'private', maker_account_id: accountId, topic_id: null },
    ]);

    const otherAccountId = randomUUID();
    await sql`insert into identity.accounts (id) values (${otherAccountId}::uuid)`.execute(handle.db);
    const link = (
      overrides: { roomId?: string; secret?: Buffer; expires?: Date; revoked?: Date | null; by?: string } = {},
    ) =>
      handle.db
        .insertInto('rooms.invite_links')
        .values({
          link_id: randomUUID(),
          room_id: overrides.roomId ?? privateId,
          token_hash: overrides.secret ?? randomBytes(32),
          created_by_account_id: overrides.by ?? accountId,
          created_at: created,
          expires_at: overrides.expires ?? new Date(created.getTime() + 86_400_000),
          revoked_at: overrides.revoked ?? null,
        })
        .execute();
    await link();
    // A second live link by the same member in the same room is refused; a taken-back one beside it is not, and neither is a live link
    // of another member in that room or of the same member in another room.
    await expect(link()).rejects.toThrow(/invite_links_one_active/);
    await link({ by: otherAccountId });
    await expect(link({ by: otherAccountId })).rejects.toThrow(/invite_links_one_active/);
    await link({ revoked: new Date(created.getTime() + 1000) });
    await link({ roomId: libraryId });
    // A secret is a SHA-256: exactly 32 bytes, and no two links share one.
    await expect(link({ secret: randomBytes(31), revoked: created })).rejects.toThrow(/token_hash/);
    const shared = randomBytes(32);
    await link({ secret: shared, revoked: created });
    await expect(link({ secret: shared, revoked: created })).rejects.toThrow(/token_hash/);
    // A link cannot run out before it was made, or be taken back before it was made.
    await expect(link({ expires: created, revoked: created })).rejects.toThrow(/expires_at|check/);
    await expect(link({ revoked: new Date(created.getTime() - 1) })).rejects.toThrow(/revoked_at|check/);
    // A room that has links cannot be removed from under them.
    await expect(sql`delete from rooms.rooms where room_id = ${privateId}::uuid`.execute(handle.db)).rejects.toThrow(
      /invite_links/,
    );
  }, 120_000);
});
