/** Finding one's own messages by their words, over real PostgreSQL (#1044, D-511). */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DELETED_ACCOUNT_LABEL,
  type ContentThreadRef,
  type DirectConversationRef,
  type TalkSearchPage,
} from '@knowscroll/contracts';
import { eraseCurrentAccount } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { giveOnlyTo, giveToEverybody } from '../support/access.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import {
  befriend,
  consumptionRows,
  friendCommand,
  pairRevision,
  seedContent,
  seedFriend,
  talkCases,
  type Friend,
} from '../support/talk.js';
import { seedReel } from '../support/thread-fixtures.js';

const version = 'talk-search.v1' as const;
const text = (value: string) => ({ kind: 'text' as const, text: value });
const morning = Date.parse('2026-10-24T08:00:00.000Z');

function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}
type Ready = Extract<TalkSearchPage, { status: 'ready' }>;
const excerpts = (page: Ready) => page.items.map((item) => item.excerpt);

describe('searching the messages of Talk (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let cases: ReturnType<typeof talkCases>;
  const clock = { now: new Date(morning) };

  beforeAll(async () => {
    database = await createTestDatabase<Database>('social_talk_search');
    cases = talkCases(database.db, clock);
  });
  afterAll(async () => {
    await database.drop();
  });
  beforeEach(() => {
    clock.now = new Date(morning);
  });

  const person = () => seedFriend(database.db, cases.friends);
  const later = () => {
    clock.now = new Date(clock.now.getTime() + 60_000);
  };

  async function friends() {
    const [asha, ravi] = [await person(), await person()];
    await befriend(cases.friends, asha, ravi);
    return { asha, ravi };
  }
  const chat = async (actor: Friend, peer: Friend): Promise<DirectConversationRef> =>
    unwrap(
      await cases.talk.conversations.start(actor.authority, {
        version: 'direct-conversation.v1',
        commandId: randomUUID(),
        peerPersonId: peer.person.personId,
        expectedPairRevision: await pairRevision(cases.friends, actor, peer),
      }),
    ).conversation;
  async function say(actor: Friend, conversation: DirectConversationRef, body: object) {
    later();
    return unwrap(
      await cases.talk.conversations.send(actor.authority, {
        version: 'direct-conversation.v1',
        commandId: randomUUID(),
        conversation,
        body,
      }),
    );
  }
  async function thread(actor: Friend, people: readonly Friend[], name?: string): Promise<ContentThreadRef> {
    const reel = await seedReel(database.db);
    return unwrap(
      await cases.threads.create(actor.authority, {
        version: 'content-thread.v1',
        commandId: randomUUID(),
        root: { assetId: reel.assetId, assetRevision: 1 },
        friendPersonIds: people.map((friend) => friend.person.personId),
        ...(name === undefined ? {} : { name }),
      }),
    ).thread;
  }
  async function sayInThread(actor: Friend, ref: ContentThreadRef, value: string) {
    later();
    return unwrap(
      await cases.threads.send(actor.authority, {
        version: 'content-thread.v1',
        commandId: randomUUID(),
        thread: ref,
        body: text(value),
      }),
    );
  }
  async function invitation(actor: Friend, threadId: string): Promise<ContentThreadRef> {
    const inbox = unwrap(
      await cases.threads.inbox(actor.authority, { version: 'content-thread.v1', readId: randomUUID(), limit: 50 }),
    );
    return inbox.items.find((item) => item.thread.threadId === threadId)!.thread;
  }
  const join = async (actor: Friend, ref: ContentThreadRef) =>
    unwrap(
      await cases.threads.respond(actor.authority, {
        version: 'content-thread.v1',
        commandId: randomUUID(),
        thread: ref,
        response: 'join',
      }),
    );

  const ask = (actor: Friend, words: string, more: object = {}) =>
    cases.search(actor.authority, { version, readId: randomUUID(), words, limit: 30, ...more });
  async function find(actor: Friend, words: string, more: object = {}): Promise<Ready> {
    const page = unwrap(await ask(actor, words, more));
    if (page.status !== 'ready') throw new Error(`CI search is ${page.status}`);
    return page;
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

  /** `count` messages about the sea, one a second, written straight to the tables behind what the chat already has. */
  async function fill(conversationId: string, authorAccountId: string, count: number) {
    await sql`
      with head as (select last_sequence, last_change_sequence from social.conversations
        where conversation_id = ${conversationId}::uuid)
      insert into social.messages
        (conversation_id, sequence, change_sequence, message_id, command_id, author_account_id, recorded_at, body_text)
      select ${conversationId}::uuid, head.last_sequence + n, head.last_change_sequence + n, gen_random_uuid(),
        gen_random_uuid(), ${authorAccountId}::uuid, ${new Date(morning)}::timestamptz + n * interval '1 second',
        'Message ' || n || ' is about the sea, the sky and whatever else there was to say that day.'
      from head, generate_series(1, ${count}::integer) n`.execute(database.db);
    await sql`update social.conversations
      set last_sequence = last_sequence + ${count}, last_change_sequence = last_change_sequence + ${count}
      where conversation_id = ${conversationId}::uuid`.execute(database.db);
  }

  describe('what is found', () => {
    it('is every message with all the words, in chats and threads, newest first', async () => {
      const { asha, ravi } = await friends();
      const direct = await chat(asha, ravi);
      await say(asha, direct, text('Why is the FAR tide as high as the near one?'));
      await say(ravi, await chat(ravi, asha), text('No idea about the moon'));
      const named = await thread(asha, [ravi], 'Moon and tides');
      await sayInThread(asha, named, 'Tides far away are still tides');
      const unnamed = await thread(asha, [ravi]);
      await sayInThread(asha, unnamed, 'A tide is far');

      const found = await find(asha, 'tide far');
      expect(excerpts(found)).toEqual([
        'A tide is far',
        'Tides far away are still tides',
        'Why is the FAR tide as high as the near one?',
      ]);
      expect(found.continuation).toEqual({ kind: 'end' });
      expect(found.items.map((item) => item.place.kind)).toEqual(['thread', 'thread', 'direct']);
      expect(found.items[0]!.place).toMatchObject({ thread: unnamed, root: { status: 'available' } });
      expect(found.items[0]!.place).not.toHaveProperty('name');
      expect(found.items[1]!.place).toMatchObject({ thread: named, name: 'Moon and tides' });
      expect(found.items[2]).toMatchObject({
        place: { conversation: direct, peer: { handle: ravi.person.handle } },
        sequence: 1,
        author: { handle: asha.person.handle },
        mine: true,
      });
      // The other person finds the same words from their own side.
      const theirs = await find(ravi, 'FAR');
      expect(theirs.items).toHaveLength(1);
      expect(theirs.items[0]).toMatchObject({
        place: { kind: 'direct', peer: { handle: asha.person.handle } },
        mine: false,
      });
      expect(excerpts(await find(asha, 'tide nowhere'))).toEqual([]);
    });

    it('is also the note on something that was shared, but not its title', async () => {
      const { asha, ravi } = await friends();
      const direct = await chat(asha, ravi);
      const content = await seedContent(database.db, { title: 'Volcanoes under the ice' });
      await say(asha, direct, {
        kind: 'content',
        target: { assetId: content.assetId, assetRevision: 1 },
        note: 'You will love this one',
      });
      expect(excerpts(await find(ravi, 'love this'))).toEqual(['You will love this one']);
      expect(excerpts(await find(ravi, 'volcanoes'))).toEqual([]);
    });

    it('takes every letter for itself', async () => {
      const { asha, ravi } = await friends();
      const direct = await chat(asha, ravi);
      for (const value of ['I am 100% sure', 'I am 1000 sure', 'snake_case', 'snakeXcase', 'c:\\tides', "it's चाँद"])
        await say(asha, direct, text(value));
      expect(excerpts(await find(asha, '100%'))).toEqual(['I am 100% sure']);
      expect(excerpts(await find(asha, 'e_c'))).toEqual(['snake_case']);
      expect(excerpts(await find(asha, ':\\t'))).toEqual(['c:\\tides']);
      expect(excerpts(await find(asha, "t's"))).toEqual(["it's चाँद"]);
      expect(excerpts(await find(asha, 'चाँद'))).toEqual(["it's चाँद"]);
      expect(excerpts(await find(asha, '%%'))).toEqual([]);
    });

    it('can be narrowed to one chat, and one that the caller is not in has nothing', async () => {
      const { asha, ravi } = await friends();
      const direct = await chat(asha, ravi);
      await say(asha, direct, text('tide one'));
      const other = await thread(asha, [ravi]);
      await sayInThread(asha, other, 'tide two');
      expect(excerpts(await find(asha, 'tide', { within: direct.conversationId }))).toEqual(['tide one']);
      expect(excerpts(await find(asha, 'tide', { within: other.threadId }))).toEqual(['tide two']);
      expect(excerpts(await find(await person(), 'tide', { within: other.threadId }))).toEqual([]);
      expect(excerpts(await find(asha, 'tide', { within: randomUUID() }))).toEqual([]);
    });
  });

  describe('what is never found', () => {
    it('a thread the person was invited to, until they join it', async () => {
      const { asha, ravi } = await friends();
      const ref = await thread(asha, [ravi], 'Secret tide');
      await sayInThread(asha, ref, 'the tide before you came');
      expect(excerpts(await find(ravi, 'tide'))).toEqual([]);
      await join(ravi, await invitation(ravi, ref.threadId));
      expect(excerpts(await find(ravi, 'tide'))).toEqual(['the tide before you came']);
    });

    it('a thread the person left', async () => {
      const { asha, ravi } = await friends();
      const ref = await thread(asha, [ravi]);
      await join(ravi, await invitation(ravi, ref.threadId));
      await sayInThread(asha, ref, 'the tide stays here');
      const own = await invitation(ravi, ref.threadId);
      expect(excerpts(await find(ravi, 'tide'))).toHaveLength(1);
      unwrap(
        await cases.threads.leave(ravi.authority, {
          version: 'content-thread.v1',
          commandId: randomUUID(),
          thread: own,
        }),
      );
      expect(excerpts(await find(ravi, 'tide'))).toEqual([]);
      expect(excerpts(await find(asha, 'tide'))).toHaveLength(1);
    });

    it.each(['remove', 'block'] as const)('a friend’s words after a %s, for both people', async (operation) => {
      const { asha, ravi } = await friends();
      await say(ravi, await chat(ravi, asha), text('the tide in our chat'));
      const ref = await thread(asha, [ravi]);
      await join(ravi, await invitation(ravi, ref.threadId));
      await sayInThread(asha, ref, 'the tide in her thread');
      expect(excerpts(await find(ravi, 'tide'))).toHaveLength(2);
      unwrap(await friendCommand(cases.friends, ravi, asha, operation));
      // Asha's invitation carried Ravi into the thread, so the thread closes for Ravi with the friendship.
      expect(excerpts(await find(ravi, 'tide'))).toEqual([]);
      expect(excerpts(await find(asha, 'tide'))).toEqual(['the tide in her thread']);
    });

    it('the words of a deleted account; one’s own words to it stay', async () => {
      const { asha, ravi } = await friends();
      const direct = await chat(asha, ravi);
      await say(asha, direct, text('my tide'));
      await say(ravi, await chat(ravi, asha), text('their tide'));
      await deleteAccount(ravi);
      const found = await find(asha, 'tide');
      expect(excerpts(found)).toEqual(['my tide']);
      expect(found.items[0]!.place).toMatchObject({ kind: 'direct', peer: { displayName: DELETED_ACCOUNT_LABEL } });
    });

    it('anything of somebody else', async () => {
      const { asha, ravi } = await friends();
      await say(asha, await chat(asha, ravi), text('the tide is ours'));
      expect(excerpts(await find(await person(), 'tide'))).toEqual([]);
    });
  });

  describe('pages', () => {
    it('follow one another without a hole, also for messages of the same moment', async () => {
      const { asha, ravi } = await friends();
      const direct = await chat(asha, ravi);
      await fill(direct.conversationId, asha.accountId, 7);
      // Within one millisecond, as a message can be that came here in another way than by being sent.
      await sql`update social.messages
        set recorded_at = ${new Date(morning)}::timestamptz + (8 - sequence) * interval '100 microseconds'
        where conversation_id = ${direct.conversationId}::uuid and sequence between 2 and 6`.execute(database.db);
      const seen: number[] = [];
      let cursor: string | undefined;
      do {
        const page = await find(asha, 'about the sea', { limit: 2, ...(cursor === undefined ? {} : { cursor }) });
        expect(page.items.length).toBeLessThanOrEqual(2);
        seen.push(...page.items.map((item) => item.sequence));
        cursor = page.continuation.kind === 'more' ? page.continuation.cursor : undefined;
      } while (cursor !== undefined);
      expect(seen[0]).toBe(7);
      expect([...seen].sort((one, two) => one - two)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    });

    it('refuse a place that no search gave', async () => {
      const { asha } = await friends();
      const page = unwrap(await ask(asha, 'tide', { cursor: `kts1_${'A'.repeat(40)}` }));
      expect(page.status).toBe('refresh_required');
    });
  });

  it('gives the way to the messages around the one that was found, and on towards now', async () => {
    const { asha, ravi } = await friends();
    const direct = await chat(asha, ravi);
    await fill(direct.conversationId, asha.accountId, 20);
    await say(asha, direct, text('the needle'));
    await fill(direct.conversationId, asha.accountId, 60);
    const [hit] = (await find(asha, 'needle')).items;
    expect(hit!.sequence).toBe(21);
    const around = async (cursor: string) => {
      const page = unwrap(
        await cases.talk.conversations.history(asha.authority, {
          version: 'direct-conversation.v1',
          readId: randomUUID(),
          conversation: direct,
          limit: 30,
          cursor,
        }),
      );
      if (page.status !== 'ready') throw new Error('CI history');
      return page;
    };
    const page = await around(hit!.around);
    expect([page.messages[0]!.sequence, page.messages.at(-1)!.sequence]).toEqual([7, 36]);
    expect((await around(page.newer!)).messages[0]!.sequence).toBe(37);
  });

  describe('a long history', () => {
    it('is searched within the time there is, and a search that takes too long is stopped without harm', async () => {
      const { asha, ravi } = await friends();
      const direct = await chat(asha, ravi);
      await say(asha, direct, text('the needle'));
      await fill(direct.conversationId, asha.accountId, 20_000);
      // The oldest of 20,001 messages: every one of them has to be looked at.
      expect(excerpts(await find(asha, 'needle'))).toEqual(['the needle']);
      expect((await find(asha, 'message sea sky')).items).toHaveLength(30);

      const hurried = unwrap(
        await cases.hurriedSearch(1)(asha.authority, { version, readId: randomUUID(), words: 'needle', limit: 30 }),
      );
      expect(hurried.status).toBe('too_slow');
      expect(hurried).not.toHaveProperty('items');
      expect(excerpts(await find(asha, 'needle'))).toEqual(['the needle']);
    });
  });

  it('looks in the chats only for somebody without Threads', async () => {
    const { asha, ravi } = await friends();
    await say(asha, await chat(asha, ravi), text('an anemone in the chat'));
    await sayInThread(asha, await thread(asha, [ravi], 'Reef'), 'an anemone in the thread');
    await giveOnlyTo(database.db, ['threads'], [ravi]);
    expect(excerpts(await find(asha, 'anemone'))).toEqual(['an anemone in the chat']);
    await giveToEverybody(database.db, ['threads']);
    expect(excerpts(await find(asha, 'anemone'))).toEqual(['an anemone in the thread', 'an anemone in the chat']);
  });

  it('leaves no trace: no new inbox number, no receipt, no evidence', async () => {
    const { asha, ravi } = await friends();
    const direct = await chat(asha, ravi);
    await say(ravi, await chat(ravi, asha), text('a quiet tide'));
    const state = async () => {
      const rows = await sql<{ all: string }>`select json_build_object(
        'heads', (select json_agg(h order by h.account_id) from social.inbox_heads h),
        'members', (select json_agg(m order by m.account_id) from social.conversation_members m
          where m.conversation_id = ${direct.conversationId}::uuid),
        'receipts', (select count(*) from social.command_bindings))::text as all`.execute(database.db);
      return [rows.rows[0]!.all, await consumptionRows(database.db)];
    };
    const before = await state();
    expect(excerpts(await find(asha, 'quiet'))).toEqual(['a quiet tide']);
    expect(await state()).toEqual(before);
  });

  it('refuses what is no search', async () => {
    const { asha } = await friends();
    for (const words of ['', 't', ' tide', 'x'.repeat(81)])
      expect(await ask(asha, words)).toEqual({ kind: 'refused', code: 'invalid_input' });
    expect(await ask(asha, 'tide', { limit: 31 })).toEqual({ kind: 'refused', code: 'invalid_input' });
  });
});
