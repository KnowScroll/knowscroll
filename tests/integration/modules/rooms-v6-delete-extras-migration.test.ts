/**
 * Migration 0139 over rooms that still hold what Rooms v6 deleted (#959): a database that stops at the migration before it gets two rooms with
 * Today and introduction discussions, a scout's find, stars of Spot the flaw and Launch, a moderator's memory text, kits waiting for
 * review and a row in each of the eleven tables the migration drops, then takes every pending migration but the last, as `migrate` does on dev.
 * What belongs to a deleted feature goes, in an order no foreign key blocks. What does not (the room, its General, its other
 * discussions and messages, a resident's find, the stars of a Useful answer and a closed debate) stays and keeps working, and the
 * narrowed checks refuse the old values.
 *
 * The rows are written in SQL: the generated database types describe the schema after 0139.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrateToLatest, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { loadMigrations } from '@knowscroll/migrations';
import { createEmptyDatabase } from '../support/empty-database.js';
import { libraryScroll } from '../support/rooms-feed.js';

const MIGRATION = '0139_rooms_v6_delete_extras';
const DROPPED_TABLES = [
  'rooms.activities',
  'rooms.poll_votes',
  'rooms.rituals',
  'rooms.ritual_solves',
  'rooms.launches',
  'rooms.launch_players',
  'rooms.launch_answers',
  'rooms.scouts',
  'rooms.backdrop_attempts',
  'rooms.room_backdrops',
  'rooms.memory_edits',
] as const;
/** [table, column] pairs that no longer exist. */
const DROPPED_COLUMNS = [
  ['members', 'flair_choice'],
  ['messages', 'agent_owner_account_id'],
  ['discussions', 'intro_inhabitant'],
  ['rooms', 'inhabitants'],
  ['room_identity', 'review_state'],
  ['room_identity', 'reviewed_at'],
  ['room_identity', 'reviewed_by'],
  ['room_memory', 'edited_by_account_id'],
  ['room_memory', 'edited_at'],
] as const;

describe('migration 0139 over rooms that hold the deleted features (real PostgreSQL)', () => {
  let empty: Awaited<ReturnType<typeof createEmptyDatabase>>;
  let handle: ReturnType<typeof createDatabase<Database>>;
  let migrator: ReturnType<typeof createDatabase<unknown>>;

  beforeAll(async () => {
    empty = await createEmptyDatabase('migration_0139');
    const settings = {
      url: empty.url,
      applicationName: 'knowscroll-it-migration-0133',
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
  const exists = async (name: string) =>
    (await sql<{ found: string | null }>`select to_regclass(${name})::text as found`.execute(handle.db)).rows[0]!
      .found !== null;

  async function discussion(input: {
    id: string;
    roomId: string;
    title: string;
    kind: 'general' | 'topic' | 'today' | 'find' | 'intro';
    messages: number;
    tag?: 'question';
    rootAsset?: string;
    origin?: string;
    titleDerived?: boolean;
    intro?: 'explainer';
    startedBy?: string;
  }) {
    await run(sql`
      insert into rooms.discussions (discussion_id, room_id, title, kind, tag, root_asset_id, root_asset_revision,
        origin_message_id, title_derived, intro_inhabitant, started_by_account_id, last_sequence, last_change_sequence,
        last_activity_at, created_at)
      values (${input.id}::uuid, ${input.roomId}::uuid, ${input.title}, ${input.kind}, ${input.tag ?? null},
        ${input.rootAsset ?? null}::uuid, ${input.rootAsset === undefined ? null : 1}::integer, ${input.origin ?? null}::uuid,
        ${input.titleDerived ?? false}, ${input.intro ?? null}, ${input.startedBy ?? null}::uuid, ${input.messages},
        ${input.messages}, ${created}, ${created})`);
  }

  async function message(input: {
    id: string;
    discussionId: string;
    sequence: number;
    at: Date;
    text: string;
    by?: string;
    kind?: 'person' | 'ai' | 'agent';
    card?: string;
    agentOwner?: string;
    trigger?: 'feed_find' | 'scout_find';
  }) {
    const kind = input.kind ?? 'person';
    await run(sql`
      insert into rooms.messages (discussion_id, sequence, message_id, change_sequence, command_id, author_kind,
        author_account_id, inhabitant, ai_kind, recorded_at, body_text, asset_id, asset_revision, agent_owner_account_id, trigger)
      values (${input.discussionId}::uuid, ${input.sequence}, ${input.id}::uuid, ${input.sequence},
        ${kind === 'person' ? randomUUID() : null}::uuid, ${kind}, ${kind === 'person' ? (input.by ?? null) : null}::uuid,
        ${kind === 'ai' ? 'explainer' : null}, ${kind === 'person' ? null : 'find'}, ${input.at},
        ${input.card === undefined ? input.text : null}, ${input.card ?? null}::uuid, ${input.card === undefined ? null : 1}::integer,
        ${input.agentOwner ?? null}::uuid, ${input.trigger ?? null})`);
  }

  it('deletes what belongs to the removed features in order, keeps the rest, drops the tables and narrows the checks', async () => {
    const migrations = loadMigrations();
    const before = migrations.slice(
      0,
      migrations.findIndex((migration) => migration.name === MIGRATION),
    );
    // The database stops just before this migration, whatever number the one before it has.
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((migration) => migration.name < MIGRATION)).toBe(true);
    expect(await migrateToLatest(migrator.db, before)).toMatchObject({ kind: 'migrated' });

    const [asha, ravi, owner] = [randomUUID(), randomUUID(), randomUUID()];
    for (const id of [asha, ravi, owner]) await handle.db.insertInto('identity.accounts').values({ id }).execute();
    // Two library Scrolls: one a scout found, one a resident found.
    const scoutAsset = await libraryScroll(handle.db, 'A Scroll a scout found', 5);
    const residentAsset = await libraryScroll(handle.db, 'A Scroll a resident found', 6);

    const [roomA, roomB] = [randomUUID(), randomUUID()];
    for (const [id, slug] of [
      [roomA, 'v6-room-a'],
      [roomB, 'v6-room-b'],
    ] as const)
      await run(sql`
        insert into rooms.rooms (room_id, slug, name, description, topic_kind, topic_id, join_rule, created_at)
        values (${id}::uuid, ${slug}, ${slug}, 'A room before the deletions', 'system', 'machine-learning', 'open', ${created})`);
    await run(sql`
      insert into rooms.members (room_id, account_id, role, joined_at, flair_choice)
      values (${roomA}::uuid, ${asha}::uuid, 'moderator', ${created}, 'first_answer')`);

    // --- Room A: General and a question topic stay; Today, an introduction and a scout's find go.
    const [general, today, intro, question, derived, scoutFind, residentFind] = Array.from({ length: 7 }, () =>
      randomUUID(),
    );
    const m = Object.fromEntries(
      ['general1', 'today1', 'today2', 'intro1', 'q1', 'q2', 'derived1', 'scout1', 'scout2', 'resident1'].map(
        (name) => [name, randomUUID()],
      ),
    ) as Record<string, string>;
    await discussion({ id: general!, roomId: roomA, title: 'General', kind: 'general', messages: 1 });
    await message({
      id: m['general1']!,
      discussionId: general!,
      sequence: 1,
      at: minutes(180),
      text: 'Welcome',
      by: asha,
    });
    await discussion({ id: today!, roomId: roomA, title: 'Today', kind: 'today', messages: 2 });
    await message({
      id: m['today1']!,
      discussionId: today!,
      sequence: 1,
      at: minutes(30),
      text: 'Words in Today',
      by: ravi,
    });
    await message({
      id: m['today2']!,
      discussionId: today!,
      sequence: 2,
      at: minutes(31),
      text: '',
      by: ravi,
      card: scoutAsset,
    });
    await run(sql`
      insert into rooms.message_snippets (message_id, kind, start_ms, end_ms)
      values (${m['today2']!}::uuid, 'reel_range', 0, 1000)`);
    await run(sql`
      insert into rooms.message_useful (message_id, account_id, marked_at) values (${m['today1']!}::uuid, ${asha}::uuid, ${minutes(32)})`);
    await run(
      sql`insert into rooms.post_votes (discussion_id, account_id, voted_at) values (${today!}::uuid, ${asha}::uuid, ${minutes(33)})`,
    );
    await run(sql`
      insert into rooms.ai_turns (turn_id, room_id, discussion_id, inhabitant, requested_by_account_id, command_id, state, created_at,
        trigger, decided_by, ask_kind)
      values (${randomUUID()}::uuid, ${roomA}::uuid, ${today!}::uuid, 'explainer', ${asha}::uuid, ${randomUUID()}::uuid, 'queued',
        ${minutes(34)}, 'asked', 'asked_bounds', 'ask')`);
    await discussion({
      id: intro!,
      roomId: roomA,
      title: 'Meet Nova',
      kind: 'intro',
      messages: 1,
      intro: 'explainer',
      startedBy: asha,
    });
    await message({
      id: m['intro1']!,
      discussionId: intro!,
      sequence: 1,
      at: minutes(40),
      text: 'Hi, I am Nova',
      kind: 'ai',
    });
    await discussion({
      id: question!,
      roomId: roomA,
      title: 'Why is the sky dark?',
      kind: 'topic',
      tag: 'question',
      messages: 2,
      startedBy: asha,
    });
    await message({
      id: m['q1']!,
      discussionId: question!,
      sequence: 1,
      at: minutes(60),
      text: 'Why is it?',
      by: asha,
    });
    await message({
      id: m['q2']!,
      discussionId: question!,
      sequence: 2,
      at: minutes(61),
      text: 'Because of the expansion',
      by: ravi,
    });
    await run(sql`
      insert into rooms.message_useful (message_id, account_id, marked_at) values (${m['q2']!}::uuid, ${asha}::uuid, ${minutes(62)})`);
    // A topic that began from a message in Today: it stays, without the link, under the neutral title.
    await discussion({
      id: derived!,
      roomId: roomA,
      title: 'Words in Today',
      kind: 'topic',
      messages: 0,
      origin: m['today1']!,
      titleDerived: true,
      startedBy: ravi,
    });
    // A scout's find: a find with a scout's note and a person's reply, and the turn that wrote the note.
    await discussion({
      id: scoutFind!,
      roomId: roomA,
      title: 'A Scroll a scout found',
      kind: 'find',
      messages: 2,
      rootAsset: scoutAsset,
    });
    await message({
      id: m['scout1']!,
      discussionId: scoutFind!,
      sequence: 1,
      at: minutes(90),
      text: 'Worth a look',
      kind: 'agent',
      agentOwner: owner,
      trigger: 'scout_find',
    });
    await message({
      id: m['scout2']!,
      discussionId: scoutFind!,
      sequence: 2,
      at: minutes(91),
      text: 'Thanks',
      by: ravi,
    });
    await run(sql`
      insert into rooms.ai_turns (turn_id, room_id, discussion_id, requested_by_account_id, state, created_at, settled_at, message_id,
        role_version, prompt_version, model, dispatched, trigger, decided_by, find_asset_id, find_asset_revision)
      values (${randomUUID()}::uuid, ${roomA}::uuid, ${scoutFind!}::uuid, ${owner}::uuid, 'completed', ${minutes(90)}, ${minutes(90)},
        ${m['scout1']!}::uuid, 'scout.1', 'p', 'fixture', true, 'scout_find', 'caps_clear', ${scoutAsset}::uuid, 1)`);
    // A resident's find stays, with its turn.
    await discussion({
      id: residentFind!,
      roomId: roomA,
      title: 'A Scroll a resident found',
      kind: 'find',
      messages: 1,
      rootAsset: residentAsset,
    });
    await message({
      id: m['resident1']!,
      discussionId: residentFind!,
      sequence: 1,
      at: minutes(100),
      text: 'A short walk through the idea',
      kind: 'ai',
      trigger: 'feed_find',
    });
    await run(sql`
      insert into rooms.ai_turns (turn_id, room_id, discussion_id, inhabitant, state, created_at, settled_at, message_id, role_version,
        prompt_version, model, dispatched, trigger, decided_by, find_asset_id, find_asset_revision)
      values (${randomUUID()}::uuid, ${roomA}::uuid, ${residentFind!}::uuid, 'explainer', 'completed', ${minutes(100)}, ${minutes(100)},
        ${m['resident1']!}::uuid, 'feed.1', 'p', 'fixture', true, 'feed_find', 'caps_clear', ${residentAsset}::uuid, 1)`);

    // --- Room B: its own Today, a derived memory that read it, and seven answer stars with a named constellation.
    const [generalB, todayB, mB] = [randomUUID(), randomUUID(), randomUUID()];
    await discussion({ id: generalB, roomId: roomB, title: 'General', kind: 'general', messages: 0 });
    await discussion({ id: todayB, roomId: roomB, title: 'Today', kind: 'today', messages: 1 });
    await message({ id: mB, discussionId: todayB, sequence: 1, at: minutes(30), text: 'Today in room B', by: asha });
    await run(sql`
      insert into rooms.room_memory (room_id, state, source, body, covers_from, covers_through, messages_read, updated_at)
      values (${roomB}::uuid, 'ready', 'derived', 'What room B remembers', ${minutes(0)}, ${minutes(60)}, 3, ${minutes(61)})`);

    // --- Stars. Room A: nine, three of them of removed acts, the first constellation finished and named, a vote on its name.
    const acts = [
      ['answer_useful', 1],
      ['daily_solved', 1],
      ['answer_useful', 1],
      ['debate_closed', 1],
      ['launch_finished', 1],
      ['answer_useful', 1],
      ['answer_useful', 1],
      ['answer_useful', 2],
      ['daily_solved', 2],
    ] as const;
    for (const [index, [act, no]] of acts.entries())
      await run(sql`
        insert into rooms.stars (star_id, room_id, act, source_key, earned_at, earned_on, constellation_no)
        values (${randomUUID()}::uuid, ${roomA}::uuid, ${act}, ${randomUUID()}::uuid, ${minutes(200 + index)}, '2026-12-01', ${no})`);
    for (let index = 0; index < 7; index++)
      await run(sql`
        insert into rooms.stars (star_id, room_id, act, source_key, earned_at, earned_on, constellation_no)
        values (${randomUUID()}::uuid, ${roomB}::uuid, 'answer_useful', ${randomUUID()}::uuid, ${minutes(200 + index)}, '2026-12-01', 1)`);
    for (const roomId of [roomA, roomB]) {
      await run(sql`
        insert into rooms.constellations (room_id, no, completed_at, candidates, vote_closes_at, name, named_at)
        values (${roomId}::uuid, 1, ${minutes(210)}, array['The Lantern', 'The Kite', 'The Ferry'], ${minutes(1650)}, 'The Kite', ${minutes(1651)})`);
      await run(sql`
        insert into rooms.constellation_votes (room_id, no, account_id, candidate, voted_at)
        values (${roomId}::uuid, 1, ${ravi}::uuid, 1, ${minutes(220)})`);
    }

    // --- Words derived from what is about to go, and one that is not.
    for (const [windowNo, from, through] of [
      [1, 0, 60],
      [2, 120, 240],
    ] as const)
      await run(sql`
        insert into rooms.summaries (summary_id, room_id, resident, window_no, covers_from, covers_through, state, body, role_version,
          model, dispatched, created_at, settled_at)
        values (${randomUUID()}::uuid, ${roomA}::uuid, 'skeptic', ${windowNo}, ${minutes(from)}, ${minutes(through)}, 'ready', 'a summary',
          'ci-role', 'ci-model', true, ${minutes(through)}, ${minutes(through)})`);
    await run(sql`
      insert into rooms.room_memory (room_id, state, source, body, messages_read, edited_by_account_id, edited_at, updated_at)
      values (${roomA}::uuid, 'ready', 'moderator', 'A moderator wrote this.', 0, ${asha}::uuid, ${minutes(50)}, ${minutes(50)})`);
    await run(sql`
      insert into rooms.memory_edits (edit_id, room_id, by_account_id, action, body_sha256, at)
      values (${randomUUID()}::uuid, ${roomA}::uuid, ${asha}::uuid, 'replace', ${'a'.repeat(64)}, ${minutes(50)})`);

    // --- Kits: one superseded, one approved, one waiting.
    for (const [revision, state] of [
      [1, 'superseded'],
      [2, 'approved'],
      [3, 'pending'],
    ] as const)
      await run(sql`
        insert into rooms.room_identity (room_id, revision, kit, kit_version, review_state, role_version, model, proposed_at, reviewed_at,
          reviewed_by)
        values (${roomA}::uuid, ${revision}, ${JSON.stringify({ version: 'station-kit.v1', revision })}::jsonb, 'station-kit.v1', ${state},
          'station-kit.2', 'fixture', ${created}, ${state === 'pending' ? null : created}, ${state === 'pending' ? null : 'cli:ci'})`);

    // --- A row in each of the other dropped tables.
    const [activity, deck, launch, attempt] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await run(sql`
      insert into rooms.activities (activity_id, room_id, kind, title, definition, state, created_by_account_id, created_at)
      values (${activity}::uuid, ${roomA}::uuid, 'poll', 'Which one?', '{"options": []}'::jsonb, 'open', ${asha}::uuid, ${created})`);
    await run(sql`
      insert into rooms.poll_votes (activity_id, account_id, option_id, voted_at) values (${activity}::uuid, ${ravi}::uuid, 'o1', ${created})`);
    for (const [id, kind] of [
      [randomUUID(), 'flaw'],
      [deck, 'launch'],
    ] as const)
      await run(sql`
        insert into rooms.rituals (ritual_id, room_id, day, kind, payload, payload_version, state, made_by, created_at)
        values (${id}::uuid, ${roomA}::uuid, '2026-12-01', ${kind}, '{}'::jsonb, 'ritual.v1', 'draft', 'template', ${created})`);
    const ritual = (
      await sql<{ ritual_id: string }>`select ritual_id from rooms.rituals where kind = 'flaw'`.execute(handle.db)
    ).rows[0]!;
    await run(sql`
      insert into rooms.ritual_solves (ritual_id, account_id, picked, correct, solved_at)
      values (${ritual.ritual_id}::uuid, ${ravi}::uuid, 1, true, ${created})`);
    await run(sql`
      insert into rooms.launches (launch_id, room_id, deck_ritual_id, questions, starts_at, created_at, state)
      values (${launch}::uuid, ${roomA}::uuid, ${deck}::uuid, ${JSON.stringify(Array.from({ length: 5 }, () => ({})))}::jsonb, ${created},
        ${created}, 'live')`);
    await run(
      sql`insert into rooms.launch_players (launch_id, account_id, joined_at) values (${launch}::uuid, ${ravi}::uuid, ${created})`,
    );
    await run(sql`
      insert into rooms.launch_answers (launch_id, round, account_id, choice, elapsed_ms, correct, answered_at)
      values (${launch}::uuid, 1, ${ravi}::uuid, 0, 100, true, ${created})`);
    await run(sql`
      insert into rooms.scouts (scout_id, room_id, owner_account_id, interests, cadence, created_at, updated_at)
      values (${randomUUID()}::uuid, ${roomA}::uuid, ${owner}::uuid, array['planet'], 'daily', ${created}, ${created})`);
    await run(sql`
      insert into rooms.backdrop_attempts (attempt_id, room_id, state, model, prompt_sha256, estimate_micro_usd, charge_micro_usd,
        price_source, price_checked_on, requested_by, dispatched_at)
      values (${attempt}::uuid, ${roomA}::uuid, 'dispatched', 'fixture', ${'b'.repeat(64)}, 100, 100, 'https://example.org/price',
        '2026-12-01', 'cli:ci', ${created})`);
    const sha = 'c'.repeat(64);
    await run(sql`
      insert into rooms.room_backdrops (backdrop_id, room_id, attempt_id, media_key, sha256, size_bytes, mime, review_state, created_at)
      values (${randomUUID()}::uuid, ${roomA}::uuid, ${attempt}::uuid, ${`sha256/cc/${sha}.png`}, ${sha}, 10, 'image/png', 'pending', ${created})`);
    expect(await exists('ops.room_faces')).toBe(true);

    // --- The migration.
    // Every migration except 0153, which deletes the public rooms this test builds.
    const rest = await migrateToLatest(
      migrator.db,
      migrations.slice(
        0,
        migrations.findIndex((migration) => migration.name.startsWith('0153_')),
      ),
    );
    expect(rest).toMatchObject({ kind: 'migrated' });
    expect(rest.kind === 'migrated' && rest.applied).toContain(MIGRATION);

    // The tables and the view are gone, and so are the columns.
    for (const table of DROPPED_TABLES) expect(await exists(table), table).toBe(false);
    expect(await exists('ops.room_faces')).toBe(false);
    for (const [table, column] of DROPPED_COLUMNS)
      expect(
        await count(
          'information_schema.columns',
          sql`table_schema = 'rooms' and table_name = ${table} and column_name = ${column}`,
        ),
        `${table}.${column}`,
      ).toBe(0);

    // The rooms, their members and what is not deleted stay.
    expect(await count('rooms.rooms')).toBe(2);
    expect(await count('rooms.members', sql`room_id = ${roomA}::uuid`)).toBe(1);
    const kept = await sql<{ title: string; kind: string; title_derived: boolean; origin_message_id: string | null }>`
      select title, kind, title_derived, origin_message_id from rooms.discussions where room_id = ${roomA}::uuid order by title`.execute(
      handle.db,
    );
    expect(kept.rows).toEqual([
      { title: 'A Scroll a resident found', kind: 'find', title_derived: false, origin_message_id: null },
      // The topic that began in Today keeps its place and loses the link and the words of the message it was named from.
      { title: 'A topic from a message', kind: 'topic', title_derived: false, origin_message_id: null },
      { title: 'General', kind: 'general', title_derived: false, origin_message_id: null },
      { title: 'Why is the sky dark?', kind: 'topic', title_derived: false, origin_message_id: null },
    ]);
    expect(await count('rooms.discussions', sql`room_id = ${roomB}::uuid`)).toBe(1);
    const words = (
      await sql<{ body_text: string }>`select body_text from rooms.messages order by body_text`.execute(handle.db)
    ).rows.map((row) => row.body_text);
    expect(words).toEqual(['A short walk through the idea', 'Because of the expansion', 'Welcome', 'Why is it?']);
    // Snippets, Useful marks, votes and turns of the removed discussions are gone; the mark on the kept answer stays.
    expect(await count('rooms.message_snippets')).toBe(0);
    expect(await count('rooms.message_useful')).toBe(1);
    expect(await count('rooms.post_votes')).toBe(0);
    expect((await sql<{ trigger: string }>`select trigger from rooms.ai_turns`.execute(handle.db)).rows).toEqual([
      { trigger: 'feed_find' },
    ]);

    // Stars: the removed acts are gone, the rest are numbered again seven to a constellation, and a constellation the stars no longer
    // fill goes with its votes. Room B lost no star and keeps its named constellation.
    const starsA = await sql<{ act: string; constellation_no: number }>`
      select act, constellation_no from rooms.stars where room_id = ${roomA}::uuid order by earned_at`.execute(
      handle.db,
    );
    expect(starsA.rows).toEqual(
      ['answer_useful', 'answer_useful', 'debate_closed', 'answer_useful', 'answer_useful', 'answer_useful'].map(
        (act) => ({
          act,
          constellation_no: 1,
        }),
      ),
    );
    expect(await count('rooms.constellations', sql`room_id = ${roomA}::uuid`)).toBe(0);
    expect(await count('rooms.constellation_votes', sql`room_id = ${roomA}::uuid`)).toBe(0);
    expect(await count('rooms.stars', sql`room_id = ${roomB}::uuid`)).toBe(7);
    expect(await count('rooms.constellations', sql`room_id = ${roomB}::uuid`)).toBe(1);
    expect(await count('rooms.constellation_votes', sql`room_id = ${roomB}::uuid`)).toBe(1);

    // Derived words that read a deleted message are erased; a moderator's text is deleted; what read nothing that went stays.
    const summaries = await sql<{ window_no: string; state: string; body: string | null }>`
      select window_no::text, state, body from rooms.summaries order by window_no`.execute(handle.db);
    expect(summaries.rows).toEqual([
      { window_no: '1', state: 'stale', body: null },
      { window_no: '2', state: 'ready', body: 'a summary' },
    ]);
    expect(await count('rooms.room_memory', sql`room_id = ${roomA}::uuid`)).toBe(0);
    expect(
      (
        await sql<{
          state: string;
          body: string | null;
        }>`select state, body from rooms.room_memory where room_id = ${roomB}::uuid`.execute(handle.db)
      ).rows,
    ).toEqual([{ state: 'stale', body: null }]);

    // Only the approved kit is left, and it is the room's highest revision.
    expect(
      (
        await sql<{
          revision: number;
        }>`select revision from rooms.room_identity where room_id = ${roomA}::uuid`.execute(handle.db)
      ).rows,
    ).toEqual([{ revision: 2 }]);

    // The checks refuse what the removed features wrote, and still allow what stays.
    const refusedBy = async (query: ReturnType<typeof sql>, reason: RegExp) => {
      await expect(query.execute(handle.db)).rejects.toThrow(reason);
    };
    const check = /violates check constraint/;
    await refusedBy(
      sql`insert into rooms.discussions (discussion_id, room_id, title, kind, last_activity_at, created_at)
        values (${randomUUID()}::uuid, ${roomA}::uuid, 'Today', 'today', ${created}, ${created})`,
      check,
    );
    await refusedBy(
      sql`insert into rooms.stars (star_id, room_id, act, source_key, earned_at, earned_on, constellation_no)
        values (${randomUUID()}::uuid, ${roomA}::uuid, 'daily_solved', ${randomUUID()}::uuid, ${created}, '2026-12-02', 1)`,
      check,
    );
    await refusedBy(sql`update rooms.messages set author_kind = 'agent' where body_text = 'Welcome'`, check);
    await refusedBy(sql`update rooms.messages set trigger = 'scout_find' where ai_kind = 'find'`, check);
    await refusedBy(sql`update rooms.ai_turns set trigger = 'scout_find'`, check);
    await refusedBy(sql`update rooms.ai_turns set decided_by = 'scout_day'`, check);
    await refusedBy(sql`update rooms.room_memory set source = 'moderator'`, check);
    // A resident's find still holds its asset: a second find turn that reached the provider, for the same asset in the same room, is
    // refused by the index that the migration built again.
    await refusedBy(
      sql`insert into rooms.ai_turns (turn_id, room_id, resident_id, state, created_at, settled_at, dispatched, trigger, decided_by,
          find_asset_id, find_asset_revision)
        values (${randomUUID()}::uuid, ${roomA}::uuid, 'r2', 'failed', ${minutes(500)}, ${minutes(500)}, true, 'feed_find',
          'caps_clear', ${residentAsset}::uuid, 1)`,
      /ai_turns_find_asset/,
    );
    // The migrated database still takes a Useful star and a person's new message.
    await run(sql`
      insert into rooms.stars (star_id, room_id, act, source_key, earned_at, earned_on, constellation_no)
      values (${randomUUID()}::uuid, ${roomA}::uuid, 'answer_useful', ${randomUUID()}::uuid, ${minutes(400)}, '2026-12-02', 1)`);
    await run(sql`
      insert into rooms.messages (discussion_id, sequence, message_id, change_sequence, command_id, author_kind, author_account_id,
        recorded_at, body_text)
      values (${general!}::uuid, 2, ${randomUUID()}::uuid, 2, ${randomUUID()}::uuid, 'person', ${asha}::uuid, ${minutes(400)},
        'After the migration')`);
  }, 180_000);
});
