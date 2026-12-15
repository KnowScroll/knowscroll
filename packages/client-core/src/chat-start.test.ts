import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChatStart } from './chat-start';
import { createConversationThread } from './conversation-thread';
import { resendWaiting } from './outgoing-messages';
import { conversation, peer, talkServer, type Failure } from './test-support/talk-fixture';

const START = '/v1/social/conversations/start';
let counter = 0;
const newId = () => `0199a000-0000-7000-8000-${(++counter + 9000).toString(16).padStart(12, '0')}`;
const servers: ReturnType<typeof talkServer>[] = [];
function setup() {
  const server = talkServer();
  servers.push(server);
  const start = createChatStart({ scope: server.scope, friend: { person: peer, pairRevision: 3 }, newId });
  const starts = () => server.requests.filter((request) => request.path === START).map(({ body }) => body['commandId']);
  return { server, start, starts };
}
afterEach(() => {
  for (const server of servers.splice(0)) server.scope.end();
});

describe('starting a chat with a first message', () => {
  it('makes the chat and leaves the words for it, which send once when it opens', async () => {
    const { server, start } = setup();
    await expect(start.start('  part 1 dekha?  ')).resolves.toEqual(conversation);
    expect(server.requests.find(({ path }) => path === START)?.body).toMatchObject({
      peerPersonId: peer.personId,
      expectedPairRevision: 3,
    });
    expect(server.messageCount()).toBe(0);
    const chat = createConversationThread({ scope: server.scope, conversation, newId });
    const unsubscribe = chat.subscribe(() => undefined);
    await chat.load();
    await vi.waitFor(() => expect(server.storedTexts()).toEqual(['part 1 dekha?']));
    await vi.waitFor(() => expect(chat.getState().outgoing).toEqual([]));
    unsubscribe();
  });

  it('keeps the words while the chat is not open yet, though a read of Talk tries what waits', async () => {
    const { server, start } = setup();
    await start.start('hello');
    const tried = resendWaiting(server.scope).then(() => 'done');
    const late = new Promise((resolve) => setTimeout(() => resolve('still trying'), 50));
    await expect(Promise.race([tried, late])).resolves.toBe('done');
    const chat = createConversationThread({ scope: server.scope, conversation, newId });
    await chat.load();
    await vi.waitFor(() => expect(server.storedTexts()).toEqual(['hello']));
  });

  it('starts one chat for two presses, and nothing for blank words', async () => {
    const { server, start, starts } = setup();
    await expect(start.start('   ')).resolves.toBeUndefined();
    expect(starts()).toEqual([]);
    const both = await Promise.all([start.start('hello'), start.start('hello')]);
    expect(both).toEqual([conversation, undefined]);
    expect(starts()).toHaveLength(1);
    const chat = createConversationThread({ scope: server.scope, conversation, newId });
    await chat.load();
    expect(chat.getState().outgoing.length + server.messageCount()).toBe(1);
  });

  it('keeps the same command after no answer, with the words as they are by then', async () => {
    const { server, start, starts } = setup();
    server.failNext(START, 'lost_response');
    await expect(start.start('hello')).resolves.toBeUndefined();
    expect(start.getState()).toBe('unconfirmed');
    await expect(start.start('hello there')).resolves.toEqual(conversation);
    expect(new Set(starts()).size).toBe(1);
    const chat = createConversationThread({ scope: server.scope, conversation, newId });
    await chat.load();
    await vi.waitFor(() => expect(server.storedTexts()).toEqual(['hello there']));
  });

  it.each<[Failure, string]>([
    ['unavailable', 'unavailable'],
    ['server', 'failed'],
  ])('says %s, and tries anew with a new command', async (failure, state) => {
    const { server, start, starts } = setup();
    server.failNext(START, failure);
    await start.start('hello');
    expect(start.getState()).toBe(state);
    await start.start('hello');
    expect(new Set(starts()).size).toBe(failure === 'unavailable' ? 2 : 1);
  });

  it('says nothing once the account is gone', async () => {
    const { server, start } = setup();
    const listener = vi.fn();
    start.subscribe(listener);
    const going = start.start('hello');
    listener.mockClear();
    server.scope.end();
    await expect(going).resolves.toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });
});
