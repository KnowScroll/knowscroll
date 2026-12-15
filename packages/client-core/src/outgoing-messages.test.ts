import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConversationThread } from './conversation-thread';
import { resendWaiting } from './outgoing-messages';
import { conversation, talkServer } from './test-support/talk-fixture';

const SEND = '/v1/social/conversations/send';
const CHANGES = '/v1/social/conversations/changes';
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

  it('keeps how a shared Scroll looks while it is on its way, and never sends that', async () => {
    const { server, open } = setup();
    const thread = open();
    await thread.load();
    const target = { assetId: newId(), assetRevision: 1 };
    const shows = { kind: 'scroll' as const, title: 'Twice a month', summary: '', language: 'en' };
    server.failNext(SEND, 'lost_response');
    await thread.send({ kind: 'content', target, note: 'this one' }, undefined, shows);
    expect(thread.getState().outgoing).toMatchObject([{ status: 'waiting', shows }]);
    // Another opening of the same chat draws it too.
    const again = open();
    await again.load();
    const sent = server.requests.filter((request) => request.path.endsWith('/conversations/send'));
    expect(sent.length).toBeGreaterThan(0);
    for (const { body } of sent) expect(body['body']).toEqual({ kind: 'content', target, note: 'this one' });
    expect(JSON.stringify(sent)).not.toContain('Twice a month');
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
    server.failNext(SEND, 'network');
    await thread.send(text('one'));
    for (const word of ['two', 'three']) {
      server.failNext(CHANGES, 'network');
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

  it('lets nothing written later go past one that waits: both go at once, in order, when the connection is back', async () => {
    const { server, open, commands } = setup();
    const thread = open();
    await thread.load();
    server.failNext(SEND, 'network');
    await thread.send(text('first'));
    await thread.send(text('second'));
    await vi.waitFor(() => expect(thread.getState().outgoing).toEqual([]));
    expect(server.storedTexts()).toEqual(['first', 'second']);
    expect(commands()).toHaveLength(3);
  });

  it('does not use up the one try of a waiting message when another is written without a connection', async () => {
    const { server, open, commands } = setup();
    const thread = open();
    await thread.load();
    server.failNext(SEND, 'network');
    await thread.send(text('first'));
    server.failNext(CHANGES, 'network');
    await thread.send(text('second'));
    expect(statuses(thread)).toEqual(['waiting', 'waiting']);
    expect(commands()).toHaveLength(1);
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

describe('a message the chat has already read back', () => {
  it('is not shown a second time when its own answer comes later than a live hint', async () => {
    const { server } = setup();
    const { conversations } = server.scope.api;
    const late = {
      get: (api: typeof conversations, name: keyof typeof conversations) =>
        name !== 'send'
          ? api[name]
          : async (body: Parameters<typeof conversations.send>[0]) => {
              const answer = await api.send(body);
              await thread.refresh();
              return answer;
            },
    };
    const scope = { ...server.scope, api: { ...server.scope.api, conversations: new Proxy(conversations, late) } };
    const thread = createConversationThread({ scope, conversation, newId });
    await thread.load();
    const twice: boolean[] = [];
    thread.subscribe(() => {
      const { messages, outgoing } = thread.getState();
      twice.push(messages.length > 0 && outgoing.some((entry) => entry.status === 'accepted'));
    });
    await thread.send(text('hello'));
    expect(thread.getState().messages).toHaveLength(1);
    expect(twice).not.toContain(true);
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
