/**
 * Migration 0153 over a database that still holds the public library rooms (#967): a database that stops at the migration before it
 * gets two library rooms with everything that belongs to a room (messages with a reply, a reaction, a mention, a snippet and a Useful
 * mark; members and a moderator; a written cast; a look; a notice; read marks; presence; a sky; a debate; a Watch together session; a
 * receipt; Reel requests; an AI turn, a summary and the room's memory), an engine room and two private rooms, then takes every pending
 * migration as `migrate` does on dev. The library rooms and every row that belongs to them are gone, in an order no foreign key blocks.
 * The engine room and the private rooms keep every row, except that a moderator among their members becomes an ordinary member and a
 * paused room is open. The join rule is gone, and the narrowed checks refuse the old values.
 *
 * The rows are written in SQL: the generated database types describe the schema after 0153.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrateToLatest, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { loadMigrations } from '@knowscroll/migrations';
import { createEmptyDatabase } from '../support/empty-database.js';
import { libraryScroll } from '../support/rooms-feed.js';

const MIGRATION = '0153_rooms_v6_delete_public_rooms';

/** The tables that key a room's rows by the room itself. */
const BY_ROOM = [
  'rooms.members',
  'rooms.discussions',
  'rooms.room_cast',
  'rooms.read_positions',
  'rooms.room_presence',
  'rooms.room_presence_time',
  'rooms.room_identity',
  'rooms.room_memory',
  'rooms.summaries',
  'rooms.ai_turns',
  'rooms.stars',
  'rooms.constellations',
  'rooms.constellation_votes',
  'rooms.watch_sessions',
  'rooms.invitations',
  'rooms.invite_links',
  'rooms.reel_requests',
  'notices.notices',
] as const;

describe('migration 0153 over rooms that include the public library rooms (real PostgreSQL)', () => {
  let empty: Awaited<ReturnType<typeof createEmptyDatabase>>;
  let handle: ReturnType<typeof createDatabase<Database>>;
  let migrator: ReturnType<typeof createDatabase<unknown>>;

  beforeAll(async () => {
    empty = await createEmptyDatabase('migration_0153');
    const settings = {
      url: empty.url,
      applicationName: 'knowscroll-it-migration-0153',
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

  const created = new Date('2026-12-01T10:00:00Z');
  const minutes = (n: number) => new Date(created.getTime() + n * 60_000);
  const run = (query: ReturnType<typeof sql>) => query.execute(handle.db);
  const count = async (table: string, where = sql`true`) =>
    Number(
      (await sql<{ n: string }>`select count(*)::text as n from ${sql.table(table)} where ${where}`.execute(handle.db))
        .rows[0]!.n,
    );

  /** A room's rows in every table that keys them by room, discussion, message or session, as one number for each table. */
  async function rowsOf(roomId: string): Promise<Record<string, number>> {
    const room = sql`room_id = ${roomId}::uuid`;
    const discussions = sql`discussion_id in (select discussion_id from rooms.discussions where room_id = ${roomId}::uuid)`;
    const messages = sql`message_id in (select message.message_id from rooms.messages message
      join rooms.discussions discussion on discussion.discussion_id = message.discussion_id where discussion.room_id = ${roomId}::uuid)`;
    const found: Record<string, number> = { 'rooms.rooms': await count('rooms.rooms', room) };
    for (const table of BY_ROOM) found[table] = await count(table, room);
    for (const table of [
      'rooms.messages',
      'rooms.message_reactions',
      'rooms.message_mentions',
      'rooms.discussion_reads',
      'rooms.post_votes',
      'rooms.debates',
      'rooms.debate_votes',
      'rooms.typing_holds',
    ])
      found[table] = await count(table, discussions);
    found['rooms.message_snippets'] = await count('rooms.message_snippets', messages);
    found['rooms.message_useful'] = await count('rooms.message_useful', messages);
    found['rooms.watch_viewers'] = await count(
      'rooms.watch_viewers',
      sql`session_id in (select session_id from rooms.watch_sessions where room_id = ${roomId}::uuid)`,
    );
    found['receipts.shared_commands'] = await count(
      'receipts.shared_commands',
      sql`scope_kind = 'rooms_room' and scope_id = ${roomId}::uuid`,
    );
    return found;
  }

  interface Room {
    readonly roomId: string;
    readonly generalId: string;
    readonly topicId: string;
    readonly messageId: string;
  }

  /** A room with a row in every table a room has one in, as a room of this kind holds them. */
  async function room(input: {
    kind: 'library' | 'engine' | 'private';
    slug: string;
    asha: string;
    ravi: string;
    guest: string;
    scroll: string;
    moderator?: boolean;
    paused?: boolean;
  }): Promise<Room> {
    const { asha, ravi, guest, kind } = input;
    const roomId = randomUUID();
    const [generalId, topicId, derivedId, debateId] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const [m1, m2, m3, mAi] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as [
      string,
      string,
      string,
      string,
    ];
    const turnId = randomUUID();
    const hasTopic = kind !== 'private';
    await run(sql`
      insert into rooms.rooms (room_id, slug, name, description, kind, topic_kind, topic_id, maker_account_id, join_rule, status,
        made_for, opened_at, created_at)
      values (${roomId}::uuid, ${input.slug}, ${input.slug}, 'A room', ${kind}, ${hasTopic ? 'system' : null},
        ${hasTopic ? 'machine-learning' : null}, ${kind === 'private' ? asha : null}::uuid,
        ${kind === 'library' ? 'open' : 'invite_only'}, ${input.paused === true ? 'paused' : 'open'},
        ${kind === 'engine' ? 5 : null}::integer, ${kind === 'engine' ? created : null}::timestamptz, ${created})`);
    await run(sql`
      insert into rooms.members (room_id, account_id, role, joined_at)
      values (${roomId}::uuid, ${asha}::uuid, ${input.moderator === true ? 'moderator' : 'member'}, ${created}),
        (${roomId}::uuid, ${ravi}::uuid, 'member', ${minutes(1)})`);
    await run(sql`
      insert into rooms.members (room_id, account_id, role, joined_at, ended_at, ended_by)
      values (${roomId}::uuid, ${guest}::uuid, 'member', ${minutes(1)}, ${minutes(50)}, 'left')`);
    await run(sql`
      insert into rooms.invitations (room_id, invitee_account_id, inviter_account_id, created_at)
      values (${roomId}::uuid, ${guest}::uuid, ${asha}::uuid, ${minutes(2)})`);
    await run(sql`
      insert into rooms.invite_links (link_id, room_id, token_hash, created_by_account_id, created_at, expires_at)
      values (${randomUUID()}::uuid, ${roomId}::uuid, ${randomBytes(32)}, ${asha}::uuid, ${minutes(2)}, ${minutes(60 * 24)})`);
    if (kind !== 'private')
      await run(sql`
        insert into rooms.room_cast (room_id, resident_id, role, name, voice, interests, colour, position, written_at, written_by)
        values (${roomId}::uuid, 'r1', 'explainer', 'Nova', 'Explains plainly.', array['Plain explanations'], 'sun', 1, ${created},
            ${kind === 'library' ? 'library' : 'operator'}),
          (${roomId}::uuid, 'r2', 'skeptic', 'Halley', 'Asks what a claim rests on.', array['Strong claims'], 'lilac', 2, ${created},
            ${kind === 'library' ? 'library' : 'operator'})`);
    await run(sql`
      insert into rooms.room_identity (room_id, revision, kit, kit_version, model, role_version, proposed_at)
      values (${roomId}::uuid, 1, '{}'::jsonb, 'station-kit.v1', 'fixture', 'kit.1', ${created})`);

    // General: a message, a reply to it, a card with a snippet and a Useful mark.
    await run(sql`
      insert into rooms.discussions (discussion_id, room_id, title, kind, last_sequence, last_change_sequence, last_activity_at, created_at)
      values (${generalId}::uuid, ${roomId}::uuid, 'General', 'general', 3, 3, ${minutes(12)}, ${created})`);
    const person = (
      id: string,
      at: number,
      by: string,
      sequence: number,
      body: string | null,
      replyTo: number | null,
    ) =>
      run(sql`
        insert into rooms.messages (discussion_id, sequence, message_id, change_sequence, command_id, author_kind, author_account_id,
          recorded_at, body_text, asset_id, asset_revision, reply_to_sequence)
        values (${generalId}::uuid, ${sequence}, ${id}::uuid, ${sequence}, ${randomUUID()}::uuid, 'person', ${by}::uuid, ${minutes(at)},
          ${body}, ${body === null ? input.scroll : null}::uuid, ${body === null ? 1 : null}::integer, ${replyTo}::bigint)`);
    await person(m1, 10, asha, 1, 'Welcome in', null);
    await person(m2, 11, ravi, 2, 'Thanks @asha', 1);
    await person(m3, 12, asha, 3, null, null);
    await run(sql`
      insert into rooms.message_reactions (discussion_id, message_sequence, account_id, kind, reacted_at)
      values (${generalId}::uuid, 1, ${ravi}::uuid, 'heart', ${minutes(13)})`);
    await run(sql`
      insert into rooms.message_mentions (discussion_id, message_sequence, start_at, length, target_kind, account_id)
      values (${generalId}::uuid, 2, 7, 5, 'person', ${asha}::uuid)`);
    await run(sql`
      insert into rooms.message_snippets (message_id, kind, start_ms, end_ms) values (${m3}::uuid, 'reel_range', 0, 1000)`);
    await run(sql`
      insert into rooms.message_useful (message_id, account_id, marked_at) values (${m1}::uuid, ${ravi}::uuid, ${minutes(14)})`);
    await run(sql`
      insert into rooms.discussion_reads (discussion_id, account_id, read_at, read_through_sequence)
      values (${generalId}::uuid, ${asha}::uuid, ${minutes(15)}, 3)`);
    await run(
      sql`insert into rooms.typing_holds (discussion_id, held_until) values (${generalId}::uuid, ${minutes(16)})`,
    );

    // A topic that began from a message of General, with a resident's answer, the turn that wrote it and a vote.
    await run(sql`
      insert into rooms.discussions (discussion_id, room_id, title, kind, started_by_account_id, origin_message_id, title_derived,
        last_sequence, last_change_sequence, last_activity_at, created_at)
      values (${topicId}::uuid, ${roomId}::uuid, 'Welcome in', 'topic', ${asha}::uuid, ${m1}::uuid, true, 1, 1, ${minutes(20)}, ${minutes(20)})`);
    await run(sql`
      insert into rooms.messages (discussion_id, sequence, message_id, change_sequence, author_kind, resident_id, ai_kind, recorded_at,
        body_text)
      values (${topicId}::uuid, 1, ${mAi}::uuid, 1, 'ai', 'r1', 'explanation', ${minutes(21)}, 'A short walk through the idea')`);
    await run(sql`
      insert into rooms.ai_turns (turn_id, room_id, discussion_id, resident_id, requested_by_account_id, command_id, state, created_at,
        settled_at, message_id, role_version, prompt_version, model, dispatched, trigger, decided_by, ask_kind)
      values (${turnId}::uuid, ${roomId}::uuid, ${topicId}::uuid, 'r1', ${asha}::uuid, ${randomUUID()}::uuid, 'completed', ${minutes(20)},
        ${minutes(21)}, ${mAi}::uuid, 'role.1', 'prompt.1', 'fixture', true, 'asked', 'asked_bounds', 'ask')`);
    await run(sql`
      insert into rooms.post_votes (discussion_id, account_id, voted_at) values (${topicId}::uuid, ${ravi}::uuid, ${minutes(22)})`);

    // A debate and its vote, and a topic with no message.
    await run(sql`
      insert into rooms.discussions (discussion_id, room_id, title, kind, tag, started_by_account_id, last_activity_at, created_at)
      values (${debateId}::uuid, ${roomId}::uuid, 'Tabs or spaces', 'topic', 'debate', ${asha}::uuid, ${minutes(23)}, ${minutes(23)})`);
    await run(sql`
      insert into rooms.debates (discussion_id, side_a, side_b, closes_at, state)
      values (${debateId}::uuid, 'Tabs', 'Spaces', ${minutes(60 * 24)}, 'open')`);
    await run(sql`
      insert into rooms.debate_votes (discussion_id, account_id, side, voted_at) values (${debateId}::uuid, ${ravi}::uuid, 'a', ${minutes(24)})`);
    await run(sql`
      insert into rooms.discussions (discussion_id, room_id, title, kind, last_activity_at, created_at)
      values (${derivedId}::uuid, ${roomId}::uuid, 'An empty topic', 'topic', ${minutes(25)}, ${minutes(25)})`);

    // What the room's residents wrote and remember, its sky, presence, Watch together and what was said to the engine.
    await run(sql`
      insert into rooms.summaries (summary_id, room_id, resident, window_no, covers_from, covers_through, state, body, created_at, settled_at,
        role_version, prompt_version, model, dispatched)
      values (${randomUUID()}::uuid, ${roomId}::uuid, 'r1', 1, ${minutes(0)}, ${minutes(30)}, 'ready', 'What was said', ${minutes(31)},
        ${minutes(31)}, 'role.1', 'prompt.1', 'fixture', true)`);
    await run(sql`
      insert into rooms.room_memory (room_id, state, source, body, covers_from, covers_through, messages_read, turn_id, updated_at)
      values (${roomId}::uuid, 'ready', 'derived', 'What the room remembers', ${minutes(0)}, ${minutes(30)}, 4, ${turnId}::uuid, ${minutes(32)})`);
    await run(sql`
      insert into rooms.stars (room_id, star_id, constellation_no, act, source_key, earned_at, earned_on)
      values (${roomId}::uuid, ${randomUUID()}::uuid, 1, 'answer_useful', ${m2}, ${minutes(33)}, ${minutes(33)})`);
    await run(sql`
      insert into rooms.constellations (room_id, no, candidates, completed_at, vote_closes_at)
      values (${roomId}::uuid, 1, array['The Lamp', 'The Kite', 'The Loom'], ${minutes(34)}, ${minutes(60 * 24)})`);
    await run(sql`
      insert into rooms.constellation_votes (room_id, no, account_id, candidate, voted_at)
      values (${roomId}::uuid, 1, ${asha}::uuid, 0, ${minutes(35)})`);
    await run(sql`
      insert into rooms.read_positions (room_id, account_id, here_until) values (${roomId}::uuid, ${asha}::uuid, ${minutes(40)})`);
    await run(sql`
      insert into rooms.room_presence (room_id, account_id, last_seen_at) values (${roomId}::uuid, ${asha}::uuid, ${minutes(41)})`);
    await run(sql`
      insert into rooms.room_presence_time (room_id, day, present_ms) values (${roomId}::uuid, '2026-12-01', 60000)`);
    const sessionId = randomUUID();
    await run(sql`
      insert into rooms.watch_sessions (session_id, room_id, asset_id, asset_revision, title, duration_ms, starts_at, started_by)
      values (${sessionId}::uuid, ${roomId}::uuid, ${randomUUID()}::uuid, 1, 'A Reel', 60000, ${minutes(42)}, ${asha}::uuid)`);
    await run(sql`insert into rooms.watch_viewers (session_id, account_id) values (${sessionId}::uuid, ${ravi}::uuid)`);
    await run(sql`
      insert into receipts.shared_commands (scope_kind, scope_id, actor_account_id, operation, command_id, request_hash, outcome)
      values ('rooms_room', ${roomId}::uuid, ${asha}::uuid, 'rooms.room-join', ${randomUUID()}::uuid, ${'0'.repeat(64)}, '{}'::jsonb)`);
    await run(sql`
      insert into notices.notices (notice_id, account_id, kind, room_id, discussion_id, message_sequence, actor_account_id, created_at)
      values (${randomUUID()}::uuid, ${asha}::uuid, 'mention', ${roomId}::uuid, ${generalId}::uuid, 2, ${ravi}::uuid, ${minutes(43)})`);
    // A report names the room and the message but holds no foreign key to either.
    await run(sql`
      insert into feedback.reports (report_id, reporter_account_id, kind, category, target_kind, message_id, room_id, reported_account_id,
        created_at)
      values (${randomUUID()}::uuid, ${ravi}::uuid, 'abuse', 'spam', 'room_message', ${m1}::uuid, ${roomId}::uuid, ${asha}::uuid, ${minutes(44)})`);
    // Two Reel requests: one that failed before the engine (deleted with the room), one whose attempt is still open.
    const request = (recipe: string, state: 'failed' | 'making') =>
      run(sql`
        insert into rooms.reel_requests (request_id, room_id, discussion_id, message_id, account_id, scroll_asset_id, scroll_revision,
          recipe_key, state, attempt_id, failure_code, day, created_at, updated_at)
        values (${randomUUID()}::uuid, ${roomId}::uuid, ${generalId}::uuid, ${m3}::uuid, ${asha}::uuid, ${input.scroll}::uuid, 1,
          ${`${recipe}:${input.slug}`}, ${state}, ${state === 'making' ? randomUUID() : null}::uuid,
          ${state === 'failed' ? 'refused' : null}, '2026-12-01', ${minutes(45)}, ${minutes(45)})`);
    await request('failed-recipe', 'failed');
    await request('open-recipe', 'making');
    return { roomId, generalId, topicId, messageId: m1 };
  }

  it('deletes the public rooms with everything that belongs to them, keeps the others, drops the join rule and narrows the checks', async () => {
    const migrations = loadMigrations();
    const before = migrations.slice(
      0,
      migrations.findIndex((migration) => migration.name === MIGRATION),
    );
    // The database stops just before this migration, whatever number the one before it has.
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((migration) => migration.name < MIGRATION)).toBe(true);
    expect(await migrateToLatest(migrator.db, before)).toMatchObject({ kind: 'migrated' });

    const [asha, ravi, guest] = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of [asha, ravi, guest]) await handle.db.insertInto('identity.accounts').values({ id }).execute();
    const scroll = await libraryScroll(handle.db, 'A Scroll a room quoted', 5);
    const people = { asha, ravi, guest, scroll };

    const [libraryA, libraryB] = [
      await room({ kind: 'library', slug: 'old-library-a', moderator: true, ...people }),
      await room({ kind: 'library', slug: 'old-library-b', ...people }),
    ];
    const engine = await room({ kind: 'engine', slug: 'engine-room', ...people });
    const privateRoom = await room({ kind: 'private', slug: 'private-room', ...people });
    const oddRoom = await room({ kind: 'private', slug: 'private-odd', moderator: true, paused: true, ...people });

    const kept = { engine: await rowsOf(engine.roomId), private: await rowsOf(privateRoom.roomId) };
    const library = [await rowsOf(libraryA.roomId), await rowsOf(libraryB.roomId)];
    // The fixture is the whole point: every table has something to delete in each public room.
    for (const rows of library) expect(Object.entries(rows).filter(([, rowCount]) => rowCount === 0)).toEqual([]);
    const reportsBefore = await count('feedback.reports');
    expect(reportsBefore).toBe(5);

    const rest = await migrateToLatest(migrator.db, migrations);
    expect(rest).toMatchObject({ kind: 'migrated' });
    expect(rest.kind === 'migrated' && rest.applied).toContain(MIGRATION);

    // Nothing of a public room is left, in any table.
    for (const deleted of [libraryA, libraryB])
      expect(Object.entries(await rowsOf(deleted.roomId)).filter(([, rowCount]) => rowCount !== 0)).toEqual([]);
    expect(await count('rooms.rooms', sql`slug like 'old-library-%'`)).toBe(0);
    // The engine room and the private rooms keep every row.
    expect(await rowsOf(engine.roomId)).toEqual(kept.engine);
    expect(await rowsOf(privateRoom.roomId)).toEqual(kept.private);
    const rooms = await sql<{ slug: string; kind: string; status: string }>`
      select slug, kind, status from rooms.rooms order by slug`.execute(handle.db);
    expect(rooms.rows).toEqual([
      { slug: 'engine-room', kind: 'engine', status: 'open' },
      { slug: 'private-odd', kind: 'private', status: 'open' },
      { slug: 'private-room', kind: 'private', status: 'open' },
    ]);
    // What the rooms hold of their people is as it was; a moderator is an ordinary member.
    expect(
      (
        await sql<{ role: string; n: string }>`
          select role, count(*)::text as n from rooms.members group by role`.execute(handle.db)
      ).rows,
    ).toEqual([{ role: 'member', n: '9' }]);
    expect(await count('rooms.members', sql`room_id = ${oddRoom.roomId}::uuid and role = 'member'`)).toBe(3);
    // A Reel request whose attempt is open keeps its row without the room; the other of a deleted room is gone, and the kept rooms keep both.
    expect(
      (
        await sql<{ state: string; room_id: string | null; discussion_id: string | null; message_id: string | null }>`
          select state, room_id, discussion_id, message_id from rooms.reel_requests
          where recipe_key like '%:old-library-%' order by recipe_key`.execute(handle.db)
      ).rows,
    ).toEqual([
      { state: 'making', room_id: null, discussion_id: null, message_id: null },
      { state: 'making', room_id: null, discussion_id: null, message_id: null },
    ]);
    expect(await count('rooms.reel_requests', sql`room_id = ${engine.roomId}::uuid`)).toBe(2);
    // A report about a message of a deleted room stays: it is the safety team's record and names the room without a foreign key.
    expect(await count('feedback.reports')).toBe(reportsBefore);

    // The join rule is gone, and the checks refuse what only a public room could be, hold or have.
    expect(
      (
        await sql`select 1 from information_schema.columns
          where table_schema = 'rooms' and table_name = 'rooms' and column_name = 'join_rule'`.execute(handle.db)
      ).rows,
    ).toEqual([]);
    await expect(
      sql`update rooms.rooms set kind = 'library' where room_id = ${engine.roomId}::uuid`.execute(handle.db),
    ).rejects.toThrow(/rooms_kind_check/);
    await expect(
      sql`update rooms.rooms set status = 'paused' where room_id = ${engine.roomId}::uuid`.execute(handle.db),
    ).rejects.toThrow(/rooms_status_check/);
    await expect(
      sql`update rooms.members set role = 'moderator' where room_id = ${engine.roomId}::uuid`.execute(handle.db),
    ).rejects.toThrow(/members_role_check/);
    await expect(
      sql`update rooms.room_cast set written_by = 'library' where room_id = ${engine.roomId}::uuid`.execute(handle.db),
    ).rejects.toThrow(/room_cast_written_by_check/);
    // A room is made without a join rule, of either kind that is left.
    await run(sql`
      insert into rooms.rooms (room_id, slug, name, description, kind, maker_account_id, created_at)
      values (${randomUUID()}::uuid, 'made-after', 'Made after', 'A room', 'private', ${asha}::uuid, ${minutes(60)})`);
  });
});
