/** Share a moment: a whole paragraph of a Scroll shared into a content thread, over real PostgreSQL (D-292). */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { momentAnchorOf, quoteHash, type Scroll } from '@knowscroll/scroll-model';
import type { ContentThreadRef, SnippetAnchor } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { storeStory } from '../support/story.js';
import { befriend, seedFriend, talkCases, withdraw, type Friend } from '../support/talk.js';

const version = 'content-thread.v1' as const;

function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}

describe('a moment of a Scroll in a thread (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let cases: ReturnType<typeof talkCases>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('social_thread_moments');
    cases = talkCases(database.db);
  });
  afterAll(async () => {
    await database.drop();
  });

  async function momentThread() {
    const a = await seedFriend(database.db, cases.friends);
    const b = await seedFriend(database.db, cases.friends);
    await befriend(cases.friends, a, b);
    const scroll = await storeStory(database.db);
    const created = unwrap(
      await cases.threads.create(a.authority, {
        version,
        commandId: randomUUID(),
        root: { assetId: scroll.assetId, assetRevision: 1 },
        friendPersonIds: [b.person.personId],
      }),
    );
    const [invitation] = unwrap(
      await cases.threads.inbox(b.authority, { version, readId: randomUUID(), limit: 50 }),
    ).items;
    if (!invitation) throw new Error('CI invitation missing');
    unwrap(
      await cases.threads.respond(b.authority, {
        version,
        commandId: randomUUID(),
        thread: invitation.thread,
        response: 'join',
      }),
    );
    return { a, b, aRef: created.thread, bRef: invitation.thread, scroll };
  }

  const send = (actor: Friend, thread: ContentThreadRef, assetId: string, anchor: SnippetAnchor) =>
    cases.threads.send(actor.authority, {
      version,
      commandId: randomUUID(),
      thread,
      body: { kind: 'snippet', target: { assetId, assetRevision: 1 }, anchor },
    });
  const ready = async (actor: Friend, thread: ContentThreadRef) => {
    const found = unwrap(
      await cases.threads.read(actor.authority, { version, readId: randomUUID(), thread, limit: 50 }),
    );
    if (found.status !== 'ready') throw new Error(`CI thread is ${found.status}`);
    return found;
  };
  const refused = (code: string) => ({ kind: 'refused', code });
  const paragraphOf = (document: Scroll) => {
    const { id, text } = document.paragraphs[3]!;
    return { stopId: id, quote: text };
  };

  it('shares a paragraph: the message carries the exact revision and an anchor with a hash, and the card quotes the paragraph', async () => {
    const { a, b, aRef, bRef, scroll } = await momentThread();
    const moment = paragraphOf(scroll.document);
    const anchor = momentAnchorOf(moment);
    // What the sender sends holds no words of the paragraph.
    expect(JSON.stringify(anchor)).not.toContain(moment.quote.slice(0, 12));
    const sent = unwrap(await send(a, aRef, scroll.assetId, anchor));
    expect(sent).toMatchObject({ sent: { kind: 'snippet', anchor: 'scroll_passage' } });
    const message = (await ready(b, bRef)).messages[0];
    expect(message).toMatchObject({
      body: {
        snippet: {
          kind: 'scroll_passage',
          blockId: moment.stopId,
          quote: moment.quote,
          content: { status: 'available' },
        },
      },
    });
    const opened = unwrap(
      await cases.threads.openSnippet(b.authority, {
        version,
        readId: randomUUID(),
        thread: bRef,
        messageId: (message as { messageId: string }).messageId,
      }),
    );
    expect(opened).toMatchObject({
      status: 'ready',
      content: { kind: 'scroll', assetId: scroll.assetId },
      anchor: { kind: 'scroll_passage', blockId: moment.stopId, start: 0, end: moment.quote.length },
    });
  });

  it('refuses what is not exactly one whole paragraph, and writes nothing', async () => {
    const { a, aRef, scroll } = await momentThread();
    const moment = paragraphOf(scroll.document);
    const anchor = momentAnchorOf(moment);
    // Part of a paragraph, a changed hash, a paragraph that is not there and a block anchor.
    expect(await send(a, aRef, scroll.assetId, { ...anchor, end: anchor.end - 1 })).toEqual(refused('invalid_input'));
    expect(await send(a, aRef, scroll.assetId, { ...anchor, start: 1 })).toEqual(refused('invalid_input'));
    expect(await send(a, aRef, scroll.assetId, { ...anchor, quoteHash: quoteHash('something else') })).toEqual(
      refused('invalid_input'),
    );
    expect(await send(a, aRef, scroll.assetId, { ...anchor, blockId: 'no-such' })).toEqual(refused('invalid_input'));
    expect(
      await send(a, aRef, scroll.assetId, {
        kind: 'scroll_block',
        blockId: moment.stopId,
        blockType: 'paragraph',
        blockVersion: 1,
      }),
    ).toEqual(refused('invalid_input'));
    expect((await ready(a, aRef)).latestMessageSequence).toBe(0);
  });

  it('is refused by a thread whose series does not hold the Scroll, which the thread view says by its episodes', async () => {
    const { a, b, aRef, scroll } = await momentThread();
    const elsewhere = await storeStory(database.db);
    const other = unwrap(
      await cases.threads.create(a.authority, {
        version,
        commandId: randomUUID(),
        root: { assetId: elsewhere.assetId, assetRevision: 1 },
        friendPersonIds: [b.person.personId],
      }),
    );
    const anchor = momentAnchorOf(paragraphOf(scroll.document));
    // The anchor is a valid moment of this Scroll, yet a thread about another Scroll is not a place to post it.
    expect(await send(a, other.thread, scroll.assetId, anchor)).toEqual(refused('invalid_input'));
    expect((await ready(a, other.thread)).latestMessageSequence).toBe(0);
    // What the client reads to offer only threads that hold the Scroll: each thread's own episodes.
    expect((await ready(a, aRef)).episodes.map((episode) => episode.assetId)).toContain(scroll.assetId);
    expect((await ready(a, other.thread)).episodes.map((episode) => episode.assetId)).not.toContain(scroll.assetId);
    unwrap(await send(a, aRef, scroll.assetId, anchor));
  });

  it('stops showing the quote when the Scroll is withdrawn, while the card stays', async () => {
    const { a, b, aRef, bRef, scroll } = await momentThread();
    const moment = paragraphOf(scroll.document);
    unwrap(await send(a, aRef, scroll.assetId, momentAnchorOf(moment)));
    await withdraw(database.db, scroll.assetId);
    const card = (await ready(b, bRef)).messages[0];
    expect(card).toMatchObject({ body: { snippet: { kind: 'scroll_passage', content: { status: 'unavailable' } } } });
    expect(JSON.stringify(card)).not.toContain(moment.quote);
  });
});
