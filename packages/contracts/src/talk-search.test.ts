import { describe, expect, it } from 'vitest';
import { SearchTalkSchema, TalkSearchPageSchema } from './talk-search.js';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha' };
const around = `kch1_${'A'.repeat(34)}`;
const cursor = `kts1_${'A'.repeat(34)}`;
const direct = {
  kind: 'direct',
  conversation: { conversationId: id(2), membershipId: id(3), membershipRevision: 1 },
  peer: person,
};
const hit = (n: number, recordedAt = '2026-10-24T08:00:00.000Z') => ({
  place: direct,
  messageId: id(100 + n),
  sequence: n,
  author: person,
  mine: false,
  recordedAt,
  excerpt: 'the far tide',
  around,
});
const page = {
  version: 'talk-search.v1',
  readId: id(7),
  scope: { accountId: id(1), privacyEpoch: 1 },
  status: 'ready',
  limit: 30,
  items: [hit(2), hit(1)],
  continuation: { kind: 'more', cursor },
};

describe('searching the messages of Talk', () => {
  const ask = (words: string) =>
    SearchTalkSchema.safeParse({ version: 'talk-search.v1', readId: id(7), words, limit: 30 }).success;
  it('takes 2 to 80 letters, with nothing around them and no hidden characters', () => {
    expect([ask('ti'), ask('x'.repeat(80)), ask('100%'), ask('चाँद')]).toEqual([true, true, true, true]);
    expect([ask(''), ask('t'), ask('x'.repeat(81)), ask(' tide'), ask('tide '), ask('a\u0000b'), ask('a\nb')]).toEqual(
      Array.from({ length: 7 }, () => false),
    );
  });
  it('counts letters as a person does, so two of them can be two emoji', () => {
    expect([ask('🌊'), ask('🌊🌙')]).toEqual([false, true]);
  });
  it('can be asked about one chat only', () => {
    const base = { version: 'talk-search.v1', readId: id(7), words: 'tide', limit: 30 };
    expect(SearchTalkSchema.safeParse({ ...base, within: id(2) }).success).toBe(true);
    expect(SearchTalkSchema.safeParse({ ...base, within: 'everything' }).success).toBe(false);
  });
});

describe('what a search finds', () => {
  it('says where a message is, who wrote it and the words around, and how to read what is around it', () => {
    expect(TalkSearchPageSchema.safeParse(page).success).toBe(true);
    const thread = {
      kind: 'thread',
      thread: { threadId: id(2), membershipId: id(3), membershipRevision: 1 },
      name: 'Moon & tides',
      root: {
        status: 'available',
        target: { assetId: id(30), assetRevision: 1 },
        metadata: { kind: 'reel', title: 'The edge', summary: '', language: 'en' },
      },
    };
    expect(TalkSearchPageSchema.safeParse({ ...page, items: [{ ...hit(1), place: thread }] }).success).toBe(true);
  });
  it('has no field for the words that were asked for, or for how many there are', () => {
    for (const extra of [{ words: 'tide' }, { total: 2 }, { query: 'tide' }])
      expect(TalkSearchPageSchema.safeParse({ ...page, ...extra }).success).toBe(false);
    expect(TalkSearchPageSchema.safeParse({ ...page, items: [{ ...hit(1), reactions: [] }] }).success).toBe(false);
  });
  it('is newest first, and has each message once', () => {
    const older = hit(1, '2026-10-23T08:00:00.000Z');
    expect(TalkSearchPageSchema.safeParse({ ...page, items: [hit(2), older] }).success).toBe(true);
    expect(TalkSearchPageSchema.safeParse({ ...page, items: [older, hit(2)] }).success).toBe(false);
    expect(TalkSearchPageSchema.safeParse({ ...page, items: [hit(2), hit(2)] }).success).toBe(false);
  });
  it('can say that it took too long, and then carries nothing', () => {
    const { version, readId, scope } = page;
    expect(TalkSearchPageSchema.safeParse({ version, readId, scope, status: 'too_slow' }).success).toBe(true);
    expect(TalkSearchPageSchema.safeParse({ version, readId, scope, status: 'too_slow', items: [] }).success).toBe(
      false,
    );
  });
});
