import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConversationThread } from './conversation-thread';
import { conversation, me, peer, talkServer } from './test-support/talk-fixture';

let counter = 0;
const newId = () => `0199a000-0000-7000-8000-${(++counter + 5000).toString(16).padStart(12, '0')}`;
const servers: ReturnType<typeof talkServer>[] = [];
function setup() {
  const server = talkServer();
  servers.push(server);
  const thread = createConversationThread({ scope: server.scope, conversation, newId });
  return { server, thread };
}
afterEach(() => {
  for (const server of servers.splice(0)) server.scope.end();
});
const text = (value: string) => ({ kind: 'text' as const, text: value });

describe('conversation thread (labelled in-memory server)', () => {
  it('loads the newest messages and the peer, oldest first, and reports an empty thread as ready', async () => {
    const { server, thread } = setup();
    await thread.load();
    expect(thread.getState()).toMatchObject({ phase: 'ready', peer, messages: [], hasOlder: false, ended: false });
    for (const word of ['one', 'two', 'three']) server.peerSays(word);
    await thread.load();
    expect(thread.getState().messages.map((message) => message.sequence)).toEqual([1, 2, 3]);
  });

  it('shows how far the other person has read only while the server says so, from a read and from catch-up', async () => {
    const { server, thread } = setup();
    server.peerSays('one');
    await thread.load();
    await thread.send(text('two'));
    expect(thread.getState().peerReadThrough).toBeUndefined();
    // Both share and the peer read to the person's own message: catch-up carries it, with no new message.
    server.peerReadsThrough(2);
    await thread.refresh();
    expect(thread.getState().peerReadThrough).toBe(2);
    // Either person hides theirs: the next read says nothing, and the screen forgets it.
    server.peerReadsThrough(undefined);
    await thread.refresh();
    expect(thread.getState().peerReadThrough).toBeUndefined();
    // A fresh snapshot carries it too.
    server.peerReadsThrough(1);
    await thread.load();
    expect(thread.getState().peerReadThrough).toBe(1);
    // An ended conversation says nothing.
    server.peerLeaves();
    await thread.refresh();
    expect(thread.getState().peerReadThrough).toBeUndefined();
  });

  it('marks what the other person wrote after the position the person last read to, on opening only', async () => {
    const { server, thread } = setup();
    server.peerSays('one');
    server.peerSays('two');
    thread.setActive(true);
    await thread.load();
    // First time here: nothing was read before, so nothing is "new since you were here".
    expect(thread.getState().newSinceSequence).toBeUndefined();
    await vi.waitFor(() => expect(server.readThrough()).toBe(2));
    server.peerSays('three');
    const reopened = createConversationThread({ scope: server.scope, conversation, newId });
    reopened.setActive(true);
    await reopened.load();
    expect(reopened.getState().newSinceSequence).toBe(2);
    await vi.waitFor(() => expect(server.readThrough()).toBe(3));
    // Another message arrives and the screen reads again: the server's position is now 3 and the message is the
    // peer's, so without the once-per-opening rule the line would jump to 3.
    server.peerSays('four');
    await reopened.load();
    expect(reopened.getState().messages.map((message) => message.sequence)).toEqual([1, 2, 3, 4]);
    expect(reopened.getState().newSinceSequence).toBe(2);
  });

  it('draws the line from the person’s own last message when they wrote without the conversation open, then the peer replied (#648)', async () => {
    const { server, thread } = setup();
    // The person sends first from somewhere that is not this screen: no one reads, so the server's position stays 0.
    await thread.send(text('shared from the sheet'));
    expect(server.readThrough()).toBe(0);
    server.peerSays('a reply');
    server.peerSays('and another');
    const opened = createConversationThread({ scope: server.scope, conversation, newId });
    opened.setActive(true);
    await opened.load();
    expect(opened.getState().newSinceSequence).toBe(1);
  });

  it('does not mark a message read while the conversation is kept but not the screen in view, and marks it on reopening (#648)', async () => {
    const { server, thread } = setup();
    server.peerSays('one');
    thread.setActive(true);
    await thread.load();
    await vi.waitFor(() => expect(server.readThrough()).toBe(1));
    // The screen stays mounted under a Scroll: not active. A message arrives and the thread catches up.
    thread.setActive(false);
    server.peerSays('two');
    await thread.refresh();
    expect(thread.getState().messages.map((message) => message.sequence)).toEqual([1, 2]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.readThrough()).toBe(1);
    // The person comes back to it: now it counts as read.
    thread.setActive(true);
    await vi.waitFor(() => expect(server.readThrough()).toBe(2));
  });

  it('catches up from its cursor and keeps messages in order, ignoring a repeated refresh', async () => {
    const { server, thread } = setup();
    server.peerSays('before');
    await thread.load();
    server.peerSays('after one');
    server.peerSays('after two');
    await Promise.all([thread.refresh(), thread.refresh(), thread.refresh()]);
    expect(thread.getState().messages.map((message) => message.sequence)).toEqual([1, 2, 3]);
    await thread.refresh();
    expect(thread.getState().messages).toHaveLength(3);
    expect(thread.getState().offline).toBe(false);
  });

  it('replaces a message by its tombstone without moving it', async () => {
    const { server, thread } = setup();
    server.peerSays('keep');
    server.peerSays('remove me');
    await thread.load();
    server.tombstone(2);
    await thread.refresh();
    expect(thread.getState().messages.map((message) => [message.sequence, message.status])).toEqual([
      [1, 'available'],
      [2, 'unavailable'],
    ]);
    expect(JSON.stringify(thread.getState().messages)).not.toContain('remove me');
  });

  it('pages older history in front without duplicates', async () => {
    const { server, thread } = setup();
    for (let index = 1; index <= 70; index++) server.peerSays(`m${String(index)}`);
    await thread.load();
    expect(thread.getState().messages).toHaveLength(30);
    expect(thread.getState().hasOlder).toBe(true);
    await thread.loadOlder();
    await thread.loadOlder();
    const sequences = thread.getState().messages.map((message) => message.sequence);
    expect(sequences).toEqual(Array.from({ length: 70 }, (_, index) => index + 1));
    expect(thread.getState().hasOlder).toBe(false);
  });

  it('opens at a message far back that a search found, keeps up with both ends, and fills the hole between', async () => {
    const { server, thread } = setup();
    for (let index = 1; index <= 200; index++) server.peerSays(`m${String(index)}`);
    await thread.load();
    const shown = () => thread.getState().messages.map((message) => message.sequence);
    expect(await thread.openAt(100, `kch1_${'A'.repeat(25)}116`)).toBe(true);
    expect(thread.getState().gap).toEqual({ after: 115, before: 171 });
    expect([shown()[0], shown().at(-1), shown().length]).toEqual([86, 200, 60]);
    // New words arrive at the end, an old message there is removed, and so is one in the hole that nobody has read yet.
    server.peerSays('new');
    server.tombstone(90);
    server.tombstone(130);
    await thread.refresh();
    expect(shown().at(-1)).toBe(201);
    expect(shown()).not.toContain(130);
    // A fresh read of the chat doesn't send the person away from the place they opened.
    await thread.load();
    expect(shown()).toContain(100);
    await thread.loadBetween();
    await thread.loadBetween();
    expect(thread.getState().gap).toBeUndefined();
    expect(shown()).toEqual(Array.from({ length: 116 }, (_, index) => index + 86));
    const removed = thread.getState().messages.filter((message) => message.status === 'unavailable');
    expect(removed.map((message) => message.sequence)).toEqual([90, 130]);
  });

  it('hears of a change further back that happened just before it was read afresh', async () => {
    const { server, thread } = setup();
    for (let index = 1; index <= 70; index++) server.peerSays(`m${String(index)}`);
    await thread.load();
    await thread.loadOlder();
    server.tombstone(20);
    await thread.load();
    await thread.refresh();
    expect(thread.getState().messages.find((message) => message.sequence === 20)?.status).toBe('unavailable');
  });

  it('sends once, shows the bubble until it arrives in order, and reads it back', async () => {
    const { server, thread } = setup();
    await thread.load();
    await thread.send(text('hello'));
    expect(thread.getState().outgoing).toEqual([]);
    expect(thread.getState().messages.map((message) => message.sequence)).toEqual([1]);
    expect(server.storedTexts()).toEqual(['hello']);
  });

  it('retries an unknown outcome with the same command, so a lost answer never sends twice', async () => {
    const { server, thread } = setup();
    await thread.load();
    server.failNext('/v1/social/conversations/send', 'lost_response');
    await thread.send(text('did it arrive?'));
    const [pending] = thread.getState().outgoing;
    expect(pending?.status).toBe('waiting');
    expect(server.storedTexts()).toEqual(['did it arrive?']);
    await thread.retry(pending!.commandId);
    expect(thread.getState().outgoing).toEqual([]);
    expect(server.storedTexts()).toEqual(['did it arrive?']);
    const sends = server.requests.filter((request) => request.path.endsWith('/conversations/send'));
    expect(new Set(sends.map((request) => request.body['commandId'])).size).toBe(1);
    expect(thread.getState().messages).toHaveLength(1);
  });

  it('keeps a refused message as one dismissable bubble and reads again to learn why', async () => {
    const { server, thread } = setup();
    await thread.load();
    server.failNext('/v1/social/conversations/send', 'unavailable');
    await thread.send(text('no'));
    expect(thread.getState().outgoing[0]?.status).toBe('not_sent');
    thread.dismiss(thread.getState().outgoing[0]!.commandId);
    expect(thread.getState().outgoing).toEqual([]);
  });

  it('sends a reply naming its original, keeps the quote, and a retry names the same original', async () => {
    const { server, thread } = setup();
    server.peerSays('who is on part 2?');
    await thread.load();
    const original = thread.getState().messages[0]!.messageId;
    server.failNext('/v1/social/conversations/send', 'lost_response');
    await thread.send(text('part 2 abhi start kiya'), original);
    const [pending] = thread.getState().outgoing;
    expect(pending).toMatchObject({ status: 'waiting', replyTo: original });
    await thread.retry(pending!.commandId);
    const sends = server.requests.filter((request) => request.path.endsWith('/conversations/send'));
    expect(sends.map((request) => request.body['replyTo'])).toEqual([original, original]);
    expect(new Set(sends.map((request) => request.body['commandId'])).size).toBe(1);
    expect(thread.getState().messages[1]).toMatchObject({
      replyTo: { messageId: original, sequence: 1, original: { status: 'available', preview: 'who is on part 2?' } },
    });
  });

  it('sends a refused reply again as a plain message, once, and only a refused reply', async () => {
    const { server, thread } = setup();
    server.peerSays('soon removed');
    await thread.load();
    const original = thread.getState().messages[0]!.messageId;
    server.tombstone(1);
    // The reader has not caught up: the reply names a message that is gone, which the server refuses for good.
    await thread.send(text('part 2 abhi start kiya'), original);
    const [refused] = thread.getState().outgoing;
    expect(refused).toMatchObject({ status: 'not_sent', replyTo: original });
    await thread.sendWithoutQuote(refused!.commandId);
    await thread.sendWithoutQuote(refused!.commandId);
    expect(server.storedTexts()).toEqual([null, 'part 2 abhi start kiya']);
    const sends = server.requests.filter((request) => request.path.endsWith('/conversations/send'));
    expect(sends.map((request) => request.body['replyTo'])).toEqual([original, undefined]);
    expect(new Set(sends.map((request) => request.body['commandId'])).size).toBe(2);
    expect(thread.getState().outgoing).toEqual([]);
  });

  it('does not resend a plain message or one that is still unconfirmed without its quote', async () => {
    const { server, thread } = setup();
    await thread.load();
    server.failNext('/v1/social/conversations/send', 'unavailable');
    await thread.send(text('plain'));
    const [plain] = thread.getState().outgoing;
    expect(plain?.status).toBe('not_sent');
    await thread.sendWithoutQuote(plain!.commandId);
    expect(thread.getState().outgoing).toHaveLength(1);
    expect(server.sendsReceived()).toBe(1);
  });

  it('reacts and un-reacts, reading the message back with its count; a person reacting is mine, a peer is not', async () => {
    const { server, thread } = setup();
    server.peerSays('the far side bulges too');
    await thread.load();
    const [message] = thread.getState().messages;
    await thread.react(message!.messageId, 'heart', true);
    server.peerReacts(1, 'heart');
    await thread.refresh();
    expect(thread.getState().messages[0]).toMatchObject({
      reactions: [{ kind: 'heart', mine: true, people: [{ personId: me.personId }, { personId: peer.personId }] }],
    });
    await thread.react(message!.messageId, 'heart', false);
    expect(thread.getState().messages[0]).toMatchObject({ reactions: [{ kind: 'heart', mine: false }] });
    await thread.react(message!.messageId, 'heart', false);
    expect(server.reactionsOn(1)).toEqual([{ kind: 'heart', by: 'peer' }]);
  });

  it('asks for emoji reactions with every read, so they are there after opening, going back and catching up', async () => {
    const { server, thread } = setup();
    for (let index = 1; index <= 40; index++) server.peerSays(`m${String(index)}`);
    server.peerReacts(1, '🎉');
    server.peerReacts(40, ':party-parrot:');
    await thread.load();
    await thread.loadOlder();
    server.peerReacts(20, '👍🏽');
    await thread.refresh();
    const reacted = thread
      .getState()
      .messages.flatMap((message) =>
        message.status === 'available' && message.reactions !== undefined
          ? [[message.sequence, message.reactions.map(({ kind }) => kind)]]
          : [],
      );
    expect(reacted).toEqual([
      [1, ['🎉']],
      [20, ['👍🏽']],
      [40, [':party-parrot:']],
    ]);
  });

  it('reads again, and shows nothing wrong, when a reaction is refused', async () => {
    const { server, thread } = setup();
    server.peerSays('hello');
    await thread.load();
    server.failNext('/v1/social/conversations/react', 'unavailable');
    await thread.react(thread.getState().messages[0]!.messageId, 'spark', true);
    expect(server.reactionsOn(1)).toEqual([]);
    await vi.waitFor(() =>
      expect(server.requests.filter((request) => request.path.endsWith('/conversations/read'))).toHaveLength(2),
    );
  });

  it('shows the thread as unavailable, saying nothing more, when the server refuses the read', async () => {
    const { server, thread } = setup();
    server.failNext('/v1/social/conversations/read', 'unavailable');
    await thread.load();
    expect(thread.getState().phase).toBe('unavailable');
    expect(thread.getState().messages).toEqual([]);
  });

  it('fails the first load softly and recovers on the next try; later failures only mark it offline', async () => {
    const { server, thread } = setup();
    server.failNext('/v1/social/conversations/read', 'network');
    await thread.load();
    expect(thread.getState()).toMatchObject({ phase: 'failed', offline: true });
    await thread.load();
    expect(thread.getState().phase).toBe('ready');
    server.failNext('/v1/social/conversations/changes', 'network');
    await thread.refresh();
    expect(thread.getState()).toMatchObject({ phase: 'ready', offline: true });
    await thread.refresh();
    expect(thread.getState().offline).toBe(false);
  });

  it('learns that the other person left from the next catch-up, and keeps the history', async () => {
    const { server, thread } = setup();
    server.peerSays('goodbye');
    await thread.load();
    server.peerLeaves();
    await thread.refresh();
    expect(thread.getState()).toMatchObject({ ended: true, phase: 'ready' });
    expect(thread.getState().messages).toHaveLength(1);
  });

  it('marks the newest message read only while the thread is on screen', async () => {
    const { server, thread } = setup();
    server.peerSays('hi');
    await thread.load();
    const marks = () => server.requests.filter((request) => request.path.endsWith('/mark-read'));
    expect(marks()).toHaveLength(0);
    thread.setActive(true);
    await new Promise((resolve) => setTimeout(resolve));
    expect(marks()).toHaveLength(1);
    expect(marks()[0]?.body['throughSequence']).toBe(1);
    thread.setActive(true);
    await new Promise((resolve) => setTimeout(resolve));
    expect(marks()).toHaveLength(1);
  });

  it('mutes, and leaves into an unavailable thread', async () => {
    const { thread } = setup();
    await thread.load();
    expect(await thread.mute(true)).toBe(true);
    expect(thread.getState().muted).toBe(true);
    expect(await thread.leave()).toBe(true);
    expect(thread.getState().phase).toBe('unavailable');
  });

  it('drops everything quietly once its account scope has ended', async () => {
    const { server, thread } = setup();
    await thread.load();
    const before = thread.getState();
    server.scope.end();
    server.peerSays('late');
    await thread.refresh();
    await thread.send(text('late send'));
    expect(thread.getState()).toBe(before);
  });
});

describe('conversation thread after the other account is deleted', () => {
  it('rereads the thread when it ends, so the other person shows as "Deleted account"', async () => {
    const { server, thread } = setup();
    server.peerSays('goodbye');
    await thread.load();
    expect(thread.getState().peer).toEqual(peer);
    server.peerDeletes();
    await thread.refresh();
    expect(thread.getState()).toMatchObject({ ended: true, peer: { displayName: 'Deleted account' } });
    expect(thread.getState().messages).toHaveLength(1);
  });
});
