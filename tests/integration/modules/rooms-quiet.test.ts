/**
 * The quiet room (v3 R-7, D-242 to D-243) over real PostgreSQL: a question left for people. CI fixture accounts, fixture decks and a fixture model (labelled, never library
 * content or provider output) and a fixture clock. A left question calls a resident
 * only when its asker asks, within the asked bounds, and never starts the unprompted router.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eraseCurrentAccount, exportCurrentPerson } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { openToEveryone } from '../support/audience.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel } from '../support/fixture-model.js';
import { fixtureRecordingHarness } from '../support/recording-harness.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import {
  hideMessage,
  joined,
  makeModerator,
  markUseful,
  memberView,
  PERSONAL_UNIVERSE_SCHEMAS,
  readDiscussion,
  roomWorld,
  rowsIn,
  say,
  seedRoom,
  setPreferences,
  setPresence,
  topicsOf,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { friendCommand, type Friend } from '../support/talk.js';

const version = 'rooms.v1' as const;
const START = new Date(Date.UTC(2026, 10, 1, 21, 0, 0));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('the quiet room (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let boss: ReturnType<typeof createBoss>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_quiet');
    world = await roomWorld(database, { now: START }, { residentsEnabled: true, starsPerDay: 3 });
    boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
    await boss.start();
  });
  afterAll(async () => {
    await boss.stop({ graceful: false });
    await world.close();
    await database.drop();
  });

  const at = (ms: number, base = START) => {
    world.clock.now = new Date(base.getTime() + ms);
  };
  /** Each test starts at its own day, so the day's stars never carry over. */
  let dayOfTest = 0;
  const begin = () => {
    dayOfTest += 20;
    at(dayOfTest * DAY);
    return world.clock.now;
  };
  /** Every model call and every job a room could have queued: an idle room adds none. */
  const queuedWork = () =>
    world.queued.length + world.castChecks.length + world.castPasses.length + world.summaries.length;

  // --- a question left for people ----------------------------------------------------------------

  const leave = (person: Friend, roomId: string, over: { text?: string; askNow?: boolean; notify?: boolean } = {}) =>
    world.rooms.leaveQuestion(person.authority, {
      version,
      commandId: randomUUID(),
      roomId,
      text: over.text ?? 'How do astronomers know how far away a star is?',
      askNow: over.askNow ?? true,
      notify: over.notify ?? true,
    });
  const notice = (person: Friend, roomId: string, discussionId: string, over: { notify?: boolean; noticed?: true }) =>
    world.rooms.questionNotice(person.authority, { version, commandId: randomUUID(), roomId, discussionId, ...over });
  const explanation = (text: string): FixtureScenario => ({
    kind: 'success',
    text: JSON.stringify({ kind: 'explanation', text, cites: ['e1'] }),
  });

  describe('a question left for people', () => {
    it('makes a question topic with the words, a card in General, and one asked turn for the Explainer when its asker asks', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
      const work = queuedWork();
      const left = unwrap(await leave(asha, roomId));
      expect(left).toMatchObject({ operation: 'question.leave', asked: 'queued', replayed: false });

      const topic = await world.db
        .selectFrom('rooms.discussions')
        .selectAll()
        .where('discussion_id', '=', left.discussionId)
        .executeTakeFirstOrThrow();
      expect(topic).toMatchObject({
        kind: 'topic',
        tag: 'question',
        title: 'How do astronomers know how far away a star is?',
        title_derived: true,
        started_by_account_id: asha.accountId,
        notify_answer: true,
        answer_noticed_at: null,
      });
      const first = await readDiscussion(world, ravi, roomId, left.discussionId);
      if (first.status !== 'ready') throw new Error('expected ready');
      expect(first.messages).toHaveLength(1);
      expect(first.messages[0]).toMatchObject({
        status: 'available',
        author: { kind: 'person', personId: asha.person.personId },
        body: { kind: 'text', text: 'How do astronomers know how far away a star is?' },
      });
      // The card is in General, where the room talks.
      const general = (await memberView(world, ravi, roomId)).general.discussionId;
      const stream = await readDiscussion(world, ravi, roomId, general);
      if (stream.status !== 'ready') throw new Error('expected ready');
      expect(stream.messages.at(-1)).toMatchObject({
        body: { kind: 'topic', topic: { discussionId: left.discussionId, tag: 'question' } },
      });
      // Exactly one asked turn, of kind `about`, for the Explainer, on the question's own words; nothing unprompted.
      expect(queuedWork()).toBe(work + 1);
      expect(world.castChecks).toHaveLength(0);
      const [turn] = await world.db
        .selectFrom('rooms.ai_turns')
        .selectAll()
        .where('discussion_id', '=', left.discussionId)
        .execute();
      expect(turn).toMatchObject({
        trigger: 'asked',
        ask_kind: 'about',
        resident_id: 'r1',
        requested_by_account_id: asha.accountId,
        state: 'queued',
      });
      expect(turn?.cause_message_id).toBe(first.messages[0]?.messageId);
    });

    it('asks no resident unless its asker asks, and never starts the unprompted router, so a quiet room makes no call', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
      unwrap(await setPresence(world, ravi, roomId));
      const work = queuedWork();
      const left = unwrap(await leave(asha, roomId, { askNow: false }));
      expect(left.asked).toBe('not_asked');
      // Long after the wait a resident would have answered a question nobody answered: nothing is queued.
      at(10 * 60_000, world.clock.now);
      await memberView(world, ravi, roomId);
      unwrap(await setPresence(world, ravi, roomId));
      expect(queuedWork()).toBe(work);
      expect(
        await world.db
          .selectFrom('rooms.ai_turns')
          .select('turn_id')
          .where('discussion_id', '=', left.discussionId)
          .execute(),
      ).toEqual([]);

      // An idle room reads and previews at no cost at all.
      await memberView(world, asha, roomId);
      expect(queuedWork()).toBe(work);
    });

    it('is left even when the resident cannot answer: a full day of asks says resting, a member who keeps messages out says so', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
      unwrap(await setPreferences(world, ravi, roomId, { keepOut: true }));
      const work = queuedWork();
      const kept = unwrap(await leave(ravi, roomId));
      expect(kept.asked).toBe('kept_out');
      expect(queuedWork()).toBe(work);
      expect(await memberView(world, asha, roomId)).toMatchObject({ questions: { waiting: 1, replies: [] } });
      // The tenth ask of the hour is over the bound (D-068): the question is still left, for people.
      for (let n = 0; n < 10; n++) unwrap(await leave(asha, roomId, { text: `Fixture question number ${String(n)}?` }));
      const resting = unwrap(await leave(asha, roomId, { text: 'One more question than the hour allows?' }));
      expect(resting.asked).toBe('resting');
      expect(await memberView(world, ravi, roomId)).toMatchObject({ questions: { waiting: 12 } });
    });

    it('replays the same command as one question', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha] = (await joined(world, roomId, 1)) as [Friend];
      const commandId = randomUUID();
      const body = { version, commandId, roomId, text: 'Why is the night sky dark?', askNow: true, notify: true };
      const first = unwrap(await world.rooms.leaveQuestion(asha.authority, body));
      const again = unwrap(await world.rooms.leaveQuestion(asha.authority, body));
      expect(again).toMatchObject({ replayed: true, discussionId: first.discussionId });
      expect(
        await world.db
          .selectFrom('rooms.discussions')
          .select('discussion_id')
          .where('tag', '=', 'question')
          .where('room_id', '=', roomId)
          .execute(),
      ).toHaveLength(1);
      expect(world.queued.filter((job) => job.universeId === asha.universeId)).toHaveLength(1);
    });

    it('stays open for people after a resident answers: the resident is not a person, and the asker is not told', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
      const left = unwrap(await leave(asha, roomId));
      const model = fixtureModel(() => explanation('Nearby stars shift against far ones as Earth moves: parallax.'), {
        label: 'rooms-quiet',
      });
      const { harness } = fixtureRecordingHarness(database.db, { model });
      await world.contribute(harness)(world.queued.at(-1)!);
      expect(model.calls).toHaveLength(1);
      // The resident reads the question once: its first message is the topic's origin and is also in the newest messages, and its title is
      // those same words.
      const sent = model.calls[0]!.request.user;
      expect(sent.split('How do astronomers know how far away a star is?')).toHaveLength(2);
      const read = await readDiscussion(world, ravi, roomId, left.discussionId);
      if (read.status !== 'ready') throw new Error('expected ready');
      expect(read.messages.at(-1)).toMatchObject({ author: { kind: 'ai', residentId: 'r1', role: 'explainer' } });

      // Still waiting: on the topic's summary, in the room's count and nowhere in the asker's notices.
      const view = await memberView(world, ravi, roomId);
      expect(view.discussions.find((item) => item.discussionId === left.discussionId)).toMatchObject({
        tag: 'question',
        waiting: true,
        lastReplyBy: { ai: true },
      });
      expect(view.questions).toEqual({ waiting: 1, replies: [] });
      expect((await memberView(world, asha, roomId)).questions).toEqual({ waiting: 1, replies: [] });
    });

    it('tells its asker when a person answers, once, with the person’s name, and not when the asker blocked them', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, lena, omar] = (await joined(world, roomId, 3)) as [Friend, Friend, Friend];
      const left = unwrap(await leave(asha, roomId, { askNow: false }));
      unwrap(await say(world, lena, roomId, left.discussionId, 'Parallax again, but from space: the Gaia satellite.'));
      const answer = await memberView(world, asha, roomId);
      expect(answer.questions?.waiting).toBe(0);
      expect(answer.questions?.replies).toHaveLength(1);
      const [reply] = answer.questions!.replies;
      expect(reply).toMatchObject({
        discussionId: left.discussionId,
        title: 'How do astronomers know how far away a star is?',
        askedAt: world.clock.now.toISOString(),
        at: world.clock.now.toISOString(),
      });
      expect(reply?.by.personId).toBe(lena.person.personId);
      // Nobody else is told: the room says nothing is waiting any more, and Lena's own view has no notice.
      expect((await memberView(world, omar, roomId)).questions).toBeUndefined();
      expect((await memberView(world, lena, roomId)).questions).toBeUndefined();
      // The question no longer reads as waiting.
      expect(answer.discussions.find((item) => item.discussionId === left.discussionId)?.waiting).toBeUndefined();

      // Noticing it, or turning the switch off, takes the notice away; a stranger's switch is refused.
      expect((await notice(lena, roomId, left.discussionId, { noticed: true })).kind).toBe('refused');
      expect((await notice(omar, roomId, left.discussionId, { notify: false })).kind).toBe('refused');
      expect(unwrap(await notice(asha, roomId, left.discussionId, { noticed: true }))).toMatchObject({
        operation: 'question.notice',
        notify: true,
      });
      expect((await memberView(world, asha, roomId)).questions).toBeUndefined();
    });

    it('lets the asker turn the notice off before an answer, and a block hides the answerer from the asker alone', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, lena, omar] = (await joined(world, roomId, 3)) as [Friend, Friend, Friend];
      const quiet = unwrap(await leave(asha, roomId, { askNow: false, notify: false }));
      unwrap(await say(world, lena, roomId, quiet.discussionId, 'Parallax.'));
      expect((await memberView(world, asha, roomId)).questions).toBeUndefined();
      // Turning it on later shows the answer that is there.
      expect(unwrap(await notice(asha, roomId, quiet.discussionId, { notify: true })).notify).toBe(true);
      expect((await memberView(world, asha, roomId)).questions?.replies).toHaveLength(1);

      const blocked = unwrap(await leave(asha, roomId, { askNow: false, text: 'What is a light-year, exactly?' }));
      unwrap(await friendCommand(world.friends, asha, lena, 'block'));
      unwrap(await say(world, lena, roomId, blocked.discussionId, 'A year of light travel.'));
      const view = await memberView(world, asha, roomId);
      expect((view.questions?.replies ?? []).map((reply) => reply.discussionId)).not.toContain(blocked.discussionId);
      expect(JSON.stringify(view.questions ?? {})).not.toContain(lena.person.personId);
      // A different person answering is told as usual.
      unwrap(await say(world, omar, roomId, blocked.discussionId, 'The distance light covers in a year.'));
      expect((await memberView(world, asha, roomId)).questions?.replies.map((reply) => reply.by.personId)).toContain(
        omar.person.personId,
      );
    });

    it('takes the notice back when a moderator removes the answer, and counts the question as waiting again', async () => {
      begin();
      const { roomId, slug } = await seedRoom(world);
      const [asha, lena, mod] = (await joined(world, roomId, 3)) as [Friend, Friend, Friend];
      await makeModerator(world, slug, mod);
      const left = unwrap(await leave(asha, roomId, { askNow: false }));
      const said = unwrap(await say(world, lena, roomId, left.discussionId, 'Parallax, I think.'));
      expect((await memberView(world, asha, roomId)).questions?.replies).toHaveLength(1);
      unwrap(await hideMessage(world, mod, roomId, left.discussionId, said.messageId));
      expect((await memberView(world, asha, roomId)).questions).toEqual({ waiting: 1, replies: [] });
      expect((await memberView(world, lena, roomId)).questions).toEqual({ waiting: 1, replies: [] });
    });

    it('lets a person’s answer earn the room a star when somebody other than its author finds it Useful, and never a resident’s', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, lena] = (await joined(world, roomId, 2)) as [Friend, Friend];
      const left = unwrap(await leave(asha, roomId));
      const model = fixtureModel(() => explanation('Parallax: a nearby star shifts against far ones.'), {
        label: 'rooms-quiet',
      });
      const { harness } = fixtureRecordingHarness(database.db, { model });
      await world.contribute(harness)(world.queued.at(-1)!);
      const afterAi = await readDiscussion(world, lena, roomId, left.discussionId);
      if (afterAi.status !== 'ready') throw new Error('expected ready');
      const resident = afterAi.messages.at(-1)!;
      // A resident's answer can be marked, and earns nothing.
      unwrap(await markUseful(world, asha, roomId, left.discussionId, resident.messageId));
      expect(
        await world.db.selectFrom('rooms.stars').select('star_id').where('room_id', '=', roomId).execute(),
      ).toEqual([]);

      const said = unwrap(await say(world, lena, roomId, left.discussionId, 'Parallax again, but from space.'));
      // The author's own mark is refused; the asker's is a different person's and earns the star.
      expect((await markUseful(world, lena, roomId, left.discussionId, said.messageId)).kind).toBe('refused');
      unwrap(await markUseful(world, asha, roomId, left.discussionId, said.messageId));
      const stars = await world.db.selectFrom('rooms.stars').select(['act']).where('room_id', '=', roomId).execute();
      expect(stars).toEqual([{ act: 'answer_useful' }]);
    });

    it('is refused for a person who is not a member, in a paused room, and once its asker has left', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha] = (await joined(world, roomId, 1)) as [Friend];
      const [stranger] = (await joined(world, (await seedRoom(world)).roomId, 1)) as [Friend];
      expect((await leave(stranger, roomId)).kind).toBe('refused');
      const left = unwrap(await leave(asha, roomId, { askNow: false }));
      await world.db.updateTable('rooms.rooms').set({ status: 'paused' }).where('room_id', '=', roomId).execute();
      expect((await leave(asha, roomId)).kind).toBe('refused');
      await world.db.updateTable('rooms.rooms').set({ status: 'open' }).where('room_id', '=', roomId).execute();
      unwrap(await world.rooms.leave(asha.authority, { version, commandId: randomUUID(), roomId }));
      expect((await notice(asha, roomId, left.discussionId, { notify: false })).kind).toBe('refused');
      expect((await leave(asha, roomId)).kind).toBe('refused');
    });

    it('tells the asker of the first answer they can name, however many people they blocked spoke before', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, ...answerers] = (await joined(world, roomId, 7)) as [Friend, ...Friend[]];
      const left = unwrap(await leave(asha, roomId, { askNow: false }));
      for (const [index, person] of answerers.entries())
        unwrap(await say(world, person, roomId, left.discussionId, `Answer number ${index + 1}`));
      // The asker blocked the first five; the sixth is the first they can name.
      for (const person of answerers.slice(0, 5)) unwrap(await friendCommand(world.friends, asha, person, 'block'));
      const view = await memberView(world, asha, roomId);
      expect(view.questions?.replies.map((reply) => reply.by.personId)).toEqual([answerers[5]!.person.personId]);
      // With all of them blocked there is nobody to name, and the question is not waiting either: people did answer.
      unwrap(await friendCommand(world.friends, asha, answerers[5]!, 'block'));
      expect((await memberView(world, asha, roomId)).questions).toBeUndefined();
    });

    it('is left, answered and noticed while recording is paused: a question is conversation, not something recorded', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, lena] = (await joined(world, roomId, 2)) as [Friend, Friend];
      await world.db
        .updateTable('identity.universes')
        .set({ recording_on: false, recording_generation: 2 })
        .where('account_id', '=', asha.accountId)
        .execute();
      const left = unwrap(await leave(asha, roomId, { askNow: false }));
      expect(left).toMatchObject({ operation: 'question.leave', replayed: false });
      unwrap(await say(world, lena, roomId, left.discussionId, 'Parallax.'));
      expect((await memberView(world, asha, roomId)).questions?.replies).toHaveLength(1);
      expect(unwrap(await notice(asha, roomId, left.discussionId, { noticed: true }))).toMatchObject({
        operation: 'question.notice',
      });
      expect((await memberView(world, asha, roomId)).questions).toBeUndefined();
    });

    it('writes nothing to a person’s own universe', async () => {
      begin();
      const { roomId } = await seedRoom(world);
      const [asha, lena] = (await joined(world, roomId, 2)) as [Friend, Friend];
      const personal = await rowsIn(world.db, PERSONAL_UNIVERSE_SCHEMAS);
      const left = unwrap(await leave(asha, roomId));
      unwrap(await say(world, lena, roomId, left.discussionId, 'Parallax.'));
      unwrap(await notice(asha, roomId, left.discussionId, { noticed: true }));
      await memberView(world, asha, roomId);
      expect(await rowsIn(world.db, PERSONAL_UNIVERSE_SCHEMAS)).toBe(personal);
    });
  });

  describe('the words of a left question', () => {
    const NEUTRAL = 'A topic from a message';
    const WORDS = 'QUESTION-WORDS how do astronomers weigh a faraway star?';

    /** Every place the title is read: the room's list, the topics list, the discussion itself and the card in General. */
    async function titlesSeenBy(person: Friend, roomId: string, discussionId: string): Promise<string[]> {
      const view = await memberView(world, person, roomId);
      const stream = await readDiscussion(world, person, roomId, view.general.discussionId);
      if (stream.status !== 'ready') throw new Error('expected ready');
      const own = await readDiscussion(world, person, roomId, discussionId);
      if (own.status !== 'ready') throw new Error('expected ready');
      const cards = stream.messages.flatMap((message) =>
        message.status === 'available' &&
        message.body.kind === 'topic' &&
        message.body.topic.discussionId === discussionId
          ? [message.body.topic.title]
          : [],
      );
      return [
        view.discussions.find((item) => item.discussionId === discussionId)?.title ?? '(absent)',
        (await topicsOf(world, person, roomId, 'new', 'question')).find((item) => item.discussionId === discussionId)
          ?.title ?? '(absent)',
        own.discussion.title,
        ...cards,
      ];
    }
    const everywhere = (title: string) => [title, title, title, title];

    async function leftQuestion() {
      const t0 = begin();
      const { roomId, slug } = await seedRoom(world);
      const [asha, ravi, omar, mod] = (await joined(world, roomId, 4)) as [Friend, Friend, Friend, Friend];
      await makeModerator(world, slug, mod);
      const left = unwrap(await leave(asha, roomId, { text: WORDS, askNow: false }));
      return { t0, roomId, asha, ravi, omar, mod, discussionId: left.discussionId };
    }

    it('is a title made from its first message, as any topic begun from a message is', async () => {
      const { discussionId, asha, roomId } = await leftQuestion();
      const row = await world.db
        .selectFrom('rooms.discussions')
        .select(['title', 'title_derived', 'origin_message_id'])
        .where('discussion_id', '=', discussionId)
        .executeTakeFirstOrThrow();
      const first = await world.db
        .selectFrom('rooms.messages')
        .select('message_id')
        .where('discussion_id', '=', discussionId)
        .where('sequence', '=', '1')
        .executeTakeFirstOrThrow();
      expect(row).toEqual({ title: WORDS, title_derived: true, origin_message_id: first.message_id });
      // Its asker reads their own words, and so does anyone who may read the message.
      expect(await titlesSeenBy(asha, roomId, discussionId)).toEqual(everywhere(WORDS));
    });

    it('reads as the neutral title for everyone while a moderator has removed its first message, and the words return when it is restored', async () => {
      const { roomId, asha, ravi, mod, discussionId } = await leftQuestion();
      const first = await world.db
        .selectFrom('rooms.messages')
        .select('message_id')
        .where('discussion_id', '=', discussionId)
        .where('sequence', '=', '1')
        .executeTakeFirstOrThrow();
      unwrap(await hideMessage(world, mod, roomId, discussionId, first.message_id));
      for (const person of [asha, ravi, mod])
        expect(await titlesSeenBy(person, roomId, discussionId), 'removed').toEqual(everywhere(NEUTRAL));
      unwrap(await hideMessage(world, mod, roomId, discussionId, first.message_id, false));
      expect(await titlesSeenBy(ravi, roomId, discussionId)).toEqual(everywhere(WORDS));
    });

    it('reads as the neutral title for a reader who blocked the asker, and as the words for everyone else', async () => {
      const { roomId, asha, ravi, omar, discussionId } = await leftQuestion();
      unwrap(await friendCommand(world.friends, ravi, asha, 'block'));
      // The blocked asker's card in General is collapsed for the blocker, so it is not a place the title is read.
      expect(await titlesSeenBy(ravi, roomId, discussionId)).toEqual([NEUTRAL, NEUTRAL, NEUTRAL]);
      expect(await titlesSeenBy(omar, roomId, discussionId)).toEqual(everywhere(WORDS));
      expect(await titlesSeenBy(asha, roomId, discussionId)).toEqual(everywhere(WORDS));
    });

    it('is the neutral title, stored, once its asker deletes their account, and the asker’s own file held the words until then', async () => {
      const { roomId, asha, ravi, discussionId } = await leftQuestion();
      const exported = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(asha.authority, (scope) =>
        exportCurrentPerson(scope, { accountId: asha.accountId }, openToEveryone),
      );
      if (exported.kind !== 'entered') throw new Error('export refused');
      expect(JSON.stringify(exported.value.sections['rooms'])).toContain('QUESTION-WORDS');

      const receiptId = randomUUID();
      const deleting = deleteAccountFor(database.db, boss, {
        eraseAccountData: eraseCurrentAccount,
        lockTimeoutMs: 5_000,
      });
      expect((await deleting.request(asha.authority, { receiptId })).kind).toBe('accepted');
      expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');

      // The words are gone from the stored title and from every message, not merely hidden when served.
      expect(
        (
          await world.db
            .selectFrom('rooms.discussions')
            .select('title')
            .where('discussion_id', '=', discussionId)
            .executeTakeFirstOrThrow()
        ).title,
      ).toBe(NEUTRAL);
      expect(
        (
          await sql<{ n: string }>`
            select (select count(*) from rooms.discussions where room_id = ${roomId}::uuid and title like '%QUESTION-WORDS%')
              + (select count(*) from rooms.messages message join rooms.discussions discussion using (discussion_id)
                  where discussion.room_id = ${roomId}::uuid and message.body_text like '%QUESTION-WORDS%') as n`.execute(
            world.db,
          )
        ).rows[0]!.n,
      ).toBe('0');
      // The card the asker left in General went with their account; the topic stays, under the neutral title.
      expect(await titlesSeenBy(ravi, roomId, discussionId)).toEqual([NEUTRAL, NEUTRAL, NEUTRAL]);
      // A question whose asker is gone waits for no one: the room's count and the topic's flag say the same.
      const after = await memberView(world, ravi, roomId);
      expect(after.questions).toBeUndefined();
      expect(after.discussions.find((item) => item.discussionId === discussionId)?.waiting).toBeUndefined();
    });
  });

  describe('the quiet pill', () => {
    it('counts a person’s words and never a resident’s, so an AI answer cannot make an empty room look busy', async () => {
      const t0 = begin();
      const { roomId } = await seedRoom(world);
      const [asha] = (await joined(world, roomId, 1)) as [Friend];
      expect((await memberView(world, asha, roomId)).lastMessageAt).toBeUndefined();
      const left = unwrap(await leave(asha, roomId));
      expect((await memberView(world, asha, roomId)).lastMessageAt).toBe(t0.toISOString());
      // Three hours later a resident answers: the room's last message is still the person's.
      at(3 * HOUR, t0);
      const model = fixtureModel(() => explanation('Parallax: a nearby star shifts against far ones.'), {
        label: 'rooms-quiet',
      });
      const { harness } = fixtureRecordingHarness(database.db, { model });
      await world.contribute(harness)(world.queued.at(-1)!);
      const read = await readDiscussion(world, asha, roomId, left.discussionId);
      if (read.status !== 'ready') throw new Error('expected ready');
      expect(read.messages.at(-1)).toMatchObject({ author: { kind: 'ai' }, recordedAt: world.clock.now.toISOString() });
      expect((await memberView(world, asha, roomId)).lastMessageAt).toBe(t0.toISOString());
    });
  });
});
