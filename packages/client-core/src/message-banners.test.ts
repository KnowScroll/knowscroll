import { describe, expect, it } from 'vitest';
import type { DirectConversationSummary, ThreadSummary } from '@knowscroll/contracts';
import { createMessageBanners, messageBannerWords, type BannerPlace, type MessageBanner } from './message-banners';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: id(n),
  handle: `ci.${displayName.toLowerCase()}`,
  displayName,
});
const me = person(1, 'Asha');
const ravi = person(2, 'Ravi');
const meera = person(3, 'Meera');
const at = (minute: number) => new Date(Date.UTC(2026, 11, 16, 8, minute)).toISOString();

interface Said {
  readonly by?: ReturnType<typeof person>;
  readonly text?: string;
  readonly minute?: number;
  readonly read?: number;
  readonly muted?: boolean;
  readonly patch?: object;
}
const message = (sequence: number, { by = ravi, text = 'hello', minute = sequence }: Said) => ({
  messageId: id(9000 + sequence),
  sequence,
  status: 'available' as const,
  author: by,
  recordedAt: at(minute),
  body: { kind: 'text' as const, text },
});
/** A direct chat with Ravi whose last message is number `sequence`. */
const chat = (n: number, sequence: number, said: Said = {}) =>
  ({
    conversation: { conversationId: id(n), membershipId: id(n + 1), membershipRevision: 1 },
    peer: ravi,
    latestMessageSequence: sequence,
    own: { readThroughSequence: said.read ?? 0, muted: said.muted ?? false },
    lastMessage: message(sequence, said),
    ...said.patch,
  }) as DirectConversationSummary;
/** A thread "Moon and tides" with Meera and Ravi. */
const thread = (n: number, sequence: number, said: Said = {}) =>
  ({
    thread: { threadId: id(n), membershipId: id(n + 1), membershipRevision: 1 },
    name: 'Moon and tides',
    root: { status: 'unavailable', target: { assetId: id(5), assetRevision: 1 } },
    state: 'joined',
    ownPersonId: me.personId,
    people: [me, ravi, meera],
    latestMessageSequence: sequence,
    own: { readThroughSequence: said.read ?? 0, muted: said.muted ?? false },
    lastActivityAt: at(said.minute ?? sequence),
    lastMessage: message(sequence, { by: meera, ...said }),
    ...said.patch,
  }) as ThreadSummary;

const elsewhere: BannerPlace = { open: undefined, list: false, reading: false };

/** The banners of somebody whose Talk had `chats` and `threads` when the app opened. */
function opened(chats: readonly DirectConversationSummary[] = [], threads: readonly ThreadSummary[] = []) {
  let time = 0;
  const banners = createMessageBanners(() => time);
  let now = { chats, threads, place: elsewhere, on: true };
  /** What the app reads now, `late` minutes after the last message was said. */
  const observe = (next: Partial<typeof now> = {}, late = 0) => {
    now = { ...now, ...next };
    const said = [...now.chats, ...now.threads].flatMap(({ lastMessage: last }) =>
      last?.status === 'available' ? [Date.parse(last.recordedAt)] : [],
    );
    time = Math.max(0, ...said) + late * 60_000;
    return banners.observe(now);
  };
  expect(observe()).toEqual([]);
  return { observe, done: banners.done };
}
const chatsOf = (waiting: readonly MessageBanner[]) => waiting.map((banner) => banner.chatId);

describe('a banner for a message', () => {
  it('is not for what was said long ago, when the app comes back after a sleep or without a connection', () => {
    const { observe } = opened([chat(20, 4)], [thread(40, 4)]);
    expect(observe({ chats: [chat(20, 5)], threads: [thread(40, 5)] }, 3)).toEqual([]);
    // And it does not come later, with other news.
    expect(chatsOf(observe({ threads: [thread(40, 6, { minute: 9 })] }))).toEqual([id(40)]);
  });

  it('is gone when it has waited until its message is old', () => {
    const { observe } = opened([chat(20, 4)]);
    expect(chatsOf(observe({ chats: [chat(20, 5)] }, 1))).toEqual([id(20)]);
    expect(observe({}, 3)).toEqual([]);
  });

  it('comes for a message that arrives, and never for what was waiting when the app opened', () => {
    const { observe } = opened([chat(20, 4)]);
    expect(observe()).toEqual([]);
    expect(observe({ chats: [chat(20, 5, { text: 'Did you see the second part?' })] })).toEqual([
      {
        chatId: id(20),
        opens: { kind: 'direct', ref: { conversationId: id(20), membershipId: id(21), membershipRevision: 1 } },
        thread: undefined,
        from: ravi,
        words: 'Did you see the second part?',
        sequence: 5,
        count: 1,
      },
    ]);
  });

  it('comes for a thread too, with its name', () => {
    const { observe } = opened([], [thread(40, 4)]);
    const [banner] = observe({ threads: [thread(40, 5, { text: 'Just finished Part 2.' })] });
    expect(banner).toMatchObject({ thread: 'Moon and tides', from: meera, words: 'Just finished Part 2.', count: 1 });
    expect(banner?.opens).toMatchObject({ kind: 'thread', ref: { threadId: id(40) } });
  });

  it('waits for each list to be read once, whichever is read last', () => {
    const banners = createMessageBanners(() => Date.parse(at(10)));
    const place = elsewhere;
    expect(banners.observe({ chats: undefined, threads: undefined, place, on: true })).toEqual([]);
    expect(banners.observe({ chats: [chat(20, 4)], threads: undefined, place, on: true })).toEqual([]);
    // The threads are read for the first time now: their unread message is an old one.
    expect(banners.observe({ chats: [chat(20, 4)], threads: [thread(40, 9)], place, on: true })).toEqual([]);
    expect(banners.observe({ chats: [chat(20, 4)], threads: [thread(40, 10)], place, on: true })).toHaveLength(1);
  });

  it('comes for the first message of a chat the person did not have, also when Talk was empty', () => {
    const { observe } = opened();
    expect(chatsOf(observe({ chats: [chat(20, 1)] }))).toEqual([id(20)]);
  });

  it('does not take an older page of the list for news', () => {
    const { observe } = opened([chat(20, 9, { minute: 50 })]);
    expect(observe({ chats: [chat(20, 9, { minute: 50 }), chat(30, 3, { minute: 10 })] })).toEqual([]);
  });

  it('does not take the old messages of a thread the person joins for news, and says nothing of an invitation', () => {
    const invited = thread(40, 8, { minute: 20, patch: { state: 'invited' } });
    const { observe } = opened([chat(20, 9, { minute: 50 })], []);
    expect(observe({ threads: [invited] })).toEqual([]);
    expect(observe({ threads: [thread(40, 8, { minute: 20 })] })).toHaveLength(0);
    expect(observe({ threads: [thread(40, 9, { minute: 55 })] })).toHaveLength(1);
  });

  it('never comes for my own message, a muted chat, one that is read, a removed message or a chat that has ended', () => {
    const { observe } = opened([chat(20, 4)], [thread(40, 4)]);
    const none = (next: Parameters<typeof observe>[0]) => expect(observe(next)).toEqual([]);
    none({ chats: [chat(20, 5, { by: me })] });
    none({ chats: [chat(20, 6, { muted: true })] });
    none({ chats: [chat(20, 7, { read: 7 })] });
    none({ chats: [chat(20, 8, { patch: { ended: true } })] });
    none({
      chats: [chat(20, 9, { patch: { lastMessage: { messageId: id(9009), sequence: 9, status: 'unavailable' } } })],
    });
    none({ threads: [thread(40, 5, { by: me })] });
    none({ threads: [thread(40, 6, { muted: true })] });
    // Not later either: what was quiet then is not news now.
    none({ chats: [chat(20, 9)], threads: [thread(40, 6)] });
  });

  it('never comes for the chat that is open, also after the person has left it', () => {
    const { observe } = opened([chat(20, 4)]);
    expect(observe({ place: { ...elsewhere, open: id(20) }, chats: [chat(20, 5)] })).toEqual([]);
    expect(observe({ place: elsewhere })).toEqual([]);
    expect(observe({ chats: [chat(20, 6)] })).toHaveLength(1);
  });

  it('does not come on Talk’s own list, where the row itself goes up', () => {
    const { observe } = opened([chat(20, 4)]);
    expect(observe({ place: { ...elsewhere, list: true }, chats: [chat(20, 5)] })).toEqual([]);
    expect(observe({ place: elsewhere })).toEqual([]);
  });

  it('does not come while the switch is off, and nothing is made up for when it goes on', () => {
    const { observe } = opened([chat(20, 4)]);
    expect(observe({ on: false, chats: [chat(20, 5)] })).toEqual([]);
    expect(observe({ on: true })).toEqual([]);
  });

  it('keeps its place and takes the new words when the same chat says more', () => {
    const { observe } = opened([chat(20, 4)], [thread(40, 4, { minute: 4 })]);
    observe({ chats: [chat(20, 5, { minute: 10 })] });
    observe({ threads: [thread(40, 5, { minute: 11 })] });
    const waiting = observe({ chats: [chat(20, 7, { minute: 12, text: 'and one more' })] });
    expect(chatsOf(waiting)).toEqual([id(20), id(40)]);
    expect(waiting[0]).toMatchObject({ words: 'and one more', sequence: 7, count: 3 });
  });

  it('goes when the chat is read, muted or gone somewhere else, and when the person opens it', () => {
    for (const next of [
      { chats: [chat(20, 5, { read: 5 })] },
      { chats: [chat(20, 5, { muted: true })] },
      { chats: [] },
      { place: { ...elsewhere, open: id(20) } },
    ]) {
      const { observe } = opened([chat(20, 4)]);
      expect(observe({ chats: [chat(20, 5)] })).toHaveLength(1);
      expect(observe(next)).toEqual([]);
      expect(observe({ chats: [chat(20, 5)], place: elsewhere })).toEqual([]);
    }
  });

  it('is over once it is done, and the next message is a new one', () => {
    const { observe, done } = opened([chat(20, 4)]);
    observe({ chats: [chat(20, 6)] });
    done(id(20));
    expect(observe()).toEqual([]);
    expect(observe({ chats: [chat(20, 7)] })).toMatchObject([{ sequence: 7, count: 1 }]);
  });

  it('stays when a read fails and the lists are as they were', () => {
    const { observe } = opened([chat(20, 4)]);
    observe({ chats: [chat(20, 5)] });
    expect(observe()).toHaveLength(1);
  });

  it('puts messages that come together in the order they were said', () => {
    const { observe } = opened([chat(20, 1), chat(30, 1)], [thread(40, 1)]);
    const waiting = observe({
      chats: [chat(20, 2, { minute: 22 }), chat(30, 2, { minute: 20 })],
      threads: [thread(40, 2, { minute: 21 })],
    });
    expect(chatsOf(waiting)).toEqual([id(30), id(40), id(20)]);
  });
});

describe('what a banner says', () => {
  const banner = (patch: Partial<MessageBanner> = {}): MessageBanner => ({
    chatId: id(20),
    opens: { kind: 'direct', ref: { conversationId: id(20), membershipId: id(21), membershipRevision: 1 } },
    thread: undefined,
    from: ravi,
    words: 'Did you see the second part?',
    sequence: 5,
    count: 1,
    ...patch,
  });

  it('is where, who and the words, and for a screen reader also what a tap does', () => {
    expect(messageBannerWords(banner())).toEqual({
      label: 'Talk · now',
      lead: 'Ravi',
      words: 'Did you see the second part?',
      action: 'Ravi: Did you see the second part? Open the chat',
    });
    expect(messageBannerWords(banner({ thread: 'Moon and tides', from: meera, words: 'done' }))).toEqual({
      label: 'Moon and tides · now',
      lead: 'Meera',
      words: 'done',
      action: 'Meera in Moon and tides: done. Open the thread',
    });
  });

  it('is never long, and is one piece of text', () => {
    const { words } = messageBannerWords(banner({ words: `one\n\ntwo ${'and so on '.repeat(60)}` }));
    expect(words).toMatch(/^one two and so on/);
    expect(words).toHaveLength(160);
    expect(words).toMatch(/…$/);
  });

  it('never has half a party emoji, and says its name', () => {
    const { words } = messageBannerWords(banner({ words: `${'x'.repeat(150)} :party-parrot: and more` }));
    expect(words).toBe(`${'x'.repeat(150)}…`);
    expect(messageBannerWords(banner({ words: 'great :party-parrot:' }))).toMatchObject({
      words: 'great :party-parrot:',
      action: 'Ravi: great party parrot. Open the chat',
    });
  });
});
