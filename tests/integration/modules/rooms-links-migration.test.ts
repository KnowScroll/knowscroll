/**
 * Migration 0144 over rooms that already exist (#963, 5b): a database that stops at schema 0143 gets a public room and a private
 * room, then takes every pending migration but the last, as `migrate` does on dev. The rooms keep every column, the stored join rule included: it is
 * still there for a previous binary that inserts it during a deploy, but it may be null now (PR 9 drops it). A room records when it was
 * deleted, the sweep of deleted rooms has its index, and the new table holds a room to one live invite link and a secret of exactly 32
 * bytes.
 *
 * The rooms are written in SQL: the old ones were made when the stored rule was required.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrateToLatest, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { loadMigrations } from '@knowscroll/migrations';
import { createEmptyDatabase } from '../support/empty-database.js';

describe('migration 0144 over existing rooms (real PostgreSQL)', () => {
  let empty: Awaited<ReturnType<typeof createEmptyDatabase>>;
  let handle: ReturnType<typeof createDatabase<Database>>;
  let migrator: ReturnType<typeof createDatabase<unknown>>;

  beforeAll(async () => {
    empty = await createEmptyDatabase('migration_0144');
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

  it('lets the stored join rule be null, keeps every room, records deletions and holds a member to one live link in a room', async () => {
    const migrations = loadMigrations();
    const before = migrations.slice(
      0,
      migrations.findIndex((migration) => migration.name.startsWith('0144_')),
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

    // Every migration except 0153, which deletes the public rooms this test builds.
    const rest = await migrateToLatest(
      migrator.db,
      migrations.slice(
        0,
        migrations.findIndex((migration) => migration.name.startsWith('0153_')),
      ),
    );
    expect(rest).toMatchObject({ kind: 'migrated' });
    expect(rest.kind === 'migrated' && rest.applied).toContain('0144_room_invite_links');

    // The stored rule is still there with its values, and a room may now be made without one; the room's deletion time is new and empty.
    const columns = await sql<{ column_name: string; is_nullable: string }>`
      select column_name, is_nullable from information_schema.columns
      where table_schema = 'rooms' and table_name = 'rooms' and column_name in ('join_rule', 'deleted_at')
      order by column_name`.execute(handle.db);
    expect(columns.rows).toEqual([
      { column_name: 'deleted_at', is_nullable: 'YES' },
      { column_name: 'join_rule', is_nullable: 'YES' },
    ]);
    expect(
      (
        await sql`select slug, kind, maker_account_id, topic_id, join_rule, deleted_at from rooms.rooms order by slug`.execute(
          handle.db,
        )
      ).rows,
    ).toEqual([
      {
        slug: 'old-library-room',
        kind: 'library',
        maker_account_id: null,
        topic_id: 'machine-learning',
        join_rule: 'open',
        deleted_at: null,
      },
      {
        slug: 'old-private-room',
        kind: 'private',
        maker_account_id: accountId,
        topic_id: null,
        join_rule: 'invite_only',
        deleted_at: null,
      },
    ]);
    // The new binary writes no rule, and the previous one still can.
    await sql`insert into rooms.rooms (room_id, slug, name, description, kind, maker_account_id, created_at)
      values (${randomUUID()}::uuid, 'new-private-room', 'Private', 'A room', 'private', ${accountId}::uuid, ${created})`.execute(
      handle.db,
    );
    await sql`insert into rooms.rooms (room_id, slug, name, description, kind, maker_account_id, join_rule, created_at)
      values (${randomUUID()}::uuid, 'previous-binary-room', 'Private', 'A room', 'private', ${accountId}::uuid, 'invite_only', ${created})`.execute(
      handle.db,
    );
    // The sweep reads deleted rooms oldest first, through a partial index that holds no live room.
    const index = await sql<{ indexdef: string }>`
      select indexdef from pg_indexes where schemaname = 'rooms' and indexname = 'rooms_deleted_by_age'`.execute(
      handle.db,
    );
    expect(index.rows).toHaveLength(1);
    expect(index.rows[0]?.indexdef).toMatch(/coalesce\(deleted_at, created_at\).*room_id.*WHERE.*status.*'deleted'/is);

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
