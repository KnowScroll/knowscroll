/**
 * What a person can count on from a Scroll outside its reader, whatever the Scroll format is (#1130): its card says what
 * it is, and a paragraph shared with a friend is the paragraph the friend opens. The format itself is
 * `support/current-scroll.ts`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ContentThreadRef, SnippetAnchor } from '@knowscroll/contracts';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  makeReadLibraryFinds,
  makeReadPublicContent,
  readSavedPageMetadata,
} from '@knowscroll/backend/modules/content/nest-providers';
import { storeCurrentScroll, type CurrentScroll } from '../support/current-scroll.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedPerson } from '../support/fixtures.js';
import { befriend, seedFriend, talkCases, type Friend } from '../support/talk.js';

const version = 'content-thread.v1' as const;

function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}

describe('a Scroll outside its reader (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let cases: ReturnType<typeof talkCases>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('scroll_promises');
    cases = talkCases(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  it('shows its title and the line under it on a shared card, in Keep and among a planet’s finds', async () => {
    const scroll = await storeCurrentScroll(database.db);
    await database.db
      .insertInto('content.encounter_topics')
      .values({
        asset_id: scroll.assetId,
        asset_revision: scroll.revision,
        topic_id: 'earth.seasons',
        role: 'primary',
        weight: 0.8,
      })
      .execute();
    const card = { kind: 'scroll', title: scroll.title, summary: scroll.standfirst, language: 'en' };
    const ref = { assetId: scroll.assetId, assetRevision: scroll.revision };
    expect(scroll.standfirst.trim()).not.toBe('');

    expect(await makeReadPublicContent(database.db)([ref])).toEqual([
      { status: 'available', target: ref, metadata: card },
    ]);

    const person = await seedPerson(database.db);
    const kept = await makeWithPersonalScope(database.db, { lockTimeoutMs: 5_000 })(person.authority, (tx) =>
      readSavedPageMetadata(tx, [ref]),
    );
    expect(kept).toMatchObject({ kind: 'entered', value: [{ availability: 'available', metadata: card }] });

    const finds = await makeReadLibraryFinds(database.db)({ kind: 'planet', id: 'earth.seasons' }, 100);
    expect(finds.find((find) => find.assetId === scroll.assetId)).toMatchObject({
      title: scroll.title,
      summary: scroll.standfirst,
    });
  });

  /** Two friends in a thread about one Scroll. */
  async function threadOn(scroll: CurrentScroll) {
    const a = await seedFriend(database.db, cases.friends);
    const b = await seedFriend(database.db, cases.friends);
    await befriend(cases.friends, a, b);
    const created = unwrap(
      await cases.threads.create(a.authority, {
        version,
        commandId: randomUUID(),
        root: { assetId: scroll.assetId, assetRevision: scroll.revision },
        friendPersonIds: [b.person.personId],
      }),
    );
    const [invitation] = unwrap(
      await cases.threads.inbox(b.authority, { version, readId: randomUUID(), limit: 50 }),
    ).items;
    if (!invitation) throw new Error('CI invitation missing');
    const thread = invitation.thread;
    unwrap(await cases.threads.respond(b.authority, { version, commandId: randomUUID(), thread, response: 'join' }));
    return { a, b, aRef: created.thread, bRef: thread };
  }

  const share = (actor: Friend, thread: ContentThreadRef, scroll: CurrentScroll, anchor: SnippetAnchor) =>
    cases.threads.send(actor.authority, {
      version,
      commandId: randomUUID(),
      thread,
      body: { kind: 'snippet', target: { assetId: scroll.assetId, assetRevision: scroll.revision }, anchor },
    });

  const messagesOf = async (actor: Friend, thread: ContentThreadRef) => {
    const view = unwrap(
      await cases.threads.read(actor.authority, { version, readId: randomUUID(), thread, limit: 50 }),
    );
    if (view.status !== 'ready') throw new Error(`CI thread is ${view.status}`);
    return view.messages as readonly { messageId: string }[];
  };

  const open = async (actor: Friend, thread: ContentThreadRef, messageId: string) =>
    unwrap(await cases.threads.openSnippet(actor.authority, { version, readId: randomUUID(), thread, messageId }));

  it('opens a shared paragraph at that paragraph, and says the Scroll changed once its words were rewritten', async () => {
    const scroll = await storeCurrentScroll(database.db);
    const paragraph = scroll.paragraphs[2]!;
    const { a, b, aRef, bRef } = await threadOn(scroll);
    unwrap(await share(a, aRef, scroll, scroll.anchorOf(paragraph.id)));

    const [message] = await messagesOf(b, bRef);
    expect(message).toMatchObject({ body: { snippet: { quote: paragraph.text } } });
    expect(await open(b, bRef, message!.messageId)).toMatchObject({
      status: 'ready',
      content: { kind: 'scroll', assetId: scroll.assetId, assetRevision: scroll.revision },
      anchor: { blockId: paragraph.id, start: 0, end: paragraph.text.length },
    });

    // The friend must never be shown other words as the ones that were shared.
    const corrected = await scroll.rewrite(paragraph.id);
    expect(await open(b, bRef, message!.messageId)).toMatchObject({
      status: 'changed',
      current: { kind: 'scroll', assetId: scroll.assetId, assetRevision: corrected },
    });
  });

  it('refuses to share a paragraph of a Scroll that was rewritten since, though that paragraph stayed the same', async () => {
    const scroll = await storeCurrentScroll(database.db);
    const [kept, rewritten] = [scroll.paragraphs[1]!, scroll.paragraphs[2]!];
    const { a, aRef } = await threadOn(scroll);
    await scroll.rewrite(rewritten.id);
    expect(await share(a, aRef, scroll, scroll.anchorOf(kept.id))).toEqual({ kind: 'refused', code: 'unavailable' });
    expect(await messagesOf(a, aRef)).toEqual([]);
  });
});
