/** Inviting a friend into a thread that has already started, over real PostgreSQL (#1041, D-510). */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ContentThreadRef } from '@knowscroll/contracts';
import { eraseCurrentAccount } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { befriend, consumptionRows, friendCommand, seedFriend, talkCases, type Friend } from '../support/talk.js';
import { declareSeries, seedReel } from '../support/thread-fixtures.js';

const version = 'content-thread.v1' as const;
const text = (value: string) => ({ kind: 'text' as const, text: value });
const unavailable = { kind: 'refused', code: 'unavailable' };
const morning = '2026-10-24T08:00:00.000Z';

function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}

describe('inviting a friend into a thread that has started (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let cases: ReturnType<typeof talkCases>;
  const clock = { now: new Date(morning) };

  beforeAll(async () => {
    database = await createTestDatabase<Database>('social_thread_invites');
    cases = talkCases(database.db, clock);
  });
  afterAll(async () => {
    await database.drop();
  });
  beforeEach(() => {
    clock.now = new Date(morning);
  });

  const threads = () => cases.threads;
  const person = () => seedFriend(database.db, cases.friends);
  const friendsWith = (a: Friend, b: Friend) => befriend(cases.friends, a, b);
  const inbox = async (actor: Friend) =>
    unwrap(await threads().inbox(actor.authority, { version, readId: randomUUID(), limit: 50 }));
  const inboxRevision = async (actor: Friend) => (await inbox(actor)).viewRevision;
  async function invitationOf(actor: Friend, threadId: string): Promise<ContentThreadRef> {
    const item = (await inbox(actor)).items.find(
      (candidate) => candidate.state === 'invited' && candidate.thread.threadId === threadId,
    );
    if (!item) throw new Error('CI invitation missing');
    return item.thread;
  }
  const read = async (actor: Friend, thread: ContentThreadRef) =>
    unwrap(await threads().read(actor.authority, { version, readId: randomUUID(), thread, limit: 50 }));
  async function ready(actor: Friend, thread: ContentThreadRef) {
    const found = await read(actor, thread);
    if (found.status !== 'ready') throw new Error(`CI thread is ${found.status}`);
    return found;
  }
  const changes = async (actor: Friend, thread: ContentThreadRef, cursor: string) =>
    unwrap(await threads().changes(actor.authority, { version, readId: randomUUID(), thread, limit: 50, cursor }));
  const send = async (actor: Friend, thread: ContentThreadRef, value: string) =>
    unwrap(await threads().send(actor.authority, { version, commandId: randomUUID(), thread, body: text(value) }));
  const answer = (actor: Friend, thread: ContentThreadRef, response: 'join' | 'decline') =>
    threads().respond(actor.authority, { version, commandId: randomUUID(), thread, response });
  const leave = async (actor: Friend, thread: ContentThreadRef) =>
    unwrap(await threads().leave(actor.authority, { version, commandId: randomUUID(), thread }));
  const invite = (
    actor: Friend,
    thread: ContentThreadRef,
    friend: { person: { personId: string } },
    commandId: string = randomUUID(),
  ) => threads().invite(actor.authority, { version, commandId, thread, personId: friend.person.personId });
  const memberRows = (threadId: string) =>
    database.db
      .selectFrom('social.conversation_members')
      .select(['account_id', 'pending', 'left_at', 'invited_at', 'invited_after_sequence', 'membership_revision'])
      .where('conversation_id', '=', threadId)
      .execute();
  const names = (view: { participants: readonly { person: { handle: string } }[] }) =>
    view.participants.map((participant) => participant.person.handle).sort();

  /** Asha started a thread with Ravi, who joined. Ravi is also a friend of Kenji, whom Asha does not know. */
  async function begun(options: { readonly parts?: number } = {}) {
    const [asha, ravi, kenji] = [await person(), await person(), await person()] as [Friend, Friend, Friend];
    await friendsWith(asha, ravi);
    await friendsWith(ravi, kenji);
    const reels = [];
    for (let part = 0; part < (options.parts ?? 1); part++) reels.push(await seedReel(database.db));
    if (reels.length > 1) await declareSeries(database.db, `ci-series-${randomUUID()}`, reels);
    const started = unwrap(
      await threads().create(asha.authority, {
        version,
        commandId: randomUUID(),
        root: { assetId: reels[0]!.assetId, assetRevision: 1 },
        friendPersonIds: [ravi.person.personId],
        name: 'Black holes',
      }),
    );
    const threadId = started.thread.threadId;
    const refs = { asha: started.thread, ravi: await invitationOf(ravi, threadId) };
    unwrap(await answer(ravi, refs.ravi, 'join'));
    return { asha, ravi, kenji, refs, threadId };
  }

  /** The person's account, deleted the way the product deletes it. */
  async function deleteAccount(actor: Friend) {
    const boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
    await boss.start();
    try {
      const deleting = deleteAccountFor(database.db, boss, {
        eraseAccountData: eraseCurrentAccount,
        lockTimeoutMs: 5_000,
      });
      const receiptId = randomUUID();
      expect((await deleting.request(actor.authority, { receiptId })).kind).toBe('accepted');
      expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
    } finally {
      await boss.stop({ graceful: false });
    }
  }

  describe('the invitation', () => {
    it('is sent by anybody who takes part, to a friend the others need not know', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      await send(asha, refs.asha, 'said before Kenji came');
      const cursor = (await ready(asha, refs.asha)).catchUpCursor;
      const evidence = await consumptionRows(database.db);
      clock.now = new Date('2026-10-26T09:30:00Z');
      const accepted = unwrap(await invite(ravi, refs.ravi, kenji));
      clock.now = new Date(morning);
      expect(accepted).toMatchObject({
        operation: 'thread.invite',
        thread: refs.ravi,
        personId: kenji.person.personId,
        replayed: false,
      });

      // Kenji sees who invited him and nothing of what was said, nor who else is there or how many.
      const ref = await invitationOf(kenji, threadId);
      const invitation = await read(kenji, ref);
      expect(invitation).toMatchObject({ status: 'invitation', invitedBy: { handle: ravi.person.handle } });
      for (const hidden of ['said before Kenji came', asha.person.handle, 'participantCount', 'invites'])
        expect(JSON.stringify(invitation)).not.toContain(hidden);
      const [listed] = (await inbox(kenji)).items;
      expect(listed).toMatchObject({
        state: 'invited',
        latestMessageSequence: 0,
        people: [{ handle: ravi.person.handle }],
        lastActivityAt: '2026-10-26T09:30:00.000Z',
      });
      expect(listed).not.toHaveProperty('lastMessage');

      // The others see his name, not joined yet, and a line after the message that was the newest then.
      const open = await ready(asha, refs.asha);
      expect(open.participants.find((one) => one.person.handle === kenji.person.handle)).toMatchObject({
        role: 'member',
        joined: false,
        you: false,
      });
      const line = { person: kenji.person, by: ravi.person, afterSequence: 1, invitedAt: '2026-10-26T09:30:00.000Z' };
      expect(open.invites).toEqual([line]);
      expect(open.latestMessageSequence, 'the line is not a message').toBe(1);
      // A thread that is open learns it without a new message.
      expect(await changes(asha, refs.asha, cursor)).toMatchObject({
        status: 'ready',
        changes: [],
        invites: [line],
        own: { muted: false },
      });
      expect(await consumptionRows(database.db)).toBe(evidence);
    });

    it('opens nothing before the answer: no messages, places or calls, and nothing can be sent', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun({ parts: 2 });
      await send(asha, refs.asha, 'a secret until he joins');
      unwrap(await threads().setPlace(asha.authority, { version, thread: refs.asha, part: 2, state: 'on' }));
      const { catchUpCursor } = await ready(asha, refs.asha);
      unwrap(await invite(ravi, refs.ravi, kenji));
      const thread = await invitationOf(kenji, threadId);
      const base = { version, readId: randomUUID(), thread };
      const answers = [
        await threads().changes(kenji.authority, { ...base, limit: 50, cursor: catchUpCursor }),
        await threads().places(kenji.authority, base),
        await threads().calls(kenji.authority, base),
      ].map((result) => unwrap<{ status: string }>(result));
      expect(answers.map((found) => found.status)).toEqual(['unavailable', 'unavailable', 'unavailable']);
      expect(
        await threads().send(kenji.authority, { version, commandId: randomUUID(), thread, body: text('hello') }),
      ).toEqual(unavailable);
      expect(await invite(kenji, thread, asha), 'somebody who has not joined invites nobody').toEqual(unavailable);
    });

    it('lets a friend who joins read everything already said, and the line stays', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      await send(asha, refs.asha, 'one');
      await send(ravi, refs.ravi, 'two');
      unwrap(await invite(ravi, refs.ravi, kenji));
      await send(asha, refs.asha, 'three');
      const thread = await invitationOf(kenji, threadId);
      unwrap(await answer(kenji, thread, 'join'));
      const view = await ready(kenji, thread);
      expect(view.messages.map((message) => message.status === 'available' && message.body)).toEqual([
        text('one'),
        text('two'),
        text('three'),
      ]);
      expect(view.invites).toEqual([{ person: kenji.person, by: ravi.person, afterSequence: 2, invitedAt: morning }]);
      expect(view.participants.every((one) => one.joined)).toBe(true);
      // He takes part like anybody: he can write, and invite a friend of his own.
      await send(kenji, thread, 'four');
      const meera = await person();
      await friendsWith(kenji, meera);
      unwrap(await invite(kenji, thread, meera));
      expect((await ready(asha, refs.asha)).invites.map((line) => line.person.handle)).toEqual([
        kenji.person.handle,
        meera.person.handle,
      ]);
    });

    it('is answered again in the same words on a retry, and the same command never invites another person', async () => {
      const { ravi, kenji, refs, threadId } = await begun();
      const other = await person();
      await friendsWith(ravi, other);
      const commandId = randomUUID();
      unwrap(await invite(ravi, refs.ravi, kenji, commandId));
      expect(unwrap(await invite(ravi, refs.ravi, kenji, commandId))).toMatchObject({ replayed: true });
      expect(await invite(ravi, refs.ravi, other, commandId)).toEqual({ kind: 'refused', code: 'command_key_reused' });
      expect(await memberRows(threadId)).toHaveLength(3);
    });

    it('tells the people who take part and the friend, and nobody else', async () => {
      const { asha, ravi, kenji, refs } = await begun();
      const waiting = await person();
      await friendsWith(asha, waiting);
      unwrap(await invite(asha, refs.asha, waiting));
      const everybody = [asha, ravi, kenji, waiting];
      const before = await Promise.all(everybody.map(inboxRevision));
      unwrap(await invite(ravi, refs.ravi, kenji));
      const after = await Promise.all(everybody.map(inboxRevision));
      expect(after.map((revision, index) => revision !== before[index])).toEqual([true, true, true, false]);
    });
  });

  describe('who can’t be invited', () => {
    it('refuses each of them with the same answer, and writes nothing', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      const stranger = await person();
      const [removed, blockedByHim, blockedHer] = [await person(), await person(), await person()] as [
        Friend,
        Friend,
        Friend,
      ];
      for (const friend of [removed, blockedByHim, blockedHer]) await friendsWith(ravi, friend);
      unwrap(await friendCommand(cases.friends, ravi, removed, 'remove'));
      unwrap(await friendCommand(cases.friends, ravi, blockedByHim, 'block'));
      unwrap(await friendCommand(cases.friends, blockedHer, ravi, 'block'));
      // Kenji is still Ravi's friend, but he blocked Asha, who is in the thread.
      unwrap(await friendCommand(cases.friends, kenji, asha, 'block'));
      const before = await memberRows(threadId);
      const revision = await inboxRevision(asha);
      const nobody = { person: { personId: randomUUID() } };
      for (const friend of [stranger, removed, blockedByHim, blockedHer, kenji, asha, ravi, nobody])
        expect(await invite(ravi, refs.ravi, friend)).toEqual(unavailable);
      expect(await memberRows(threadId)).toEqual(before);
      expect(await inboxRevision(asha)).toBe(revision);
    });

    it('refuses a friend whom somebody in the thread blocked', async () => {
      const { asha, ravi, kenji, refs } = await begun();
      unwrap(await friendCommand(cases.friends, asha, kenji, 'block'));
      expect(await invite(ravi, refs.ravi, kenji)).toEqual(unavailable);
      unwrap(await friendCommand(cases.friends, asha, kenji, 'unblock'));
      expect((await invite(ravi, refs.ravi, kenji)).kind).toBe('ok');
    });

    it('still looks at a block by somebody who left, when what they wrote is there to be read', async () => {
      const wrote = await begun();
      await send(wrote.asha, wrote.refs.asha, 'Only for us');
      unwrap(await friendCommand(cases.friends, wrote.asha, wrote.kenji, 'block'));
      await leave(wrote.asha, wrote.refs.asha);
      expect(await invite(wrote.ravi, wrote.refs.ravi, wrote.kenji)).toEqual(unavailable);

      const silent = await begun();
      unwrap(await friendCommand(cases.friends, silent.asha, silent.kenji, 'block'));
      await leave(silent.asha, silent.refs.asha);
      expect((await invite(silent.ravi, silent.refs.ravi, silent.kenji)).kind).toBe('ok');
    });

    it('refuses somebody who is invited already, and a person who is not in the thread can invite nobody', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      unwrap(await invite(ravi, refs.ravi, kenji));
      await friendsWith(asha, kenji);
      expect(await invite(asha, refs.asha, kenji)).toEqual(unavailable);
      const stranger = await person();
      const friend = await person();
      await friendsWith(stranger, friend);
      expect(await invite(stranger, refs.asha, friend)).toEqual(unavailable);
      await friendsWith(asha, friend);
      await leave(asha, refs.asha);
      expect(await invite(asha, refs.asha, friend)).toEqual(unavailable);
      expect(await memberRows(threadId)).toHaveLength(3);
    });

    it('holds nine people, and two who ask for the last place at once do not both get it', async () => {
      const { asha, ravi, refs, threadId } = await begun();
      for (let seat = 0; seat < 6; seat++) {
        const friend = await person();
        await friendsWith(asha, friend);
        unwrap(await invite(asha, refs.asha, friend));
      }
      const [one, two] = [await person(), await person()] as [Friend, Friend];
      await friendsWith(asha, one);
      await friendsWith(ravi, two);
      const both = await Promise.all([invite(asha, refs.asha, one), invite(ravi, refs.ravi, two)]);
      expect(both.map((result) => result.kind).sort()).toEqual(['ok', 'refused']);
      expect(await memberRows(threadId)).toHaveLength(9);
      const won = both[0]?.kind === 'ok' ? one : two;
      // A place that was given back can be given again.
      unwrap(await answer(won, await invitationOf(won, threadId), 'decline'));
      const late = await person();
      await friendsWith(asha, late);
      unwrap(await invite(asha, refs.asha, late));
      expect((await ready(asha, refs.asha)).participants).toHaveLength(9);
    });

    it('can be read when all nine were invited later, because those who began it have left', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      unwrap(await invite(ravi, refs.ravi, kenji));
      const thread = await invitationOf(kenji, threadId);
      unwrap(await answer(kenji, thread, 'join'));
      await leave(asha, refs.asha);
      await leave(ravi, refs.ravi);
      for (let seat = 0; seat < 8; seat++) {
        const friend = await person();
        await friendsWith(kenji, friend);
        unwrap(await invite(kenji, thread, friend));
      }
      const view = await ready(kenji, thread);
      expect([view.participants.length, view.invites.length]).toEqual([9, 9]);
      expect(await changes(kenji, thread, view.catchUpCursor)).toMatchObject({ status: 'ready' });
    });
  });

  describe('afterwards', () => {
    it('drops the line and the name of a friend who says no, who can be invited again by anybody', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      unwrap(await invite(ravi, refs.ravi, kenji));
      const first = await invitationOf(kenji, threadId);
      unwrap(await answer(kenji, first, 'decline'));
      const view = await ready(asha, refs.asha);
      expect(view.invites).toEqual([]);
      expect(names(view)).not.toContain(kenji.person.handle);
      expect((await inbox(kenji)).items).toEqual([]);

      await send(asha, refs.asha, 'a message between');
      await friendsWith(asha, kenji);
      unwrap(await invite(asha, refs.asha, kenji));
      const second = await invitationOf(kenji, threadId);
      expect(second.membershipRevision).toBe(first.membershipRevision + 1);
      expect((await ready(ravi, refs.ravi)).invites).toEqual([
        { person: kenji.person, by: asha.person, afterSequence: 1, invitedAt: morning },
      ]);
      // The old reference opens nothing.
      expect(await read(kenji, first)).toMatchObject({ status: 'unavailable' });
      expect(await answer(kenji, first, 'join')).toEqual(unavailable);
      expect((await answer(kenji, second, 'join')).kind).toBe('ok');
    });

    it('lets somebody who left come back, with no place or pick from before', async () => {
      const { asha, ravi, refs, threadId } = await begun({ parts: 2 });
      unwrap(await threads().setPlace(ravi.authority, { version, thread: refs.ravi, part: 2, state: 'on' }));
      await leave(ravi, refs.ravi);
      expect((await ready(asha, refs.asha)).participants).toHaveLength(1);
      unwrap(await invite(asha, refs.asha, ravi));
      const again = await invitationOf(ravi, threadId);
      unwrap(await answer(ravi, again, 'join'));
      expect((await ready(ravi, again)).participants).toHaveLength(2);
      expect(
        unwrap(await threads().places(ravi.authority, { version, readId: randomUUID(), thread: again })),
      ).toMatchObject({ status: 'ready', places: [] });
    });

    it('ends an invitation nobody answered when the person who sent it leaves', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      unwrap(await invite(ravi, refs.ravi, kenji));
      const thread = await invitationOf(kenji, threadId);
      await leave(ravi, refs.ravi);
      expect(await read(kenji, thread)).toMatchObject({ status: 'unavailable' });
      expect((await inbox(kenji)).items).toEqual([]);
      expect(await answer(kenji, thread, 'join')).toEqual(unavailable);
      expect(await ready(asha, refs.asha)).toMatchObject({ invites: [], participants: [{ person: asha.person }] });
    });

    it('keeps a friend who joined when the person who invited them leaves, and names nobody in the line', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      unwrap(await invite(ravi, refs.ravi, kenji));
      const thread = await invitationOf(kenji, threadId);
      unwrap(await answer(kenji, thread, 'join'));
      await leave(ravi, refs.ravi);
      expect((await ready(asha, refs.asha)).invites).toEqual([
        { person: kenji.person, afterSequence: 0, invitedAt: morning },
      ]);
      // He stands on his own now: losing the friendship with Ravi changes nothing.
      unwrap(await friendCommand(cases.friends, ravi, kenji, 'remove'));
      await send(kenji, thread, 'still here');
    });

    it('ends with the friendship it rests on', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      unwrap(await invite(ravi, refs.ravi, kenji));
      const thread = await invitationOf(kenji, threadId);
      unwrap(await friendCommand(cases.friends, ravi, kenji, 'remove'));
      expect(await read(kenji, thread)).toMatchObject({ status: 'unavailable' });
      expect((await ready(asha, refs.asha)).invites).toEqual([]);
      // Friends again, once a new request can be sent (a week after the first one). The old invitation stays ended, and a new
      // one can be sent.
      clock.now = new Date('2026-11-01T08:00:00Z');
      await friendsWith(kenji, ravi);
      expect(await read(kenji, thread)).toMatchObject({ status: 'unavailable' });
      unwrap(await invite(ravi, refs.ravi, kenji));
      expect((await answer(kenji, await invitationOf(kenji, threadId), 'join')).kind).toBe('ok');
    });

    it('keeps or ends them in the same way when the person who invited them deletes their account', async () => {
      const { asha, ravi, kenji, refs, threadId } = await begun();
      const waiting = await person();
      await friendsWith(ravi, waiting);
      unwrap(await invite(ravi, refs.ravi, kenji));
      unwrap(await invite(ravi, refs.ravi, waiting));
      const thread = await invitationOf(kenji, threadId);
      const unanswered = await invitationOf(waiting, threadId);
      unwrap(await answer(kenji, thread, 'join'));
      await deleteAccount(ravi);
      const view = await ready(kenji, thread);
      expect(names(view)).toEqual([asha.person.handle, kenji.person.handle].sort());
      expect(view.invites).toEqual([{ person: kenji.person, afterSequence: 0, invitedAt: morning }]);
      expect(await read(waiting, unanswered)).toMatchObject({ status: 'unavailable' });
    });
  });
});
