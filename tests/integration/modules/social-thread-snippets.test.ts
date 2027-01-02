/** Snippets, episodes and erasure of content threads over real PostgreSQL. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { momentAnchorOf, quoteHash, type Scroll } from '@knowscroll/scroll-model';
import { DELETED_ACCOUNT_LABEL, type ContentThreadRef, type SnippetAnchor } from '@knowscroll/contracts';
import { eraseCurrentAccount, personalStores } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { storyEvidence } from '../../../packages/backend/src/modules/content/adapters/story.fixture.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  befriend,
  consumptionRows,
  friendCommand,
  seedFriend,
  talkCases,
  withdraw,
  type Friend,
} from '../support/talk.js';
import { activateFor, addReelRevision, declareSeries, seedReel, type SeededAsset } from '../support/thread-fixtures.js';
import { storeStory, type StoredStory } from '../support/story.js';

const version = 'content-thread.v1' as const;
const socialErasure = personalStores.find((declaration) => declaration.module === 'social')!;

function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}

/** One paragraph of a Scroll as a shared passage: the whole of it, with a hash of its words and never the words. */
const passageOf = (document: Scroll, id = 'p4') => {
  const quote = document.paragraphs.find((paragraph) => paragraph.id === id)!.text;
  return { quote, anchor: momentAnchorOf({ stopId: id, quote }) };
};

describe('thread snippets and episodes (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let cases: ReturnType<typeof talkCases>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('social_thread_snippets');
    cases = talkCases(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  const threads = () => cases.threads;
  const view = (actor: Friend, thread: ContentThreadRef, limit = 50) =>
    threads().read(actor.authority, { version, readId: randomUUID(), thread, limit });
  async function ready(actor: Friend, thread: ContentThreadRef) {
    const found = unwrap(await view(actor, thread));
    if (found.status !== 'ready') throw new Error(`CI thread is ${found.status}`);
    return found;
  }
  const sendSnippet = (
    actor: Friend,
    thread: ContentThreadRef,
    target: { assetId: string; assetRevision: number },
    anchor: SnippetAnchor,
    note?: string,
    commandId = randomUUID(),
  ) =>
    threads().send(actor.authority, {
      version,
      commandId,
      thread,
      body: { kind: 'snippet', target, anchor, ...(note === undefined ? {} : { note }) },
    });
  const open = (actor: Friend, thread: ContentThreadRef, messageId: string) =>
    threads().openSnippet(actor.authority, { version, readId: randomUUID(), thread, messageId });

  interface Series {
    readonly a: Friend;
    readonly b: Friend;
    readonly aRef: ContentThreadRef;
    readonly bRef: ContentThreadRef;
    readonly reel: SeededAsset;
    readonly attention: StoredStory;
    readonly weight: StoredStory;
  }

  /** Asha and Ravi in a thread on a three-part series: a Reel, then two Scrolls. */
  async function seriesThread(): Promise<Series> {
    const a = await seedFriend(database.db, cases.friends);
    const b = await seedFriend(database.db, cases.friends);
    await befriend(cases.friends, a, b);
    const reel = await seedReel(database.db, { durationMs: 30_000, title: 'The edge' });
    const attention = await storeStory(database.db);
    const weight = await storeStory(database.db);
    await declareSeries(database.db, `ci-series-${randomUUID()}`, [reel, attention, weight]);
    const created = unwrap(
      await threads().create(a.authority, {
        version,
        commandId: randomUUID(),
        root: { assetId: reel.assetId, assetRevision: 1 },
        friendPersonIds: [b.person.personId],
      }),
    );
    const [invitation] = unwrap(await threads().inbox(b.authority, { version, readId: randomUUID(), limit: 50 })).items;
    if (!invitation) throw new Error('CI invitation missing');
    unwrap(
      await threads().respond(b.authority, {
        version,
        commandId: randomUUID(),
        thread: invitation.thread,
        response: 'join',
      }),
    );
    return { a, b, aRef: created.thread, bRef: invitation.thread, reel, attention, weight };
  }

  const snippetRows = async (thread: ContentThreadRef) =>
    (
      await database.db
        .selectFrom('social.message_snippets as s')
        .innerJoin('social.messages as m', 'm.message_id', 's.message_id')
        .select('s.message_id')
        .where('m.conversation_id', '=', thread.threadId)
        .execute()
    ).length;
  const exact = (asset: SeededAsset) => ({ assetId: asset.assetId, assetRevision: 1 });
  const refused = (code: string) => ({ kind: 'refused', code });

  describe('episodes', () => {
    it('lists the declared series by part with the caller’s own visited marker only', async () => {
      const { a, b, aRef, bRef, reel, attention, weight } = await seriesThread();
      const asha = await ready(a, aRef);
      expect(asha.sequence).toEqual({ kind: 'series', total: 3 });
      expect(asha.episodes.map((episode) => [episode.part, episode.kind, episode.state, episode.visited])).toEqual([
        [1, 'reel', 'ready', false],
        [2, 'scroll', 'ready', false],
        [3, 'scroll', 'ready', false],
      ]);
      expect(asha.episodes[0]).toMatchObject({ assetId: reel.assetId, title: 'The edge' });

      // Asha opened and activated Part 1: her own marker, never visible in Ravi's view.
      await activateFor(database.db, a, reel.assetId, 'reel');
      expect((await ready(a, aRef)).episodes.map((episode) => episode.visited)).toEqual([true, false, false]);
      expect((await ready(b, bRef)).episodes.map((episode) => episode.visited)).toEqual([false, false, false]);

      // A corrected unit says so, a withdrawn one says so, and nothing is substituted.
      await storeStory(database.db, { replaces: attention });
      await withdraw(database.db, weight.assetId);
      expect((await ready(a, aRef)).episodes.map((episode) => [episode.part, episode.state])).toEqual([
        [1, 'ready'],
        [2, 'corrected'],
        [3, 'unavailable'],
      ]);
    });

    it('is the one item alone when the root is in no series', async () => {
      const a = await seedFriend(database.db, cases.friends);
      const b = await seedFriend(database.db, cases.friends);
      await befriend(cases.friends, a, b);
      const scroll = await storeStory(database.db);
      const created = unwrap(
        await threads().create(a.authority, {
          version,
          commandId: randomUUID(),
          root: exact(scroll),
          friendPersonIds: [b.person.personId],
        }),
      );
      const asha = await ready(a, created.thread);
      expect(asha.sequence).toEqual({ kind: 'single' });
      expect(asha.episodes).toHaveLength(1);
      expect(asha.episodes[0]).not.toHaveProperty('part');
    });
  });

  describe('a Reel moment', () => {
    it('is stored against the exact revision and shown to the other member', async () => {
      const { a, b, aRef, bRef, reel } = await seriesThread();
      const commandId = randomUUID();
      const range: SnippetAnchor = { kind: 'reel_range', startMs: 18_000, endMs: 29_000 };
      const sent = unwrap(await sendSnippet(a, aRef, exact(reel), range, 'Look at this moment', commandId));
      expect(sent).toMatchObject({ sent: { kind: 'snippet', anchor: 'reel_range' }, messageSequence: 1 });
      expect(unwrap(await sendSnippet(a, aRef, exact(reel), range, 'Look at this moment', commandId))).toMatchObject({
        replayed: true,
        messageSequence: 1,
      });
      const ravi = await ready(b, bRef);
      expect(ravi.messages).toHaveLength(1);
      expect(ravi.messages[0]).toMatchObject({
        status: 'available',
        author: { handle: a.person.handle },
        body: {
          kind: 'snippet',
          note: 'Look at this moment',
          snippet: { kind: 'reel_range', startMs: 18_000, endMs: 29_000, content: { status: 'available' } },
        },
      });
    });

    it('refuses what does not fit the Reel, and writes nothing', async () => {
      const { a, aRef, reel, attention } = await seriesThread();
      const range = (startMs: number, endMs: number): SnippetAnchor => ({ kind: 'reel_range', startMs, endMs });
      const invalid = refused('invalid_input');
      expect(await sendSnippet(a, aRef, exact(reel), range(25_000, 31_000))).toEqual(invalid);
      expect(await sendSnippet(a, aRef, exact(reel), range(10_000, 10_500))).toEqual(invalid);
      expect(await sendSnippet(a, aRef, exact(reel), range(20_000, 10_000))).toEqual(invalid);
      expect(await sendSnippet(a, aRef, exact(reel), range(1_000.5, 9_000))).toEqual(invalid);
      // A moment of a Scroll is not a thing, and neither is anchoring outside the thread's own series.
      expect(await sendSnippet(a, aRef, exact(attention), range(1_000, 9_000))).toEqual(invalid);
      const stranger = await seedReel(database.db);
      expect(await sendSnippet(a, aRef, exact(stranger), range(1_000, 9_000))).toEqual(invalid);
      expect((await ready(a, aRef)).latestMessageSequence).toBe(0);
      expect(await snippetRows(aRef), 'no snippet row survives a refusal').toBe(0);
    });

    it('refuses a snippet of content that is not the current revision', async () => {
      const { a, aRef, reel } = await seriesThread();
      await addReelRevision(database.db, reel.assetId, 2);
      expect(await sendSnippet(a, aRef, exact(reel), { kind: 'reel_range', startMs: 1_000, endMs: 9_000 })).toEqual(
        refused('unavailable'),
      );
      const second = await seriesThread();
      await withdraw(database.db, second.reel.assetId);
      expect(
        await sendSnippet(second.a, second.aRef, exact(second.reel), {
          kind: 'reel_range',
          startMs: 1_000,
          endMs: 9_000,
        }),
      ).toEqual(refused('unavailable'));
    });
  });

  describe('a Scroll passage', () => {
    it('is validated against the exact text and shows its quote', async () => {
      const { a, b, aRef, bRef, attention } = await seriesThread();
      const { anchor, quote } = passageOf(attention.document);
      unwrap(await sendSnippet(a, aRef, exact(attention), anchor));
      const message = (await ready(b, bRef)).messages[0];
      expect(message).toMatchObject({
        body: { snippet: { kind: 'scroll_passage', blockId: 'p4', quote, content: { status: 'available' } } },
      });
    });

    it('refuses a quote that does not match, a bad range, and a part that is not a paragraph', async () => {
      const { a, aRef, attention } = await seriesThread();
      const { anchor } = passageOf(attention.document);
      const { end } = anchor;
      const passage = (patch: Partial<typeof anchor>): SnippetAnchor => ({ ...anchor, ...patch });
      const invalid = refused('invalid_input');
      expect(await sendSnippet(a, aRef, exact(attention), passage({ quoteHash: quoteHash('something else') }))).toEqual(
        invalid,
      );
      expect(await sendSnippet(a, aRef, exact(attention), passage({ end: 100_000 }))).toEqual(invalid);
      expect(await sendSnippet(a, aRef, exact(attention), passage({ start: end, end: 0 }))).toEqual(invalid);
      expect(await sendSnippet(a, aRef, exact(attention), passage({ blockId: 'no-such' }))).toEqual(invalid);
      expect(await sendSnippet(a, aRef, exact(attention), passage({ blockId: 'stage-1' }))).toEqual(invalid);
      expect((await ready(a, aRef)).latestMessageSequence).toBe(0);
    });

    it('stops showing its quote when the content is withdrawn, while the card stays', async () => {
      const { a, b, aRef, bRef, attention } = await seriesThread();
      const { anchor, quote } = passageOf(attention.document);
      unwrap(await sendSnippet(a, aRef, exact(attention), anchor));
      await withdraw(database.db, attention.assetId);
      const card = (await ready(b, bRef)).messages[0];
      expect(card).toMatchObject({ body: { snippet: { kind: 'scroll_passage', content: { status: 'unavailable' } } } });
      expect(JSON.stringify(card)).not.toContain(quote);
    });
  });

  describe('opening a snippet', () => {
    it('leads to the content and the anchor, and records nothing', async () => {
      const { a, b, aRef, bRef, reel, attention } = await seriesThread();
      const before = await consumptionRows(database.db);
      const moment = unwrap(
        await sendSnippet(a, aRef, exact(reel), { kind: 'reel_range', startMs: 5_000, endMs: 12_000 }),
      );
      const { anchor, quote } = passageOf(attention.document);
      const passage = unwrap(await sendSnippet(a, aRef, exact(attention), anchor));
      expect(unwrap(await open(b, bRef, moment.messageId))).toMatchObject({
        status: 'ready',
        content: { kind: 'reel', assetId: reel.assetId, assetRevision: 1, title: 'The edge' },
        anchor: { kind: 'reel_range', startMs: 5_000, endMs: 12_000 },
        mapped: false,
        settingsReset: false,
      });
      expect(unwrap(await open(b, bRef, passage.messageId))).toMatchObject({
        status: 'ready',
        content: { kind: 'scroll', assetId: attention.assetId },
        anchor: { kind: 'scroll_passage', blockId: 'p4', start: 0, end: quote.length, quote },
      });
      expect(await consumptionRows(database.db)).toBe(before);
    });

    it('is unavailable to a stranger and for a message that is not a snippet', async () => {
      const { a, aRef, reel } = await seriesThread();
      const stranger = await seedFriend(database.db, cases.friends);
      const moment = unwrap(
        await sendSnippet(a, aRef, exact(reel), { kind: 'reel_range', startMs: 2_000, endMs: 8_000 }),
      );
      const plain = unwrap(
        await threads().send(a.authority, {
          version,
          commandId: randomUUID(),
          thread: aRef,
          body: { kind: 'text', text: 'just words' },
        }),
      );
      expect(unwrap(await open(stranger, aRef, moment.messageId))).toMatchObject({ status: 'unavailable' });
      expect(unwrap(await open(a, aRef, plain.messageId))).toMatchObject({ status: 'unavailable' });
      expect(unwrap(await open(a, aRef, randomUUID()))).toMatchObject({ status: 'unavailable' });
    });

    it('says a corrected Reel changed and never plays the old range', async () => {
      const { a, b, aRef, bRef, reel } = await seriesThread();
      const moment = unwrap(
        await sendSnippet(a, aRef, exact(reel), { kind: 'reel_range', startMs: 5_000, endMs: 12_000 }),
      );
      await addReelRevision(database.db, reel.assetId, 2);
      const card = (await ready(b, bRef)).messages[0];
      expect(card).toMatchObject({
        body: {
          snippet: { content: { status: 'corrected', target: { assetRevision: 1 }, current: { assetRevision: 2 } } },
        },
      });
      expect(unwrap(await open(b, bRef, moment.messageId))).toMatchObject({
        status: 'changed',
        current: { kind: 'reel', assetId: reel.assetId, assetRevision: 2 },
      });
    });

    it('follows a corrected Scroll only through the kept map of its paragraphs, and says when it did', async () => {
      const { a, b, aRef, bRef, attention } = await seriesThread();
      const { anchor, quote } = passageOf(attention.document);
      const sent = unwrap(await sendSnippet(a, aRef, exact(attention), anchor));
      const told = (text: string) =>
        attention.document.paragraphs.map((paragraph) =>
          paragraph.id === 'p4' ? { kind: 'told' as const, id: 'p4', text, strong: [] } : paragraph,
        );

      // Revision 2 leaves the paragraph as it was: the anchor holds, on the new revision.
      const second = await storeStory(database.db, { replaces: attention });
      expect(unwrap(await open(b, bRef, sent.messageId))).toMatchObject({
        status: 'ready',
        content: { assetRevision: 2 },
        anchor: { kind: 'scroll_passage', start: 0, end: quote.length },
        mapped: false,
      });
      // Revision 3 tells the same from the same passage and adds a sentence: the paragraph is found again, and the card says it moved.
      const longer = `${quote} It then walked on.`;
      const third = await storeStory(database.db, {
        replaces: second,
        parts: { paragraphs: told(longer) },
        evidence: storyEvidence(attention.document.paragraphs),
      });
      expect(unwrap(await open(b, bRef, sent.messageId))).toMatchObject({
        status: 'ready',
        content: { assetRevision: 3 },
        anchor: { kind: 'scroll_passage', blockId: 'p4', start: 0, end: longer.length },
        mapped: true,
      });
      // Revision 4 tells something else there: the moment is gone, and the card offers the current Scroll.
      await storeStory(database.db, { replaces: third, parts: { paragraphs: told('Rewritten from scratch.') } });
      expect(unwrap(await open(b, bRef, sent.messageId))).toMatchObject({
        status: 'changed',
        current: { kind: 'scroll', assetId: attention.assetId, assetRevision: 4 },
      });
    });

    it('is unavailable once the content is withdrawn', async () => {
      const { a, b, aRef, bRef, reel } = await seriesThread();
      const moment = unwrap(
        await sendSnippet(a, aRef, exact(reel), { kind: 'reel_range', startMs: 5_000, endMs: 12_000 }),
      );
      await withdraw(database.db, reel.assetId);
      expect(unwrap(await open(b, bRef, moment.messageId))).toMatchObject({ status: 'unavailable' });
    });
  });

  /** Deletes the person's account through the real request and erasure path. */
  async function deleteAccount(actor: Friend): Promise<void> {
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
  const invitationOf = async (actor: Friend): Promise<ContentThreadRef> => {
    const [item] = unwrap(await threads().inbox(actor.authority, { version, readId: randomUUID(), limit: 50 })).items;
    if (!item) throw new Error('CI invitation missing');
    return item.thread;
  };
  const directInbox = async (actor: Friend) => {
    const found = unwrap(
      await cases.talk.conversations.inbox(actor.authority, {
        version: 'direct-conversation.v1',
        readId: randomUUID(),
        limit: 50,
      }),
    );
    return found.status === 'ready' ? found.items : [];
  };

  describe('erasure', () => {
    it('declares every thread store, with a Clear disposition that keeps it', () => {
      const declared = socialErasure.accountTables?.map((table) => `${table.schema}.${table.table}`);
      for (const store of ['social.content_threads', 'social.message_snippets']) expect(declared).toContain(store);
      for (const store of ['social.content_threads', 'social.message_snippets', 'social.conversation_members'])
        expect(socialErasure.clearExploration?.dispositions[store]).toBe('preserve');
    });

    it('lets the thread go on for the others when the starter deletes their account', async () => {
      const { a, b, reel } = await seriesThread();
      const c = await seedFriend(database.db, cases.friends);
      await befriend(cases.friends, a, c);
      const second = unwrap(
        await threads().create(a.authority, {
          version,
          commandId: randomUUID(),
          root: exact(reel),
          friendPersonIds: [b.person.personId, c.person.personId],
        }),
      );
      const [invitation] = unwrap(
        await threads().inbox(c.authority, { version, readId: randomUUID(), limit: 50 }),
      ).items;
      const [bSecond] = unwrap(
        await threads().inbox(b.authority, { version, readId: randomUUID(), limit: 50 }),
      ).items.filter((item) => item.thread.threadId === second.thread.threadId);
      if (!invitation || !bSecond) throw new Error('CI invitations missing');
      unwrap(
        await threads().respond(b.authority, {
          version,
          commandId: randomUUID(),
          thread: bSecond.thread,
          response: 'join',
        }),
      );
      unwrap(
        await threads().send(b.authority, {
          version,
          commandId: randomUUID(),
          thread: bSecond.thread,
          body: { kind: 'text', text: 'ravi stays' },
        }),
      );
      unwrap(
        await threads().send(a.authority, {
          version,
          commandId: randomUUID(),
          thread: second.thread,
          body: { kind: 'text', text: 'asha secret words' },
        }),
      );
      unwrap(await sendSnippet(a, second.thread, exact(reel), { kind: 'reel_range', startMs: 2_000, endMs: 9_000 }));
      expect(await snippetRows(second.thread)).toBe(1);

      await deleteAccount(a);

      // Asha's words and her snippet are gone from the thread; Ravi's remain.
      const ravi = await ready(b, bSecond.thread);
      expect(ravi.messages.map((message) => message.status)).toEqual(['available', 'unavailable', 'unavailable']);
      expect(JSON.stringify(ravi)).not.toContain('asha secret words');
      expect(JSON.stringify(ravi)).not.toContain(a.person.handle);
      expect(JSON.stringify(ravi)).not.toContain(a.person.personId);
      expect(ravi.participants.map((participant) => participant.person.handle)).not.toContain(a.person.handle);
      expect(ravi.participants.every((participant) => participant.role === 'member')).toBe(true);
      expect(await snippetRows(second.thread)).toBe(0);

      // Meera's open invitation names the neutral deleted person, and she can still join: nothing hangs on the deleted friend.
      expect(unwrap(await view(c, invitation.thread))).toMatchObject({
        status: 'invitation',
        invitedBy: { displayName: DELETED_ACCOUNT_LABEL },
      });
      unwrap(
        await threads().respond(c.authority, {
          version,
          commandId: randomUUID(),
          thread: invitation.thread,
          response: 'join',
        }),
      );
      expect((await ready(c, invitation.thread)).messages.map((message) => message.status)).toEqual([
        'available',
        'unavailable',
        'unavailable',
      ]);

      // No link to the deleted account is left anywhere in the thread tables.
      const links = await database.db
        .selectFrom('social.conversation_members')
        .select('conversation_id')
        .where((eb) => eb.or([eb('account_id', '=', a.accountId), eb('invited_by_account_id', '=', a.accountId)]))
        .execute();
      expect(links).toEqual([]);
      expect(
        await database.db
          .selectFrom('social.content_threads')
          .select('thread_id')
          .where('starter_account_id', '=', a.accountId)
          .execute(),
      ).toEqual([]);
    });

    it('does not give back a place that had ended when the person who invited them deletes their account', async () => {
      const a = await seedFriend(database.db, cases.friends);
      const [b, c, d] = [
        await seedFriend(database.db, cases.friends),
        await seedFriend(database.db, cases.friends),
        await seedFriend(database.db, cases.friends),
      ] as [Friend, Friend, Friend];
      for (const person of [b, c, d]) await befriend(cases.friends, a, person);
      const reel = await seedReel(database.db, { durationMs: 30_000 });
      const started = unwrap(
        await threads().create(a.authority, {
          version,
          commandId: randomUUID(),
          root: exact(reel),
          friendPersonIds: [b, c, d].map((person) => person.person.personId),
        }),
      );
      const refs = { b: await invitationOf(b), c: await invitationOf(c), d: await invitationOf(d) };
      for (const [person, thread] of [
        [b, refs.b],
        [d, refs.d],
      ] as const)
        unwrap(
          await threads().respond(person.authority, { version, commandId: randomUUID(), thread, response: 'join' }),
        );
      // Ravi is blocked after joining, Meera's friendship ends before she answers, Dev stays a friend.
      unwrap(await friendCommand(cases.friends, a, b, 'block'));
      unwrap(await friendCommand(cases.friends, a, c, 'remove'));
      unwrap(
        await threads().send(d.authority, {
          version,
          commandId: randomUUID(),
          thread: refs.d,
          body: { kind: 'text', text: 'after the block' },
        }),
      );
      expect(unwrap(await view(b, refs.b))).toMatchObject({ status: 'unavailable' });

      await deleteAccount(a);

      expect(unwrap(await view(b, refs.b))).toMatchObject({ status: 'unavailable' });
      expect(unwrap(await view(c, refs.c))).toMatchObject({ status: 'unavailable' });
      expect(unwrap(await threads().inbox(b.authority, { version, readId: randomUUID(), limit: 50 })).items).toEqual(
        [],
      );
      const dev = await ready(d, refs.d);
      expect(dev.messages.map((message) => message.status)).toEqual(['available']);
      expect(dev.participants.map((participant) => participant.person.handle)).toEqual([d.person.handle]);
      const rows = await database.db
        .selectFrom('social.conversation_members')
        .select(['account_id', 'left_at', 'invited_by_account_id'])
        .where('conversation_id', '=', started.thread.threadId)
        .execute();
      expect(rows.every((row) => row.invited_by_account_id === null)).toBe(true);
      expect(
        rows
          .filter((row) => row.left_at !== null)
          .map((row) => row.account_id)
          .sort(),
      ).toEqual([b.accountId, c.accountId].sort());
    });

    it('never lists a thread in the direct inbox, whoever deleted their account', async () => {
      const a = await seedFriend(database.db, cases.friends);
      const [b, c] = [await seedFriend(database.db, cases.friends), await seedFriend(database.db, cases.friends)] as [
        Friend,
        Friend,
      ];
      await befriend(cases.friends, a, b);
      await befriend(cases.friends, a, c);
      const reel = await seedReel(database.db, { durationMs: 30_000 });
      const text = (actor: Friend, thread: ContentThreadRef, words: string) =>
        threads().send(actor.authority, {
          version,
          commandId: randomUUID(),
          thread,
          body: { kind: 'text', text: words },
        });
      // One thread whose only other member deletes their account, and one whose starter deletes theirs
      // while the invitee has not answered.
      const withB = unwrap(
        await threads().create(a.authority, {
          version,
          commandId: randomUUID(),
          root: exact(reel),
          friendPersonIds: [b.person.personId],
        }),
      );
      const bRef = await invitationOf(b);
      unwrap(
        await threads().respond(b.authority, { version, commandId: randomUUID(), thread: bRef, response: 'join' }),
      );
      unwrap(await text(b, bRef, 'ravi was here'));
      expect(await directInbox(a)).toEqual([]);
      await deleteAccount(b);
      expect(await directInbox(a)).toEqual([]);
      expect(
        unwrap(await threads().inbox(a.authority, { version, readId: randomUUID(), limit: 50 })).items,
      ).toHaveLength(1);
      unwrap(await text(a, withB.thread, 'still here'));
      expect((await ready(a, withB.thread)).participants).toHaveLength(1);

      const d = await seedFriend(database.db, cases.friends);
      await befriend(cases.friends, d, c);
      const withC = unwrap(
        await threads().create(d.authority, {
          version,
          commandId: randomUUID(),
          root: exact(reel),
          friendPersonIds: [c.person.personId],
        }),
      );
      unwrap(await text(d, withC.thread, 'before leaving'));
      await deleteAccount(d);
      expect(await directInbox(c)).toEqual([]);
      const [invited] = unwrap(await threads().inbox(c.authority, { version, readId: randomUUID(), limit: 50 })).items;
      expect(invited).toMatchObject({ state: 'invited', latestMessageSequence: 0 });
    });

    it('exports a person’s own words, thread names and what they shared, and nothing of anyone else', async () => {
      const { a, b, aRef, bRef, reel } = await seriesThread();
      unwrap(
        await threads().send(b.authority, {
          version,
          commandId: randomUUID(),
          thread: bRef,
          body: { kind: 'text', text: 'what ravi wrote' },
        }),
      );
      unwrap(
        await threads().send(a.authority, {
          version,
          commandId: randomUUID(),
          thread: aRef,
          body: { kind: 'text', text: 'what asha wrote' },
        }),
      );
      unwrap(
        await sendSnippet(a, aRef, exact(reel), { kind: 'reel_range', startMs: 2_000, endMs: 9_000 }, 'look here'),
      );
      const withScope = makeWithPersonalScope(database.db, { lockTimeoutMs: 10_000 });
      const outcome = await withScope(a.authority, (scope) =>
        socialErasure.export!.read(scope, { accountId: a.accountId, reach: (ids) => Promise.resolve(new Set(ids)) }),
      );
      if (outcome.kind !== 'entered') throw new Error('CI export');
      const file = JSON.stringify(outcome.value);
      expect(file).toContain('what asha wrote');
      expect(file).toContain('a moment of a Reel');
      expect(file).toContain('look here');
      expect(file).not.toContain('what ravi wrote');
      expect(file).not.toContain(b.person.handle);
      expect(file).not.toContain(b.person.personId);
      const exportedThreads = outcome.value['threads'] as { count: number; started: unknown[] };
      expect(exportedThreads.count).toBe(1);
      expect(exportedThreads.started).toHaveLength(1);
    });
  });
});
