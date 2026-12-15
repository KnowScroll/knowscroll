import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConversationThread } from './conversation-thread';
import { resendWaiting } from './outgoing-messages';
import { conversation, talkServer } from './test-support/talk-fixture';

const SEND = '/v1/social/conversations/send';
let counter = 0;
const newId = () => `0199a000-0000-7000-8000-${(++counter + 9000).toString(16).padStart(12, '0')}`;
const servers: ReturnType<typeof talkServer>[] = [];
function setup() {
  const server = talkServer();
  servers.push(server);
  const open = () => createConversationThread({ scope: server.scope, conversation, newId });
  const commands = () =>
    server.requests.filter((request) => request.path.endsWith('/conversations/send')).map((r) => r.body['commandId']);
  return { server, open, commands };
}
afterEach(() => {
  for (const server of servers.splice(0)) server.scope.end();
});
const text = (value: string) => ({ kind: 'text' as const, text: value });
const statuses = (thread: ReturnType<typeof createConversationThread>) =>
  thread.getState().outgoing.map((entry) => entry.status);

describe('a message sent without a connection', () => {
  it('waits, says the chat has no connection, and goes once by itself when a read works again', async () => {
    const { server, open, commands } = setup();
    const thread = open();
    await thread.load();
    server.failNext(SEND, 'lost_response');
    await thread.send(text('reading part 2 on the train'));
    expect(statuses(thread)).toEqual(['waiting']);
    expect(thread.getState().offline).toBe(true);

    await thread.refresh();
    await vi.waitFor(() => expect(thread.getState().outgoing).toEqual([]));
    expect(thread.getState().offline).toBe(false);
    expect(server.storedTexts()).toEqual(['reading part 2 on the train']);
    expect(commands()).toHaveLength(2);
    expect(new Set(commands()).size).toBe(1);
  });

  it('says it did not go when that one try has no answer either, and waits again when the person tries', async () => {
    const { server, open, commands } = setup();
    const thread = open();
    await thread.load();
    server.failNext(SEND, 'lost_response');
    await thread.send(text('hello'));
    server.failNext(SEND, 'lost_response');
    await thread.refresh();
    await vi.waitFor(() => expect(statuses(thread)).toEqual(['unconfirmed']));
    await thread.refresh();
    await thread.refresh();
    expect(commands()).toHaveLength(2);

    server.failNext(SEND, 'lost_response');
    await thread.retry(thread.getState().outgoing[0]!.commandId);
    expect(statuses(thread)).toEqual(['waiting']);
  });

  it('keeps the order of several, and stops at the first that has no answer', async () => {
    const { server, open } = setup();
    const thread = open();
    await thread.load();
    for (const word of ['one', 'two', 'three']) {
      server.failNext(SEND, 'network');
      await thread.send(text(word));
    }
    expect(statuses(thread)).toEqual(['waiting', 'waiting', 'waiting']);
    server.failNext(SEND, 'network');
    await thread.refresh();
    await vi.waitFor(() => expect(statuses(thread)).toEqual(['unconfirmed', 'waiting', 'waiting']));
    await thread.refresh();
    await vi.waitFor(() => expect(statuses(thread)).toEqual(['unconfirmed']));
    expect(server.storedTexts()).toEqual(['two', 'three']);
  });

  it('never sends a refused message again by itself, and either kind can be removed', async () => {
    const { server, open, commands } = setup();
    const thread = open();
    await thread.load();
    server.failNext(SEND, 'unavailable');
    await thread.send(text('no'));
    await thread.refresh();
    await resendWaiting(server.scope);
    expect(statuses(thread)).toEqual(['not_sent']);
    expect(commands()).toHaveLength(1);
    thread.dismiss(thread.getState().outgoing[0]!.commandId);
    expect(statuses(thread)).toEqual([]);

    server.failNext(SEND, 'network');
    await thread.send(text('maybe'));
    server.failNext(SEND, 'network');
    await resendWaiting(server.scope);
    thread.dismiss(thread.getState().outgoing[0]!.commandId);
    expect(statuses(thread)).toEqual([]);
  });
});

describe('a chat that was left while a message waits', () => {
  async function leftWaiting() {
    const { server, open, commands } = setup();
    const thread = open();
    const stop = thread.subscribe(() => undefined);
    await thread.load();
    server.failNext(SEND, 'network');
    await thread.send(text('wait for me'));
    stop();
    return { server, open, commands };
  }

  it('still has it when it is opened again', async () => {
    const { open } = await leftWaiting();
    const again = open();
    again.subscribe(() => undefined);
    expect(statuses(again)).toEqual(['waiting']);
  });

  it('is sent while the chat is closed, and opening it shows the message once', async () => {
    const { server, open, commands } = await leftWaiting();
    await resendWaiting(server.scope);
    expect(server.storedTexts()).toEqual(['wait for me']);
    expect(new Set(commands()).size).toBe(1);
    const again = open();
    await again.load();
    expect(again.getState().messages).toHaveLength(1);
    expect(again.getState().outgoing).toEqual([]);
  });

  it('is not sent for somebody who signed out', async () => {
    const { server, commands } = await leftWaiting();
    server.scope.end();
    await resendWaiting(server.scope);
    expect(commands()).toHaveLength(1);
  });
});
