import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChatStart } from './chat-start';
import { createConversationThread } from './conversation-thread';
import { resendWaiting } from './outgoing-messages';
import { conversation, peer, talkServer, type Failure } from './test-support/talk-fixture';

const START = '/v1/social/conversations/start';
const SEND = '/v1/social/conversations/send';
let counter = 0;
const newId = () => `0199a000-0000-7000-8000-${(++counter + 9000).toString(16).padStart(12, '0')}`;
const servers: ReturnType<typeof talkServer>[] = [];
function setup() {
  const server = talkServer();
  servers.push(server);
  const changed = vi.fn();
  const start = createChatStart({
    scope: server.scope,
    friend: { person: peer, pairRevision: 3 },
    newId,
    onTalkChanged: changed,
  });
  const starts = () => server.requests.filter((request) => request.path === START).map(({ body }) => body['commandId']);
  return { server, start, starts, changed };
}
afterEach(() => {
  for (const server of servers.splice(0)) server.scope.end();
});

describe('starting a chat with a first message', () => {
  it('makes the chat and sends the words at once, whether or not anybody opens it', async () => {
    const { server, start } = setup();
    await expect(start.start('  part 1 dekha?  ')).resolves.toEqual(conversation);
    expect(server.requests.find(({ path }) => path === START)?.body).toMatchObject({
      peerPersonId: peer.personId,
      expectedPairRevision: 3,
    });
    await vi.waitFor(() => expect(server.storedTexts()).toEqual(['part 1 dekha?']));
    const chat = createConversationThread({ scope: server.scope, conversation, newId });
    await chat.load();
    expect(chat.getState().messages).toHaveLength(1);
    expect(chat.getState().outgoing).toEqual([]);
  });

  it('sends them once when the chat opens while they are on their way', async () => {
    const { server, start } = setup();
    await start.start('hello');
    const chat = createConversationThread({ scope: server.scope, conversation, newId });
    const unsubscribe = chat.subscribe(() => undefined);
    await chat.load();
    await vi.waitFor(() => expect(chat.getState().outgoing).toEqual([]));
    expect(server.storedTexts()).toEqual(['hello']);
    unsubscribe();
  });

  it('keeps words that found no connection, and a read of Talk sends them though nobody opened the chat', async () => {
    const { server, start } = setup();
    server.failNext(SEND, 'network');
    await start.start('hello');
    await vi.waitFor(() => expect(server.requests.filter(({ path }) => path === SEND)).toHaveLength(1));
    expect(server.storedTexts()).toEqual([]);
    await resendWaiting(server.scope);
    expect(server.storedTexts()).toEqual(['hello']);
    const sent = server.requests.filter(({ path }) => path === SEND).map(({ body }) => body['commandId']);
    expect(new Set(sent).size).toBe(1);
  });

  it('says each time that Talk changed: the chat is there, and then its first message', async () => {
    const { server, start, changed } = setup();
    await start.start('hello');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
    expect(server.messageCount()).toBe(1);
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

  it('says they can’t be messaged once the friendship is gone, and not only that it didn’t work', async () => {
    const { server, start } = setup();
    server.failNext(START, 'stale');
    server.endFriendship();
    await start.start('hello');
    expect(start.getState()).toBe('unavailable');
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
