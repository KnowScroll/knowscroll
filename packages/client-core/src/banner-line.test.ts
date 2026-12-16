import { describe, expect, it } from 'vitest';
import type { Notice } from '@knowscroll/contracts';
import { BANNERS_IN_A_ROW, bannerFor, manyBannerWords } from './banner-line';
import type { MessageBanner } from './message-banners';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const from = (displayName: string, patch: Partial<MessageBanner> = {}): MessageBanner => ({
  chatId: `chat of ${displayName}`,
  opens: { kind: 'direct', ref: { conversationId: id(20), membershipId: id(21), membershipRevision: 1 } },
  thread: undefined,
  from: { kind: 'person', personId: id(2), handle: 'ci.one', displayName },
  words: 'hello',
  sequence: 5,
  count: 1,
  ...patch,
});
const mention = { noticeId: 'a mention', kind: 'mention' } as Notice;
const ravi = from('Ravi');
const meera = from('Meera', { thread: 'Moon and tides', count: 2 });
const asha = from('Asha');
const omar = from('Omar');
const calm = { notice: undefined, messages: [], reading: false };

describe('the one banner there is room for', () => {
  it('is nothing when nothing came', () => {
    expect(bannerFor(undefined, calm)).toBeUndefined();
  });

  it('is a notice before a message, and then the messages in their order', () => {
    const waiting = { ...calm, notice: mention, messages: [ravi, meera] };
    expect(bannerFor(undefined, waiting)).toMatchObject({ kind: 'notice', key: 'a mention' });
    expect(bannerFor(undefined, { ...waiting, notice: undefined })).toMatchObject({ key: ravi.chatId });
  });

  it('stays the one it is, also when a mention comes, with its newest words', () => {
    const louder = { ...ravi, words: 'are you there?', sequence: 6 };
    expect(bannerFor(ravi.chatId, { ...calm, notice: mention, messages: [meera, louder] })).toEqual({
      kind: 'message',
      key: ravi.chatId,
      message: louder,
    });
  });

  it('is over when its own message is, though others wait', () => {
    expect(bannerFor(ravi.chatId, { ...calm, messages: [meera] })).toBeUndefined();
    expect(bannerFor('a mention', { ...calm, messages: [meera] })).toBeUndefined();
  });

  it('is one for several chats over a Scroll, and for a long line anywhere', () => {
    expect(bannerFor(undefined, { ...calm, reading: true, messages: [ravi] })).toMatchObject({ kind: 'message' });
    expect(bannerFor(undefined, { ...calm, reading: true, messages: [ravi, meera] })).toMatchObject({ kind: 'many' });
    const row = [ravi, meera, asha, omar];
    expect(bannerFor(undefined, { ...calm, messages: row.slice(0, BANNERS_IN_A_ROW) })).toMatchObject({
      kind: 'message',
    });
    expect(bannerFor(undefined, { ...calm, messages: row })).toMatchObject({ kind: 'many', messages: row });
  });

  it('does not swallow the one that shows when more come over a Scroll', () => {
    expect(bannerFor(ravi.chatId, { ...calm, reading: true, messages: [ravi, meera, asha] })).toMatchObject({
      key: ravi.chatId,
    });
  });

  it('takes in what comes while several show, and is over when all are', () => {
    expect(bannerFor('many', { ...calm, messages: [ravi] })).toMatchObject({ kind: 'many', messages: [ravi] });
    expect(bannerFor('many', calm)).toBeUndefined();
  });
});

describe('the words for several chats', () => {
  it('say how many messages and from where', () => {
    expect(manyBannerWords([ravi, meera])).toEqual({
      label: 'Talk · now',
      lead: '3 new messages',
      words: 'Ravi and Moon and tides',
      action: '3 new messages: Ravi and Moon and tides. Open Talk',
    });
    expect(manyBannerWords([ravi, meera, asha, omar]).words).toBe('Ravi, Moon and tides and 2 more');
    expect(manyBannerWords([ravi]).lead).toBe('1 new message');
  });
});
