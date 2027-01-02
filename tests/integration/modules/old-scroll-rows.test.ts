/**
 * A stored Scroll in a format nothing reads any more stays in the library for good (D-536). Each way into one that a person still has, over real
 * PostgreSQL: it leads to the Scroll that replaced it, or says that it is gone, and it never breaks the page it stands on.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportCurrentPerson } from '@knowscroll/backend/erasure-registry';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { findScrollOfReel } from '@knowscroll/backend/modules/content/nest-providers';
import type { ContentThreadRef } from '@knowscroll/contracts';
import { momentAnchorOf, SCROLL_SCHEMA } from '@knowscroll/scroll-model';
import { openToEveryone } from '../support/audience.js';
import { storyClient } from '../support/capabilities.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { scrollUseCases } from '../support/scroll.js';
import { storeOldRow } from '../support/stored-old-row.js';
import { storeStory } from '../support/story.js';
import { befriend, seedFriend, talkCases, type Friend } from '../support/talk.js';
import { seedReel } from '../support/thread-fixtures.js';

const version = 'content-thread.v1' as const;
const TITLE = 'An old Scroll about the moon Orrin';
const LABEL = 'How high the sea of Orrin stands';
const BEAT = { stopId: 'b1', quote: 'Orrin pulls the sea.' };

interface Target {
  readonly assetId: string;
  readonly assetRevision: number;
}

function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}

describe('a stored Scroll of a past format (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let c: Awaited<ReturnType<typeof scrollUseCases>>;
  let talk: ReturnType<typeof talkCases>;
  let person: Friend;
  /** Nobody has told it again. */
  let alone: Target;
  /** A story replaced it. */
  let retold: Target;

  /** What the person did with both while they were still served: saved them, opened one, wrote about them and shared a part. */
  let opened: string;
  const links = new Map<string, string>();
  const threads = new Map<string, ContentThreadRef>();

  beforeAll(async () => {
    database = await createTestDatabase<Database>('old_scroll_rows');
    c = await scrollUseCases(database);
    talk = talkCases(database.db);
    person = await seedFriend(database.db, talk.friends);
    const friend = await seedFriend(database.db, talk.friends);
    await befriend(talk.friends, person, friend);
    const store = async (unit: string) => {
      const { assetId } = await storeOldRow(database.db, { unit });
      return { assetId, assetRevision: 1 };
    };
    alone = await store('ci-old-alone');
    retold = await store('ci-old-retold');
    for (const target of [alone, retold]) {
      const saved = await c.applyAction(person.authority, { commandId: randomUUID(), kind: 'save', target });
      expect(saved.kind).toBe('applied');
      threads.set(target.assetId, await threadAbout(target, friend));
      const link = unwrap(
        await talk.talk.shares.create(person.authority, {
          version: 'content-share.v1',
          commandId: randomUUID(),
          target,
          audience: { kind: 'public_metadata' },
        }),
      );
      if (link.delivery.status !== 'available') throw new Error('CI token');
      links.set(target.assetId, link.delivery.token);
    }
    opened = await open(retold.assetId);
    await c.activateExposure(person.authority, { commandId: randomUUID(), exposureId: opened });
    await storeStory(database.db, { replaces: { assetId: retold.assetId, revision: 1, unit: 'ci-old-retold' } });
  });
  afterAll(async () => {
    await c.close();
    await database.drop();
  });

  async function open(assetId: string): Promise<string> {
    const result = await c.openExposure(person.authority, {
      commandId: randomUUID(),
      target: { kind: 'scroll', assetId },
      origin: { kind: 'direct' },
      capabilities: storyClient,
    });
    if (result.kind !== 'opened') throw new Error(`CI open ${result.reason}`);
    return result.outcome.exposureId;
  }
  const documentOf = (exposureId: string) => c.readExposureDocument(person.authority, exposureId);

  /** A thread with two messages of before: a shared beat, and a shared block whose words were kept with the message. */
  async function threadAbout(root: Target, friend: Friend): Promise<ContentThreadRef> {
    const { thread } = unwrap(
      await talk.threads.create(person.authority, {
        version,
        commandId: randomUUID(),
        root,
        friendPersonIds: [friend.person.personId],
      }),
    );
    const passage = { ...momentAnchorOf(BEAT), ...BEAT };
    for (const snippet of [
      {
        kind: passage.kind,
        block_id: passage.blockId,
        range_start: 0,
        range_end: passage.end,
        quote: passage.quote,
        quote_hash: passage.quoteHash,
      },
      { kind: 'scroll_block', block_id: 'k1', block_type: 'chart', block_version: 1, block_label: LABEL },
    ]) {
      const { messageId } = unwrap(
        await talk.threads.send(person.authority, {
          version,
          commandId: randomUUID(),
          thread,
          body: { kind: 'text', text: 'CI' },
        }),
      );
      await database.db.transaction().execute(async (trx) => {
        await trx
          .updateTable('social.messages')
          .set({ body_text: null, asset_id: root.assetId, asset_revision: 1 })
          .where('message_id', '=', messageId)
          .execute();
        await trx
          .insertInto('social.message_snippets')
          .values({ message_id: messageId, ...snippet })
          .execute();
      });
    }
    return thread;
  }
  async function readThread(target: Target) {
    const thread = threads.get(target.assetId)!;
    const view = unwrap(
      await talk.threads.read(person.authority, { version, readId: randomUUID(), thread, limit: 50 }),
    );
    if (view.status !== 'ready') throw new Error(`CI thread is ${view.status}`);
    const openings = [];
    for (const { messageId } of view.messages)
      openings.push(
        unwrap(await talk.threads.openSnippet(person.authority, { version, readId: randomUUID(), thread, messageId })),
      );
    return { view, openings };
  }

  it('by its address: leads to the Scroll that replaced it, and is gone when there is none', async () => {
    expect(await documentOf(await open(retold.assetId))).toMatchObject({
      kind: 'document',
      assetRevision: 2,
      document: { schemaVersion: SCROLL_SCHEMA },
    });
    expect(await documentOf(await open(alone.assetId))).toEqual({ kind: 'refused', reason: 'exposure_not_found' });
  });

  it('in Keep: stands in the list with its title, and going back to it answers', async () => {
    const saved = await c.listSaved(person.authority, 10);
    if (saved.kind !== 'read') throw new Error('CI saved list refused');
    expect(saved.items).toMatchObject([
      { ...retold, metadata: { title: TITLE }, availability: 'corrected', currentAssetRevision: 2 },
      { ...alone, metadata: { title: TITLE }, availability: 'available' },
    ]);
    const back = await c.navigate(person.authority, {
      commandId: randomUUID(),
      target: { kind: 'return', ...alone },
      capabilities: storyClient,
    });
    expect(back).toMatchObject({ kind: 'accepted', outcome: { status: 'exhausted', reason: 'return_unavailable' } });
  });

  it('in a thread: every message is read with the words it was sent with, and opens on today’s Scroll or says it cannot', async () => {
    const told = await readThread(retold);
    expect(told.view.root).toMatchObject({ status: 'corrected', current: { assetRevision: 2 } });
    const quotes = [
      { body: { snippet: { kind: 'scroll_passage', quote: BEAT.quote } } },
      { body: { snippet: { kind: 'scroll_block', blockType: 'chart', label: LABEL } } },
    ];
    expect(told.view.messages).toMatchObject(quotes);
    for (const opening of told.openings)
      expect(opening).toMatchObject({ status: 'changed', current: { assetRevision: 2 } });

    const left = await readThread(alone);
    expect(left.view.root).toMatchObject({ status: 'available', metadata: { title: TITLE } });
    expect(left.view.messages).toMatchObject(quotes);
    // The beat leads to the address of the Scroll, which says that it is gone.
    expect(left.openings).toMatchObject([
      { status: 'ready', content: { kind: 'scroll', ...alone } },
      { status: 'unavailable' },
    ]);
  });

  it('by a shared link: the page of the link has its title', async () => {
    const pageOf = async (assetId: string) => {
      const token = links.get(assetId)!;
      return unwrap(await talk.talk.shares.previewPublic({ version: 'content-share.v1', readId: randomUUID(), token }));
    };
    expect(await pageOf(alone.assetId)).toMatchObject({ content: { status: 'available', metadata: { title: TITLE } } });
    expect(await pageOf(retold.assetId)).toMatchObject({
      content: { status: 'corrected', current: { assetRevision: 2 } },
    });
  });

  it('in the history: what was opened then is still known, and its old document is gone', async () => {
    const scope = makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 });
    const all = await scope(person.authority, (trx) =>
      exportCurrentPerson(trx, { accountId: person.accountId }, openToEveryone),
    );
    if (all.kind !== 'entered') throw new Error('CI scope refused');
    const { sections } = all.value;
    expect(sections).toMatchObject({
      experience: {
        encounters: {
          items: expect.arrayContaining([expect.objectContaining({ title: TITLE, started: true })]) as unknown,
        },
      },
    });
    expect(await documentOf(opened)).toEqual({ kind: 'refused', reason: 'exposure_not_found' });
    expect(await c.readResume(person.authority)).toMatchObject({ kind: 'read' });
  });

  it('by the link of its Reel, for a person without Reels: leads to today’s Scroll, or to none', async () => {
    const scope = makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 });
    const scrollBeside = async (unit: string) => {
      const reel = await seedReel(database.db, { unit });
      return scope(person.authority, (trx) => findScrollOfReel(trx, reel.assetId));
    };
    expect(await scrollBeside('ci-old-retold')).toMatchObject({ kind: 'entered', value: retold.assetId });
    expect(await scrollBeside('ci-old-alone')).toMatchObject({ kind: 'entered', value: undefined });
  });

  it('is never offered', async () => {
    const found = await c.navigate(person.authority, {
      commandId: randomUUID(),
      target: { kind: 'discover' },
      capabilities: storyClient,
    });
    expect(JSON.stringify(found)).not.toContain(alone.assetId);
  });
});
