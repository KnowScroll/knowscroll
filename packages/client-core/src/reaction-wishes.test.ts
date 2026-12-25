import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConversationThread } from './conversation-thread';
import { createReactionWishes, type ReactionWish } from './reaction-wishes';
import { shownReactions } from './talk-reply';
import { conversation, me, peer, talkServer } from './test-support/talk-fixture';

/** A server that answers when the test says so. */
function slowServer() {
  const asked: { wish: ReactionWish; answer: (kept: boolean) => Promise<void> }[] = [];
  const settled = vi.fn(() => Promise.resolve());
  const seen: (readonly ReactionWish[])[] = [];
  const wishes = createReactionWishes({
    send: (wish) =>
      new Promise<void>((resolve, reject) => {
        asked.push({
          wish,
          answer: async (kept) => {
            if (kept) resolve();
            else reject(new Error('no'));
            await new Promise((done) => setTimeout(done));
          },
        });
      }),
    settled,
    changed: (now) => seen.push(now),
  });
  const now = () => seen.at(-1) ?? [];
  return { wishes, asked, settled, now };
}

describe('a reaction the person just chose', () => {
  it('is shown at once and forgotten when the chat has been read again', async () => {
    const { wishes, asked, settled, now } = slowServer();
    const done = wishes.wish({ messageId: 'm1', kind: 'heart', present: true });
    expect(now()).toEqual([{ messageId: 'm1', kind: 'heart', present: true }]);
    await asked[0]!.answer(true);
    await done;
    expect(settled).toHaveBeenCalledTimes(1);
    expect(now()).toEqual([]);
  });

  it('asks for one thing at a time, and the last tap wins', async () => {
    const { wishes, asked, now } = slowServer();
    const first = wishes.wish({ messageId: 'm1', kind: 'heart', present: true });
    void wishes.wish({ messageId: 'm1', kind: 'heart', present: false });
    void wishes.wish({ messageId: 'm1', kind: 'heart', present: true });
    void wishes.wish({ messageId: 'm1', kind: 'heart', present: false });
    expect(asked).toHaveLength(1);
    expect(now()).toEqual([{ messageId: 'm1', kind: 'heart', present: false }]);
    await asked[0]!.answer(true);
    expect(asked.map(({ wish }) => wish.present)).toEqual([true, false]);
    await asked[1]!.answer(true);
    await first;
    expect(now()).toEqual([]);
  });

  it('asks for nothing more when the taps ended where they began', async () => {
    const { wishes, asked } = slowServer();
    const first = wishes.wish({ messageId: 'm1', kind: 'heart', present: true });
    void wishes.wish({ messageId: 'm1', kind: 'heart', present: false });
    void wishes.wish({ messageId: 'm1', kind: 'heart', present: true });
    await asked[0]!.answer(true);
    await first;
    expect(asked).toHaveLength(1);
  });

  it('keeps two kinds apart, and goes back to what the server has when it says no', async () => {
    const { wishes, asked, now } = slowServer();
    const heart = wishes.wish({ messageId: 'm1', kind: 'heart', present: true });
    void wishes.wish({ messageId: 'm1', kind: 'spark', present: true });
    expect(asked).toHaveLength(2);
    const refused = expect(heart).rejects.toThrow('no');
    await asked[0]!.answer(false);
    await refused;
    expect(now()).toEqual([{ messageId: 'm1', kind: 'spark', present: true }]);
  });
});

describe('the reactions shown on a message', () => {
  const reactions = [
    { kind: 'mind_blown' as const, mine: true, people: [me, peer] },
    { kind: 'heart' as const, mine: false, people: [peer] },
  ];
  const message = { messageId: 'm1', reactions };
  const wish = (kind: ReactionWish['kind'], present: boolean, messageId = 'm1') => ({ messageId, kind, present });

  it('are the server’s when the person wishes nothing here', () => {
    expect(shownReactions(message, [wish('heart', true, 'other')], me.personId)).toEqual([
      { kind: 'mind_blown', mine: true, count: 2, others: [peer] },
      { kind: 'heart', mine: false, count: 1, others: [peer] },
    ]);
  });

  it('count a wish at once, in the order the five always have', () => {
    const wishes = [wish('spark', true), wish('heart', true), wish('mind_blown', false)];
    expect(shownReactions(message, wishes, me.personId)).toEqual([
      { kind: 'spark', mine: true, count: 1, others: [] },
      { kind: 'mind_blown', mine: false, count: 1, others: [peer] },
      { kind: 'heart', mine: true, count: 2, others: [peer] },
    ]);
  });

  it('put any other emoji after the five, always in the same order (D-516)', () => {
    const party = {
      messageId: 'm1',
      reactions: [
        { kind: ':party-parrot:', mine: false, people: [peer] },
        { kind: '🎉', mine: false, people: [peer] },
      ],
    };
    const wishes = [wish('👍🏽', true), wish('🎉', true), wish('heart', true), wish(':blob-cheer:', true)];
    expect(shownReactions(party, wishes, me.personId).map(({ kind, mine, count }) => [kind, mine, count])).toEqual([
      ['heart', true, 1],
      [':blob-cheer:', true, 1],
      [':party-parrot:', false, 1],
      ['🎉', true, 2],
      ['👍🏽', true, 1],
    ]);
  });

  it('leave a kind out when the last person takes it back, and do not count a wish twice', () => {
    const own = { messageId: 'm1', reactions: [{ kind: 'ha' as const, mine: true, people: [me] }] };
    expect(shownReactions(own, [wish('ha', false)], me.personId)).toEqual([]);
    expect(shownReactions(own, [wish('ha', true)], me.personId)).toEqual([
      { kind: 'ha', mine: true, count: 1, others: [] },
    ]);
    expect(shownReactions({ messageId: 'm1' }, [], undefined)).toEqual([]);
  });
});

describe('in a conversation', () => {
  const servers: ReturnType<typeof talkServer>[] = [];
  afterEach(() => {
    for (const server of servers.splice(0)) server.scope.end();
  });

  it('holds the wish until the message comes back with it, and lets go of one that was refused', async () => {
    const server = talkServer();
    servers.push(server);
    let next = 0;
    const thread = createConversationThread({
      scope: server.scope,
      conversation,
      newId: () => `0199a000-0000-7000-8000-${(++next + 70_000).toString(16).padStart(12, '0')}`,
    });
    server.peerSays('the far side bulges too');
    await thread.load();
    const { messageId } = thread.getState().messages[0]!;
    const kept = thread.react(messageId, 'heart', true);
    expect(thread.getState().wishes).toEqual([{ messageId, kind: 'heart', present: true }]);
    await kept;
    expect(thread.getState().wishes).toEqual([]);
    expect(thread.getState().messages[0]).toMatchObject({ reactions: [{ kind: 'heart', mine: true }] });

    server.failNext('/v1/social/conversations/react', 'network');
    await thread.react(messageId, 'heart', false);
    expect(thread.getState()).toMatchObject({ wishes: [], offline: true });
    expect(server.reactionsOn(1)).toEqual([{ kind: 'heart', by: 'me' }]);
  });
});
