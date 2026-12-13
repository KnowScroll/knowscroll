/**
 * Idea rooms and the two erasures (#245, D-043, D-051) over real PostgreSQL: deleting an account turns its
 * words in rooms into tombstones and leaves the room to the others; selective Clear keeps the room and
 * only cancels the asks of AI inhabitants that were waiting. CI fixture accounts, fixture model, no provider.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eraseCurrentAccount, exportCurrentPerson } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { engineOperator } from '@knowscroll/backend/modules/rooms/nest-providers';
import { openToEveryone } from '../support/audience.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel } from '../support/fixture-model.js';
import { fixtureRecordingHarness } from '../support/recording-harness.js';
import { clearRecordingPerson, recordingPerson } from '../support/recording-person.js';
import {
  ask,
  joined,
  joinRoom,
  makePrivateRoom,
  markUseful,
  memberView,
  readDiscussion,
  roomWorld,
  say,
  seedRoom,
  setPreferences,
  setPresence,
  earnPresence,
  startTopic,
  startTopicFrom,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { befriend, seedFriend, type Friend } from '../support/talk.js';
import { seedReel } from '../support/thread-fixtures.js';

const version = 'rooms.v1' as const;

describe('idea rooms and erasure (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let boss: ReturnType<typeof createBoss>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_erasure');
    world = await roomWorld(database);
    boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
    await boss.start();
  });
  afterAll(async () => {
    await boss.stop({ graceful: false });
    await world.close();
    await database.drop();
  });

  /** A person created by the real operator sign-in (deletion and Clear need the real lifecycle), with a claimed profile. */
  async function namedPerson(): Promise<Friend> {
    const person = await recordingPerson(database);
    const set = await world.friends.setProfile(person.authority, {
      version: 'sharing.v1',
      commandId: randomUUID(),
      expectedProfileRevision: 0,
      handle: `ci.${person.accountId.replaceAll('-', '').slice(0, 14)}`,
      displayName: 'Fixture person',
    });
    if (set.kind !== 'ok') throw new Error('profile refused');
    const read = await world.friends.readProfile(person.authority);
    if (read.kind !== 'ok' || read.value.status !== 'claimed') throw new Error('profile unreadable');
    return { ...person, person: read.value.person };
  }

  /** Any coarse step: the tests say that there is one, not which. */
  const someStep: unknown = expect.anything();
  const someText: unknown = expect.any(String);

  /** What a fellow member reads about `person` under "Not here now" (absent when the person is not listed there). */
  async function notHereOf(reader: Friend, roomId: string, person: Friend) {
    const read = unwrap(await world.rooms.members(reader.authority, { version, readId: randomUUID(), roomId }));
    if (read.status !== 'ready') throw new Error('expected a ready panel');
    return read.notHere?.find((entry) => entry.person.handle === person.person.handle);
  }

  const countOf = async (table: string, column: string, value: string) =>
    Number(
      (
        await sql<{
          n: string;
        }>`select count(*)::text as n from ${sql.table(table)} where ${sql.ref(column)}::text = ${value}`.execute(
          database.db,
        )
      ).rows[0]?.n ?? 0,
    );

  it('turns a deleted person’s words into tombstones and leaves the room to the others', async () => {
    const { roomId } = await seedRoom(world);
    const erased = await namedPerson();
    const staying = await seedFriend(world.db, world.friends);
    unwrap(await joinRoom(world, erased, roomId));
    unwrap(await joinRoom(world, staying, roomId));
    const reel = await seedReel(world.db, { durationMs: 40_000, title: 'Tokens' });
    const started = unwrap(
      await world.rooms.create(erased.authority, {
        version,
        commandId: randomUUID(),
        roomId,
        start: { kind: 'content', root: { assetId: reel.assetId, assetRevision: 1 } },
      }),
    );
    const discussionId = started.discussionId;
    unwrap(await say(world, erased, roomId, discussionId, 'words that will go'));
    unwrap(
      await world.rooms.send(erased.authority, {
        version,
        commandId: randomUUID(),
        roomId,
        discussionId,
        body: {
          kind: 'snippet',
          target: { assetId: reel.assetId, assetRevision: 1 },
          anchor: { kind: 'reel_range', startMs: 5_000, endMs: 15_000 },
        },
      }),
    );
    unwrap(await say(world, staying, roomId, discussionId, 'words that stay'));
    // An inhabitant answers the person who will leave; its words belong to the room.
    const model = fixtureModel(() => ({
      kind: 'success',
      text: JSON.stringify({
        kind: 'explanation',
        text: 'A tokenizer splits text into pieces a model can count.',
        cites: ['e1'],
      }),
    }));
    const { harness } = fixtureRecordingHarness(database.db, { model });
    const before = world.queued.length;
    unwrap(await ask(world, erased, roomId, discussionId, 'explainer'));
    await world.contribute(harness)(world.queued[before]!);

    const view = await readDiscussion(world, staying, roomId, discussionId);
    if (view.status !== 'ready') throw new Error('expected ready');
    const cursor = view.catchUpCursor;
    expect(view.discussion.startedBy?.displayName).toBe('Fixture person');
    expect(view.messages).toHaveLength(4);

    // The export holds the person's own words and none of anyone else's.
    const exported = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(erased.authority, (scope) =>
      exportCurrentPerson(scope, { accountId: erased.accountId }, openToEveryone),
    );
    if (exported.kind !== 'entered') throw new Error('export refused');
    const section = JSON.stringify(exported.value.sections['rooms']);
    expect(section).toContain('words that will go');
    expect(section).not.toContain('words that stay');
    expect(section).not.toContain('A tokenizer splits');
    expect(JSON.stringify(exported.value.sections['rooms'])).toMatch(/"inhabitantAsks":1/);

    const receiptId = randomUUID();
    const deleting = deleteAccountFor(database.db, boss, {
      eraseAccountData: eraseCurrentAccount,
      lockTimeoutMs: 5_000,
    });
    expect((await deleting.request(erased.authority, { receiptId })).kind).toBe('accepted');
    expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');

    for (const [table, column] of [
      ['rooms.members', 'account_id'],
      ['rooms.messages', 'author_account_id'],
      ['rooms.discussions', 'started_by_account_id'],
      ['rooms.ai_turns', 'requested_by_account_id'],
    ] as const)
      expect(await countOf(table, column, erased.accountId), table).toBe(0);
    expect(
      await world.db.selectFrom('rooms.message_snippets').select('message_id').execute(),
      'the deleted author’s snippet goes with the message',
    ).toEqual([]);

    const after = await readDiscussion(world, staying, roomId, discussionId);
    if (after.status !== 'ready') throw new Error('expected ready');
    // Same places and numbers; the person's words are markers, the others' words and the AI's stay.
    expect(after.messages.map((message) => [message.sequence, message.status])).toEqual([
      [1, 'unavailable'],
      [2, 'unavailable'],
      [3, 'available'],
      [4, 'available'],
    ]);
    expect(after.messages[3]).toMatchObject({
      author: { kind: 'ai', label: 'AI · Explainer' },
      body: { text: 'A tokenizer splits text into pieces a model can count.' },
    });
    expect(after.discussion.startedBy).toBeUndefined();
    expect(JSON.stringify(after)).not.toContain('words that will go');
    // Everyone's catch-up replaces the bubbles.
    const changes = unwrap(
      await world.rooms.changes(staying.authority, {
        version,
        readId: randomUUID(),
        roomId,
        discussionId,
        limit: 10,
        cursor,
      }),
    );
    if (changes.status !== 'ready') throw new Error('expected changes');
    expect(changes.changes.map((change) => change.message.status)).toEqual(['unavailable', 'unavailable']);
    const roomView = unwrap(await world.rooms.read(staying.authority, { version, readId: randomUUID(), roomId }));
    expect(roomView.status).toBe('member');
  });

  it('exports a person’s own room settings and removes them, and the presence lease, with the account', async () => {
    const { roomId } = await seedRoom(world);
    const erased = await namedPerson();
    unwrap(await joinRoom(world, erased, roomId));
    unwrap(
      await setPreferences(world, erased, roomId, {
        aiLevel: 'quieter',
        keepOut: true,
        noticeSeen: true,
        notify: 'all',
      }),
    );
    unwrap(await setPresence(world, erased, roomId));
    expect(await countOf('rooms.room_presence', 'account_id', erased.accountId)).toBe(1);

    // The export holds the person's own choices about AI and when they were last in each room (what other members read as "here 2 days ago").
    const exported = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(erased.authority, (scope) =>
      exportCurrentPerson(scope, { accountId: erased.accountId }, openToEveryone),
    );
    if (exported.kind !== 'entered') throw new Error('export refused');
    const section = exported.value.sections['rooms'] as { rooms: Record<string, unknown>[] };
    expect(section.rooms[0]).toMatchObject({ aiLevel: 'quieter', keepMessagesOutOfAi: true, notifications: 'all' });
    expect(section.rooms[0]).toHaveProperty('aiNoticeSeenAt');
    expect(section).toMatchObject({ lastHereInRooms: [{ room: someText, lastHereAt: someText }] });
    expect(JSON.stringify(section)).not.toMatch(/presence|lastSeen/i);

    const receiptId = randomUUID();
    const deleting = deleteAccountFor(database.db, boss, {
      eraseAccountData: eraseCurrentAccount,
      lockTimeoutMs: 5_000,
    });
    expect((await deleting.request(erased.authority, { receiptId })).kind).toBe('accepted');
    expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
    expect(await countOf('rooms.room_presence', 'account_id', erased.accountId)).toBe(0);
    expect(await countOf('rooms.members', 'account_id', erased.accountId)).toBe(0);
  });

  it('leaves a person’s room settings alone through a Clear, and erases when they were last here', async () => {
    const { roomId } = await seedRoom(world);
    const person = await namedPerson();
    const [watcher] = await joined(world, roomId, 1);
    unwrap(await joinRoom(world, person, roomId));
    unwrap(await setPreferences(world, person, roomId, { aiLevel: 'off', keepOut: true }));
    unwrap(await setPresence(world, person, roomId));
    unwrap(await setPresence(world, person, roomId, 'away'));
    // Before the Clear another member reads how long ago the person was here.
    expect(await notHereOf(watcher!, roomId, person)).toEqual({
      person: person.person,
      joinedAt: someText,
      lastHere: someStep,
    });
    expect(await countOf('rooms.room_presence', 'account_id', person.accountId)).toBe(1);

    await clearRecordingPerson(database, boss, person);
    const cleared = { ...person, authority: { ...person.authority, privacyEpoch: 2 } };
    // The member stays, with their choices; only the record of when they were here goes.
    const view = await memberView(world, cleared, roomId);
    expect(view.you).toMatchObject({ aiLevel: 'off', keepOut: true });
    expect(await countOf('rooms.room_presence', 'account_id', person.accountId)).toBe(0);
    expect(await countOf('rooms.members', 'account_id', person.accountId)).toBe(1);
    expect(await notHereOf(watcher!, roomId, person)).toEqual({ person: person.person, joinedAt: someText });

    // A fresh lease works again: they are here, and when they close the room the step comes back.
    unwrap(await setPresence(world, cleared, roomId));
    expect(await countOf('rooms.room_presence', 'account_id', person.accountId)).toBe(1);
    unwrap(await setPresence(world, cleared, roomId, 'away'));
    expect(await notHereOf(watcher!, roomId, person)).toEqual({
      person: person.person,
      joinedAt: someText,
      lastHere: someStep,
    });
  });

  it('keeps the room through a Clear and cancels only the asks that were waiting', async () => {
    const { roomId } = await seedRoom(world);
    const person = await namedPerson();
    unwrap(await joinRoom(world, person, roomId));
    const discussionId = await startTopic(world, person, roomId, 'Before the clear');
    unwrap(await say(world, person, roomId, discussionId, 'still here after a clear'));
    unwrap(await ask(world, person, roomId, discussionId));
    const asking = await world.db
      .selectFrom('rooms.ai_turns')
      .select(['turn_id', 'state'])
      .where('requested_by_account_id', '=', person.accountId)
      .executeTakeFirstOrThrow();
    expect(asking.state).toBe('queued');
    const jobsBefore = await jobsOf(person.universeId);
    expect(jobsBefore).toBe(1);

    await clearRecordingPerson(database, boss, person);

    expect(await jobsOf(person.universeId)).toBe(0);
    // The ask is ended but not handed back: its call may already have been running, so it stays counted.
    expect(
      await world.db
        .selectFrom('rooms.ai_turns')
        .select(['state', 'dispatched'])
        .where('turn_id', '=', asking.turn_id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ state: 'failed', dispatched: true });
    const cleared = { ...person, authority: { ...person.authority, privacyEpoch: 2 } };
    const view = await readDiscussion(world, cleared, roomId, discussionId);
    if (view.status !== 'ready') throw new Error('expected ready');
    expect(view.messages).toMatchObject([{ status: 'available', body: { text: 'still here after a clear' } }]);
    // The ask that was cancelled does not hold the discussion: it can be asked again.
    expect(view.inhabitants.map((entry) => entry.ask)).toEqual(['available', 'available']);
  });

  /**
   * A person whose question a resident has been cleared to answer: the turn is queued and its model call is a real
   * pg-boss job under the person's universe. A second member is in the room; the clock is the resident world's own.
   */
  async function queuedResidentTurn() {
    const residents = await roomWorld(database, { now: new Date('2026-10-30T10:00:00Z') }, { residentsEnabled: true });
    const { roomId } = await seedRoom(residents);
    const person = await namedPerson();
    const other = await seedFriend(residents.db, residents.friends);
    unwrap(await joinRoom(residents, person, roomId));
    unwrap(await joinRoom(residents, other, roomId));
    const general = (await memberView(residents, person, roomId)).general.discussionId;
    unwrap(await say(residents, person, roomId, general, 'Why do we have seasons at all?'));
    const check = residents.castChecks.at(-1)!;
    residents.clock.now = check.startAfter!;
    // The person is in the room when the check runs (a resident wakes only while someone is), and the room has earned what it spends.
    unwrap(await setPresence(residents, person, roomId));
    await earnPresence(residents, roomId, 100);
    await residents.decide()(check.job);
    const turn = () =>
      residents.db
        .selectFrom('rooms.ai_turns')
        .select(['state', 'dispatched', 'trigger'])
        .where('room_id', '=', roomId)
        .executeTakeFirstOrThrow();
    expect(await turn()).toEqual({ state: 'queued', dispatched: false, trigger: 'unanswered_question' });
    expect(await castJobsOf(person.universeId)).toBe(1);
    return { residents, roomId, general, person, other, turn };
  }

  it('ends a resident’s queued turn with the job that Clear erases, so no turn waits for a call nobody will make', async () => {
    const { residents, roomId, general, person, other, turn } = await queuedResidentTurn();
    try {
      await clearRecordingPerson(database, boss, person);
      expect(await castJobsOf(person.universeId)).toBe(0);
      // The call may already have been running, so the turn stays counted, but it is no longer queued.
      expect(await turn()).toEqual({ state: 'failed', dispatched: true, trigger: 'unanswered_question' });
      // Nothing was posted, and the other member can still ask.
      const view = await readDiscussion(residents, other, roomId, general);
      if (view.status !== 'ready') throw new Error('expected ready');
      expect(view.messages.every((message) => message.status !== 'available' || message.author.kind === 'person')).toBe(
        true,
      );
      expect((await ask(residents, other, roomId, general, 'skeptic')).kind).toBe('ok');
    } finally {
      await residents.close();
    }
  });

  it('ends a resident’s queued turn when the account behind its job is deleted', async () => {
    const { residents, person, turn } = await queuedResidentTurn();
    try {
      const receiptId = randomUUID();
      const deleting = deleteAccountFor(database.db, boss, {
        eraseAccountData: eraseCurrentAccount,
        lockTimeoutMs: 5_000,
      });
      expect((await deleting.request(person.authority, { receiptId })).kind).toBe('accepted');
      expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
      expect(await castJobsOf(person.universeId)).toBe(0);
      expect(await turn()).toEqual({ state: 'failed', dispatched: true, trigger: 'unanswered_question' });
    } finally {
      await residents.close();
    }
  });

  /**
   * A room where a person made marks of Useful, started a topic from another member's words, left a card, has a place
   * and wrote in a window that a resident summarised. Returns what the checks below read.
   */
  async function markedPerson() {
    const { roomId } = await seedRoom(world);
    const person = await namedPerson();
    const staying = await seedFriend(world.db, world.friends);
    unwrap(await joinRoom(world, person, roomId));
    unwrap(await joinRoom(world, staying, roomId));
    const general = (await memberView(world, person, roomId)).general.discussionId;
    const mine = unwrap(await say(world, person, roomId, general, 'a claim the person made'));
    const theirs = unwrap(await say(world, staying, roomId, general, 'a reply that stays with the room'));
    unwrap(await markUseful(world, person, roomId, general, theirs.messageId));
    unwrap(await markUseful(world, staying, roomId, general, mine.messageId));
    // The person makes a topic from the other member's words: the card they leave carries no words of its own.
    const topic = unwrap(
      await startTopicFrom(
        world,
        person,
        roomId,
        { discussionId: general, messageId: theirs.messageId },
        { title: 'Comparing notes' },
      ),
    );
    unwrap(await setPresence(world, person, roomId));
    unwrap(await setPresence(world, staying, roomId));
    // How far each has read in General: their own bookkeeping, with no words in it.
    for (const reader of [person, staying])
      unwrap(
        await world.rooms.markRead(reader.authority, {
          version,
          roomId,
          discussionId: general,
          throughSequence: theirs.messageSequence,
        }),
      );
    const written = await world.db
      .selectFrom('rooms.messages')
      .select('recorded_at')
      .where('message_id', '=', mine.messageId)
      .executeTakeFirstOrThrow();
    const from = new Date(new Date(written.recorded_at).getTime() - 60_000);
    const through = new Date(new Date(written.recorded_at).getTime() + 60_000);
    // A resident's summary of the window that covered what the person wrote (its text is what must not outlive it).
    const summaryId = randomUUID();
    await sql`
      insert into rooms.summaries (summary_id, room_id, window_no, resident, state, covers_from, covers_through, body,
        created_at, settled_at, role_version, prompt_version, model, dispatched)
      values (${summaryId}::uuid, ${roomId}::uuid, 1, 'r2', 'ready', ${from}, ${through},
        'People compared notes about a claim.', ${through}, ${through}, 'away.1', 'hp2', 'fixture-model-v1', true)`.execute(
      world.db,
    );
    return { roomId, general, person, staying, mine, theirs, topic, summaryId };
  }

  it('deletes a person’s marks of Useful, the marks on their words and their place, and erases the summaries that read them', async () => {
    const { roomId, person, staying, mine, theirs, topic, summaryId } = await markedPerson();
    const marks = (messageId: string) =>
      world.db.selectFrom('rooms.message_useful').selectAll().where('message_id', '=', messageId).execute();
    expect(await marks(theirs.messageId)).toHaveLength(1);
    expect(await marks(mine.messageId)).toHaveLength(1);

    // The export names the room and when, never whose message it was or what it said.
    const exported = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(person.authority, (scope) =>
      exportCurrentPerson(scope, { accountId: person.accountId }, openToEveryone),
    );
    if (exported.kind !== 'entered') throw new Error('export refused');
    const section = exported.value.sections['rooms'] as { usefulMarks: { room: string; markedAt: string }[] };
    expect(section.usefulMarks).toHaveLength(1);
    expect(JSON.stringify(section)).not.toContain('a reply that stays with the room');
    // The card the person left is described as the topic they started, never as shared content.
    expect(JSON.stringify(section)).toContain('"startedTopic":"Comparing notes"');
    expect(JSON.stringify(section)).not.toContain('a Reel or Scroll');

    const receiptId = randomUUID();
    const deleting = deleteAccountFor(database.db, boss, {
      eraseAccountData: eraseCurrentAccount,
      lockTimeoutMs: 5_000,
    });
    expect((await deleting.request(person.authority, { receiptId })).kind).toBe('accepted');
    expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');

    expect(await countOf('rooms.message_useful', 'account_id', person.accountId)).toBe(0);
    // The mark on the deleted person's own words goes with them; the mark the person made on someone else's is gone too.
    expect(await marks(mine.messageId)).toEqual([]);
    expect(await marks(theirs.messageId)).toEqual([]);
    expect(await countOf('rooms.read_positions', 'account_id', person.accountId)).toBe(0);
    expect(await countOf('rooms.read_positions', 'account_id', staying.accountId)).toBe(1);
    // How far they had read goes with them, and the other member's mark stays.
    expect(await countOf('rooms.discussion_reads', 'account_id', person.accountId)).toBe(0);
    expect(await countOf('rooms.discussion_reads', 'account_id', staying.accountId)).toBe(1);
    expect(
      await world.db
        .selectFrom('rooms.summaries')
        .select(['state', 'body'])
        .where('summary_id', '=', summaryId)
        .execute(),
    ).toEqual([{ state: 'stale', body: null }]);

    // The topic the person began stays for the room, with no starter, and their card is a marker with no topic behind it.
    const cards = await world.db
      .selectFrom('rooms.messages')
      .select(['author_account_id', 'topic_discussion_id', 'body_text'])
      .where('discussion_id', '=', (await memberView(world, staying, roomId)).general.discussionId)
      .execute();
    expect(cards.every((row) => row.topic_discussion_id === null)).toBe(true);
    const after = await readDiscussion(world, staying, roomId, topic.discussionId);
    if (after.status !== 'ready') throw new Error('expected ready');
    expect(after.discussion.startedBy).toBeUndefined();
  });

  it('renames a topic that was titled from a deleted person’s message, and leaves a title the starter typed', async () => {
    const NEUTRAL = 'A topic from a message';
    const { roomId } = await seedRoom(world);
    const author = await namedPerson();
    const starter = await namedPerson();
    unwrap(await joinRoom(world, author, roomId));
    unwrap(await joinRoom(world, starter, roomId));
    const general = (await memberView(world, author, roomId)).general.discussionId;
    const first = unwrap(await say(world, author, roomId, general, 'ORIGINAL-WORDS that name a topic'));
    const second = unwrap(await say(world, author, roomId, general, 'SECOND-WORDS that the starter retitles'));
    const derived = unwrap(
      await startTopicFrom(world, starter, roomId, { discussionId: general, messageId: first.messageId }),
    ).discussionId;
    const typed = unwrap(
      await startTopicFrom(
        world,
        starter,
        roomId,
        { discussionId: general, messageId: second.messageId },
        { title: 'A title the starter typed' },
      ),
    ).discussionId;
    const titleOf = async (discussionId: string) =>
      (
        await world.db
          .selectFrom('rooms.discussions')
          .select('title')
          .where('discussion_id', '=', discussionId)
          .executeTakeFirstOrThrow()
      ).title;
    expect(await titleOf(derived)).toBe('ORIGINAL-WORDS that name a topic');

    // The starter's own file holds their typed title, and the other person's words only as the neutral title.
    const exported = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(starter.authority, (scope) =>
      exportCurrentPerson(scope, { accountId: starter.accountId }, openToEveryone),
    );
    if (exported.kind !== 'entered') throw new Error('export refused');
    const section = JSON.stringify(exported.value.sections['rooms']);
    expect(section).toContain('A title the starter typed');
    expect(section).toContain(NEUTRAL);
    expect(section).not.toContain('ORIGINAL-WORDS');

    const receiptId = randomUUID();
    const deleting = deleteAccountFor(database.db, boss, {
      eraseAccountData: eraseCurrentAccount,
      lockTimeoutMs: 5_000,
    });
    expect((await deleting.request(author.authority, { receiptId })).kind).toBe('accepted');
    expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');

    // The words are gone from the stored title, not merely hidden when it is served.
    expect(await titleOf(derived)).toBe(NEUTRAL);
    expect(await titleOf(typed)).toBe('A title the starter typed');
    expect(
      (
        await sql<{ n: string }>`
          select count(*)::text as n from rooms.discussions where title like '%ORIGINAL-WORDS%'`.execute(world.db)
      ).rows[0]!.n,
    ).toBe('0');
    const after = await readDiscussion(world, starter, roomId, derived);
    if (after.status !== 'ready') throw new Error('expected ready');
    expect(after.discussion.title).toBe(NEUTRAL);
  });

  describe('the notice of an answer to a question left for people (D-242)', () => {
    /** A member who left a question and was told of an answer, in a room with an answerer and a bystander. */
    async function askedAndAnswered() {
      const { roomId } = await seedRoom(world);
      const asker = await namedPerson();
      const answerer = await seedFriend(world.db, world.friends);
      const bystander = await seedFriend(world.db, world.friends);
      unwrap(await joinRoom(world, asker, roomId));
      unwrap(await joinRoom(world, answerer, roomId));
      unwrap(await joinRoom(world, bystander, roomId));
      const left = unwrap(
        await world.rooms.leaveQuestion(asker.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          text: 'QUESTION-WORDS how do astronomers weigh a faraway star?',
          askNow: false,
          notify: true,
        }),
      );
      unwrap(await say(world, answerer, roomId, left.discussionId, 'Binary stars orbit each other: that gives mass.'));
      unwrap(
        await world.rooms.questionNotice(asker.authority, {
          version,
          commandId: randomUUID(),
          roomId,
          discussionId: left.discussionId,
          noticed: true,
        }),
      );
      return { roomId, asker, bystander, discussionId: left.discussionId };
    }
    const noticeOf = async (discussionId: string) =>
      world.db
        .selectFrom('rooms.discussions')
        .select(['notify_answer', 'answer_noticed_at', 'started_by_account_id'])
        .where('discussion_id', '=', discussionId)
        .executeTakeFirstOrThrow();
    const SWITCHED_OFF = { notify_answer: false, answer_noticed_at: null };

    it('is in the asker’s own file with the switch and the marker, and in no one else’s', async () => {
      const { asker, discussionId, bystander } = await askedAndAnswered();
      expect((await noticeOf(discussionId)).notify_answer).toBe(true);
      expect((await noticeOf(discussionId)).answer_noticed_at).toBeInstanceOf(Date);
      const exportFor = async (person: Friend) => {
        const exported = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(person.authority, (scope) =>
          exportCurrentPerson(scope, { accountId: person.accountId }, openToEveryone),
        );
        if (exported.kind !== 'entered') throw new Error('export refused');
        return exported.value.sections['rooms'];
      };
      const own = (await exportFor(asker)) as { discussionsStarted: Record<string, unknown>[] };
      expect(own.discussionsStarted).toHaveLength(1);
      expect(own.discussionsStarted[0]).toMatchObject({ tellMeWhenAPersonAnswers: true });
      expect(typeof own.discussionsStarted[0]?.['answerNoticedAt']).toBe('string');
      expect(JSON.stringify(await exportFor(bystander))).not.toContain('tellMeWhenAPersonAnswers');
    });

    it('ends when the asker leaves, and when the operator removes them, and the topic stays', async () => {
      const left = await askedAndAnswered();
      unwrap(await world.rooms.leave(left.asker.authority, { version, commandId: randomUUID(), roomId: left.roomId }));
      expect(await noticeOf(left.discussionId)).toMatchObject({
        ...SWITCHED_OFF,
        started_by_account_id: left.asker.accountId,
      });

      const removed = await askedAndAnswered();
      expect(
        await engineOperator(world.db).removePerson({
          roomId: removed.roomId,
          accountId: removed.asker.accountId,
          now: world.clock.now,
        }),
      ).toBe('removed');
      expect(await noticeOf(removed.discussionId)).toMatchObject(SWITCHED_OFF);
    });

    it('ends in a Clear, which keeps the topic and the words of the room', async () => {
      const { asker, discussionId } = await askedAndAnswered();
      await clearRecordingPerson(database, boss, asker);
      expect(await noticeOf(discussionId)).toMatchObject({ ...SWITCHED_OFF, started_by_account_id: asker.accountId });
    });

    it('ends when the asker deletes their account', async () => {
      const { asker, discussionId } = await askedAndAnswered();
      const receiptId = randomUUID();
      const deleting = deleteAccountFor(database.db, boss, {
        eraseAccountData: eraseCurrentAccount,
        lockTimeoutMs: 5_000,
      });
      expect((await deleting.request(asker.authority, { receiptId })).kind).toBe('accepted');
      expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
      expect(await noticeOf(discussionId)).toMatchObject({ ...SWITCHED_OFF, started_by_account_id: null });
    });
  });

  it('keeps marks of Useful, places and summaries through a Clear, as it keeps the room', async () => {
    const { roomId, general, person, theirs, summaryId } = await markedPerson();
    await clearRecordingPerson(database, boss, person);
    expect(await countOf('rooms.message_useful', 'account_id', person.accountId)).toBe(1);
    expect(await countOf('rooms.read_positions', 'account_id', person.accountId)).toBe(1);
    expect(await countOf('rooms.discussion_reads', 'account_id', person.accountId)).toBe(1);
    expect(
      await world.db.selectFrom('rooms.summaries').select('state').where('summary_id', '=', summaryId).execute(),
    ).toEqual([{ state: 'ready' }]);
    const cleared = { ...person, authority: { ...person.authority, privacyEpoch: 2 } };
    const view = await readDiscussion(world, cleared, roomId, general);
    if (view.status !== 'ready') throw new Error('expected ready');
    expect(view.messages.find((message) => message.messageId === theirs.messageId)).toMatchObject({
      usefulByYou: true,
    });
  });

  /**
   * Replies, reactions and mentions on three messages of the general discussion, written with SQL (the room use cases
   * that write them come later): the person's message answers `first` and `third` answers it, the person and the other
   * member both react to `first`, the other member reacts to the person's message, and mentions name each of them.
   */
  async function repliesReactionsMentions() {
    const { roomId } = await seedRoom(world);
    const person = await namedPerson();
    const staying = await seedFriend(world.db, world.friends);
    unwrap(await joinRoom(world, person, roomId));
    unwrap(await joinRoom(world, staying, roomId));
    const discussionId = (await memberView(world, person, roomId)).general.discussionId;
    const first = unwrap(await say(world, staying, roomId, discussionId, 'first words, for @fixture and @nobody'));
    const second = unwrap(await say(world, person, roomId, discussionId, '@staying I agree'));
    const third = unwrap(await say(world, staying, roomId, discussionId, 'thanks'));
    const sequenceOf = async (messageId: string) =>
      Number(
        (
          await sql<{
            sequence: string;
          }>`select sequence::text from rooms.messages where message_id = ${messageId}::uuid`.execute(world.db)
        ).rows[0]!.sequence,
      );
    const sequences = {
      first: await sequenceOf(first.messageId),
      second: await sequenceOf(second.messageId),
      third: await sequenceOf(third.messageId),
    };
    await sql`update rooms.messages set reply_to_sequence = ${sequences.first}
      where discussion_id = ${discussionId}::uuid and sequence = ${sequences.second}`.execute(world.db);
    await sql`update rooms.messages set reply_to_sequence = ${sequences.second}
      where discussion_id = ${discussionId}::uuid and sequence = ${sequences.third}`.execute(world.db);
    const react = (sequence: number, accountId: string, kind: string) =>
      sql`insert into rooms.message_reactions (discussion_id, message_sequence, account_id, kind, reacted_at)
        values (${discussionId}::uuid, ${sequence}, ${accountId}::uuid, ${kind}, now())`.execute(world.db);
    await react(sequences.first, person.accountId, 'spark');
    await react(sequences.first, staying.accountId, 'spark');
    await react(sequences.second, staying.accountId, 'heart');
    const mention = (sequence: number, start: number, target: { accountId: string } | { resident: string }) =>
      'accountId' in target
        ? sql`insert into rooms.message_mentions (discussion_id, message_sequence, start_at, length, target_kind, account_id)
            values (${discussionId}::uuid, ${sequence}, ${start}, 8, 'person', ${target.accountId}::uuid)`.execute(
            world.db,
          )
        : sql`insert into rooms.message_mentions (discussion_id, message_sequence, start_at, length, target_kind, resident)
            values (${discussionId}::uuid, ${sequence}, ${start}, 5, 'resident', ${target.resident})`.execute(world.db);
    await mention(sequences.first, 17, person);
    await mention(sequences.first, 30, { resident: 'Vega' });
    await mention(sequences.first, 40, staying);
    await mention(sequences.second, 0, staying);
    return { roomId, discussionId, person, staying, first, second, third, sequences };
  }

  const reactionsOn = async (discussionId: string, sequence: number) =>
    (
      await sql<{
        account_id: string;
      }>`select account_id from rooms.message_reactions
        where discussion_id = ${discussionId}::uuid and message_sequence = ${sequence} order by account_id`.execute(
        world.db,
      )
    ).rows.map((row) => row.account_id);
  const mentionsOn = async (discussionId: string, sequence: number) =>
    (
      await sql<{ start_at: number }>`select start_at from rooms.message_mentions
        where discussion_id = ${discussionId}::uuid and message_sequence = ${sequence} order by start_at`.execute(
        world.db,
      )
    ).rows.map((row) => row.start_at);
  const changeSequenceOf = async (discussionId: string, sequence: number) =>
    Number(
      (
        await sql<{
          change_sequence: string;
        }>`select change_sequence::text from rooms.messages
          where discussion_id = ${discussionId}::uuid and sequence = ${sequence}`.execute(world.db)
      ).rows[0]!.change_sequence,
    );

  it('deletes a person’s reactions and the mentions of them, and drops the mentions and reactions that sat on their words', async () => {
    const { discussionId, person, staying, sequences } = await repliesReactionsMentions();
    expect(await reactionsOn(discussionId, sequences.first)).toHaveLength(2);
    const changeBefore = await changeSequenceOf(discussionId, sequences.first);

    // The export says which room and which kind, never whose message it was.
    const exported = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(person.authority, (scope) =>
      exportCurrentPerson(scope, { accountId: person.accountId }, openToEveryone),
    );
    if (exported.kind !== 'entered') throw new Error('export refused');
    const section = exported.value.sections['rooms'] as { reactionsGiven: { room: string; kind: string }[] };
    expect(section.reactionsGiven).toEqual([expect.objectContaining({ kind: 'spark' })]);
    expect(JSON.stringify(section)).not.toContain('first words');

    const receiptId = randomUUID();
    const deleting = deleteAccountFor(database.db, boss, {
      eraseAccountData: eraseCurrentAccount,
      lockTimeoutMs: 5_000,
    });
    expect((await deleting.request(person.authority, { receiptId })).kind).toBe('accepted');
    expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');

    // The person's reaction is gone; the other member's reaction on the same message stays.
    expect(await countOf('rooms.message_reactions', 'account_id', person.accountId)).toBe(0);
    expect(await reactionsOn(discussionId, sequences.first)).toEqual([staying.accountId]);
    // The mention of the person is gone (the text reads as plain words); the mention of the other member and of the resident stay.
    expect(await countOf('rooms.message_mentions', 'account_id', person.accountId)).toBe(0);
    expect(await mentionsOn(discussionId, sequences.first)).toEqual([30, 40]);
    // The message that lost a reaction and a mention gets a new change number, so catch-up replaces it.
    expect(await changeSequenceOf(discussionId, sequences.first)).toBeGreaterThan(changeBefore);
    // The person's own message is a tombstone: its reactions and mentions went with it, and so did its reply pointer.
    expect(await reactionsOn(discussionId, sequences.second)).toEqual([]);
    expect(await mentionsOn(discussionId, sequences.second)).toEqual([]);
    const tombstone = await sql<{ reply_to_sequence: string | null; author_account_id: string | null }>`
      select reply_to_sequence::text, author_account_id from rooms.messages
      where discussion_id = ${discussionId}::uuid and sequence = ${sequences.second}`.execute(world.db);
    expect(tombstone.rows).toEqual([{ reply_to_sequence: null, author_account_id: null }]);
    // A reply to the person's message keeps pointing at the tombstone, which shows as unavailable.
    const answer = await sql<{ reply_to_sequence: string | null }>`
      select reply_to_sequence::text from rooms.messages
      where discussion_id = ${discussionId}::uuid and sequence = ${sequences.third}`.execute(world.db);
    expect(answer.rows).toEqual([{ reply_to_sequence: String(sequences.second) }]);
  });

  it('keeps replies, reactions and mentions through a Clear, as it keeps the room', async () => {
    const { discussionId, person, staying, sequences } = await repliesReactionsMentions();
    await clearRecordingPerson(database, boss, person);
    expect(await countOf('rooms.message_reactions', 'account_id', person.accountId)).toBe(1);
    expect(await reactionsOn(discussionId, sequences.first)).toHaveLength(2);
    expect(await mentionsOn(discussionId, sequences.first)).toEqual([17, 30, 40]);
    expect(await mentionsOn(discussionId, sequences.second)).toEqual([0]);
    expect(await countOf('rooms.message_mentions', 'account_id', staying.accountId)).toBe(2);
  });

  /**
   * A person whose return a resident has been asked to write up: the summary is queued, and its model call is a real
   * pg-boss job under the person's universe.
   */
  async function queuedSummary() {
    const T0 = new Date('2026-10-30T06:00:00Z');
    const residents = await roomWorld(database, { now: T0 }, { residentsEnabled: true });
    const { roomId } = await seedRoom(residents);
    const person = await namedPerson();
    const writer = await seedFriend(residents.db, residents.friends);
    unwrap(await joinRoom(residents, person, roomId));
    unwrap(await joinRoom(residents, writer, roomId));
    const general = (await memberView(residents, person, roomId)).general.discussionId;
    unwrap(await setPresence(residents, person, roomId));
    for (let index = 0; index < 16; index++) {
      residents.clock.now = new Date(T0.getTime() + 13 * 3_600_000 + index * 60_000);
      unwrap(await say(residents, writer, roomId, general, `Interesting point about orbits number ${String(index)}`));
    }
    residents.clock.now = new Date(T0.getTime() + 14 * 3_600_000);
    unwrap(await setPresence(residents, person, roomId));
    const summary = () =>
      residents.db
        .selectFrom('rooms.summaries')
        .select(['state', 'dispatched'])
        .where('room_id', '=', roomId)
        .executeTakeFirstOrThrow();
    expect(await summary()).toEqual({ state: 'queued', dispatched: false });
    expect(await summaryJobsOf(person.universeId)).toBe(1);
    return { residents, person, summary };
  }

  it('ends a queued summary with the job that Clear erases, so no window waits for a call nobody will make', async () => {
    const { residents, person, summary } = await queuedSummary();
    try {
      await clearRecordingPerson(database, boss, person);
      expect(await summaryJobsOf(person.universeId)).toBe(0);
      // The call may already have been running, so the window stays used, but nothing is queued.
      expect(await summary()).toEqual({ state: 'failed', dispatched: true });
    } finally {
      await residents.close();
    }
  });

  it('ends a queued summary when the account behind its job is deleted', async () => {
    const { residents, person, summary } = await queuedSummary();
    try {
      const receiptId = randomUUID();
      const deleting = deleteAccountFor(database.db, boss, {
        eraseAccountData: eraseCurrentAccount,
        lockTimeoutMs: 5_000,
      });
      expect((await deleting.request(person.authority, { receiptId })).kind).toBe('accepted');
      expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
      expect(await summaryJobsOf(person.universeId)).toBe(0);
      expect(await summary()).toEqual({ state: 'failed', dispatched: true });
    } finally {
      await residents.close();
    }
  });

  async function summaryJobsOf(universeId: string): Promise<number> {
    const row = await sql<{ n: string }>`select count(*)::text as n from pgboss.job
      where name = 'rooms.summarise' and data ->> 'universeId' = ${universeId}`.execute(database.db);
    return Number(row.rows[0]?.n ?? 0);
  }

  it('takes the rooms of two accounts deleted at once in one order, so neither waits on the other in a circle', async () => {
    // B makes two private rooms and sits in both. A sits in the higher one and wrote in the lower one before leaving it. Taken in
    // two statements (private rooms first, then the rooms written in), A held the higher room and waited for the lower, while B held
    // the lower and waited for the higher: a deadlock. One pass in id order cannot cross.
    const leaver = await namedPerson();
    const maker = await namedPerson();
    await befriend(world.friends, maker, leaver);
    const [low, high] = [
      await makePrivateRoom(world, maker, { name: 'Lower room', friends: [leaver] }),
      await makePrivateRoom(world, maker, { name: 'Higher room', friends: [leaver] }),
    ].sort() as [string, string];
    unwrap(await joinRoom(world, leaver, low));
    unwrap(await joinRoom(world, leaver, high));
    const general = (await memberView(world, leaver, low)).general.discussionId;
    unwrap(await say(world, leaver, low, general, 'words in a room the person then left'));
    unwrap(await world.rooms.leave(leaver.authority, { version, commandId: randomUUID(), roomId: low }));

    const deleting = deleteAccountFor(database.db, boss, {
      eraseAccountData: eraseCurrentAccount,
      lockTimeoutMs: 5_000,
    });
    const leaverReceipt = randomUUID();
    const makerReceipt = randomUUID();
    expect((await deleting.request(leaver.authority, { receiptId: leaverReceipt })).kind).toBe('accepted');
    expect((await deleting.request(maker.authority, { receiptId: makerReceipt })).kind).toBe('accepted');

    // Hold the lower room so both deletions queue for it, the maker's first: that is the order that crosses.
    let release!: () => void;
    let held!: () => void;
    const holding = new Promise<void>((resolve) => (release = resolve));
    const isHeld = new Promise<void>((resolve) => (held = resolve));
    const blocker = world.db.transaction().execute(async (trx) => {
      await sql`select 1 from rooms.rooms where room_id = ${low}::uuid for update`.execute(trx);
      held();
      await holding;
    });
    await isHeld;
    const waiting = async (atLeast: number) => {
      for (let attempt = 0; attempt < 200; attempt++) {
        const row = await sql<{ n: string }>`select count(*)::text as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`.execute(
          world.db,
        );
        if (Number(row.rows[0]?.n ?? 0) >= atLeast) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error('the deletions never queued for the held room');
    };
    const makerDone = deleting.process({ v: 1, deletionId: makerReceipt });
    await waiting(1);
    const leaverDone = deleting.process({ v: 1, deletionId: leaverReceipt });
    await waiting(2);
    release();
    await blocker;
    expect(await Promise.all([makerDone, leaverDone])).toEqual(['completed', 'completed']);
    // Nobody was left in either room, so both are deleted and name no one.
    const rows = await world.db
      .selectFrom('rooms.rooms')
      .select(['status', 'maker_account_id'])
      .where('room_id', 'in', [low, high])
      .execute();
    expect(rows).toEqual([
      { status: 'deleted', maker_account_id: null },
      { status: 'deleted', maker_account_id: null },
    ]);
  });

  async function castJobsOf(universeId: string): Promise<number> {
    const row = await sql<{ n: string }>`select count(*)::text as n from pgboss.job
      where name = 'rooms.cast-pass' and data ->> 'universeId' = ${universeId}`.execute(database.db);
    return Number(row.rows[0]?.n ?? 0);
  }

  async function jobsOf(universeId: string): Promise<number> {
    const row = await sql<{ n: string }>`select count(*)::text as n from pgboss.job
      where name = 'rooms.contribute' and data ->> 'universeId' = ${universeId}`.execute(database.db);
    return Number(row.rows[0]?.n ?? 0);
  }
});
