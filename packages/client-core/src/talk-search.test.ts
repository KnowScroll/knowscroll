import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountScope } from './account-scope';
import { createTalkSearch, SEARCH_WAIT_MS } from './talk-search';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const peer = { kind: 'person' as const, personId: id(11), handle: 'fixture.ravi', displayName: 'Ravi fixture' };
const place = {
  kind: 'direct' as const,
  conversation: { conversationId: id(20), membershipId: id(21), membershipRevision: 1 },
  peer,
};
const hit = (n: number, excerpt: string) => ({
  place,
  messageId: id(100 + n),
  sequence: n,
  author: peer,
  mine: false,
  recordedAt: '2026-10-24T08:00:00.000Z',
  excerpt,
  around: `kch1_${'A'.repeat(30)}`,
});

interface Asked {
  readonly words: string;
  readonly cursor?: string;
  readonly within?: string;
  answer(page: object): Promise<void>;
  fail(error: Error): Promise<void>;
}

/** A labelled search server whose answers are given by the test, one by one. */
function setup(options: { within?: string } = {}) {
  const asked: Asked[] = [];
  const scope = {
    active: true,
    api: {
      talkSearch: {
        search: (input: { words: string; cursor?: string; within?: string }) =>
          new Promise((resolve, reject) => {
            const settled = () => vi.advanceTimersByTimeAsync(0).then(() => undefined);
            asked.push({
              ...input,
              answer: (page) => (resolve({ status: 'ready', continuation: { kind: 'end' }, ...page }), settled()),
              fail: (error) => (reject(error), settled()),
            });
          }),
      },
    },
  } as unknown as AccountScope;
  let n = 1000;
  const search = createTalkSearch({ scope, newId: () => id(n++), ...options });
  const changed = vi.fn();
  search.subscribe(changed);
  const type = async (words: string) => {
    search.type(words);
    await vi.advanceTimersByTimeAsync(SEARCH_WAIT_MS);
  };
  return { asked, search, type, changed };
}
const offline = () => new TypeError('network');

describe('the search of Talk', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks once the person stops typing, and shows what is found', async () => {
    const { asked, search, type } = setup();
    expect(search.getState()).toMatchObject({ phase: 'idle', hits: [] });
    search.type('t');
    search.type('ti');
    search.type('tide');
    expect(search.getState().phase).toBe('searching');
    await vi.advanceTimersByTimeAsync(SEARCH_WAIT_MS - 1);
    expect(asked).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked.map((one) => one.words)).toEqual(['tide']);
    await asked[0]!.answer({ items: [hit(1, 'the tide')] });
    expect(search.getState()).toMatchObject({ phase: 'ready', words: 'tide', hasMore: false });
    expect(search.getState().hits).toHaveLength(1);
    // A space after the word is no other search.
    await type('tide ');
    expect(asked).toHaveLength(1);
    expect(search.getState().phase).toBe('ready');
  });

  it('has what is in the field, letter by letter, and knows where it looks', () => {
    const { search, changed } = setup({ within: id(20) });
    expect(search.within).toBe(id(20));
    expect(search.getState().typed).toBe('');
    search.type('t');
    expect(search.getState()).toMatchObject({ typed: 't', phase: 'idle' });
    search.type('tide');
    changed.mockClear();
    search.type('tide ');
    expect(search.getState().typed).toBe('tide ');
    expect(changed).toHaveBeenCalledTimes(1);
    search.type('');
    expect(search.getState().typed).toBe('');
  });

  it('keeps showing the last answer, with its own words, until the next one is there', async () => {
    const { asked, search, type } = setup();
    await type('tide');
    await asked[0]!.answer({ items: [hit(1, 'the tide')] });
    await type('tides');
    expect(search.getState()).toMatchObject({ phase: 'searching', words: 'tide' });
    expect(search.getState().hits).toHaveLength(1);
    await asked[1]!.answer({ items: [] });
    expect(search.getState()).toMatchObject({ phase: 'ready', words: 'tides', hits: [] });
  });

  it('asks one thing at a time, and never shows an answer to older words', async () => {
    const { asked, search, type } = setup();
    await type('tide');
    await type('mo');
    await type('moon');
    expect(asked.map((one) => one.words)).toEqual(['tide']);
    await asked[0]!.answer({ items: [hit(1, 'the tide')] });
    expect(search.getState()).toMatchObject({ phase: 'searching', hits: [] });
    // What was typed in between is not asked for any more.
    expect(asked.map((one) => one.words)).toEqual(['tide', 'moon']);
    await asked[1]!.answer({ items: [hit(2, 'the moon')] });
    expect(search.getState()).toMatchObject({ words: 'moon' });
    expect(search.getState().hits.map((one) => one.excerpt)).toEqual(['the moon']);
  });

  it('doesn’t wait forever for an answer that got lost', async () => {
    const { asked, type } = setup();
    await type('tide');
    await type('moon');
    await vi.advanceTimersByTimeAsync(2000);
    expect(asked.map((one) => one.words)).toEqual(['tide', 'moon']);
  });

  it('is empty again when the field is, whatever is still on its way', async () => {
    const { asked, search, type } = setup();
    await type('tide');
    search.type('');
    expect(search.getState()).toMatchObject({ phase: 'idle', words: undefined, hits: [] });
    await asked[0]!.answer({ items: [hit(1, 'the tide')] });
    expect(search.getState()).toMatchObject({ phase: 'idle', hits: [] });
    await type('t');
    expect(asked).toHaveLength(1);
    expect(search.getState().phase).toBe('idle');
  });

  it('reads the next messages when asked to, once, and keeps each message once', async () => {
    const { asked, search, type } = setup();
    await type('tide');
    await asked[0]!.answer({ items: [hit(3, 'c'), hit(2, 'b')], continuation: { kind: 'more', cursor: 'after 2' } });
    expect(search.getState().hasMore).toBe(true);
    void search.more();
    void search.more();
    expect(asked).toHaveLength(2);
    expect(asked[1]).toMatchObject({ words: 'tide', cursor: 'after 2' });
    expect(search.getState().loadingMore).toBe(true);
    await asked[1]!.answer({ items: [hit(2, 'b'), hit(1, 'a')] });
    expect(search.getState()).toMatchObject({ hasMore: false, loadingMore: false });
    expect(search.getState().hits.map((one) => one.sequence)).toEqual([3, 2, 1]);
  });

  it('lets more of the old words go when other words were typed meanwhile', async () => {
    const { asked, search, type } = setup();
    await type('tide');
    await asked[0]!.answer({ items: [hit(2, 'b')], continuation: { kind: 'more', cursor: 'after 2' } });
    void search.more();
    await type('moon');
    await asked[1]!.answer({ items: [hit(1, 'a')] });
    await asked[2]!.answer({ items: [hit(9, 'moon')] });
    expect(search.getState().hits.map((one) => one.sequence)).toEqual([9]);
    expect(search.getState().loadingMore).toBe(false);
  });

  it('says when it took too long or no answer came, and can try the same words again', async () => {
    const { asked, search, type } = setup();
    await type('ab');
    await asked[0]!.answer({ status: 'too_slow' });
    expect(search.getState()).toMatchObject({ phase: 'too_slow', hits: [] });
    await type('abc');
    await asked[1]!.fail(offline());
    expect(search.getState()).toMatchObject({ phase: 'failed', hits: [] });
    search.again();
    expect(search.getState().phase).toBe('searching');
    await vi.advanceTimersByTimeAsync(0);
    expect(asked[2]).toMatchObject({ words: 'abc' });
    await asked[2]!.answer({ items: [hit(1, 'abc')] });
    expect(search.getState().phase).toBe('ready');
  });

  it('keeps what it has when only the next page doesn’t come', async () => {
    const { asked, search, type } = setup();
    await type('tide');
    await asked[0]!.answer({ items: [hit(2, 'b')], continuation: { kind: 'more', cursor: 'after 2' } });
    void search.more();
    await asked[1]!.fail(offline());
    expect(search.getState()).toMatchObject({ phase: 'ready', hasMore: true, loadingMore: false, moreFailed: true });
    void search.more();
    expect(search.getState().moreFailed).toBe(false);
  });

  it('can look in one chat only', async () => {
    const { asked, type } = setup({ within: id(20) });
    await type('tide');
    expect(asked[0]!.within).toBe(id(20));
  });

  it('says nothing more once the screen has gone', async () => {
    const { asked, search, type, changed } = setup();
    await type('tide');
    search.stop();
    changed.mockClear();
    await asked[0]!.answer({ items: [hit(1, 'the tide')] });
    await type('moon');
    expect(changed).not.toHaveBeenCalled();
    expect(asked).toHaveLength(1);
  });
});
