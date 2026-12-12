import { ORPCError } from '@orpc/client';
import { describe, expect, it } from 'vitest';
import { problemDetails, type RoomMessage } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { createRoomDiscussion, mergeRoomMessages } from './room-discussion';

const id = (n: number) => `0199c000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const roomId = id(1);
const discussionId = id(2);
const room = {
  roomId,
  name: 'Machine learning room',
  description: 'How computers learn.',
  topic: { kind: 'system' as const, id: 'machine-learning', label: 'Machine learning' },
  kind: 'library' as const,
  joinRule: 'open' as const,
  status: 'open' as const,
};
const asha = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha fixture' };
const cursor = (n: number) => `krc1_${'A'.repeat(25)}${String(n)}`;

const text = (sequence: number, value: string): RoomMessage => ({
  messageId: id(100 + sequence),
  sequence,
  status: 'available',
  author: asha,
  recordedAt: '2026-10-24T08:00:00.000Z',
  body: { kind: 'text', text: value },
});
const removed = (sequence: number): RoomMessage => ({ messageId: id(100 + sequence), sequence, status: 'removed' });
const gone = (sequence: number): RoomMessage => ({ messageId: id(100 + sequence), sequence, status: 'unavailable' });

const inhabitants = (ask: 'available' | 'preparing' | 'resting') =>
  (['explainer', 'skeptic'] as const).map((role, index) => ({
    residentId: `r${String(index + 1)}`,
    role,
    name: role === 'explainer' ? 'Nova' : 'Halley',
    colour: role === 'explainer' ? ('sun' as const) : ('lilac' as const),
    label: role === 'explainer' ? 'AI · Explainer' : 'AI · Skeptic',
    blurb: 'x',
    ask,
  }));

function readyView(messages: RoomMessage[], extra: Record<string, unknown> = {}) {
  return {
    status: 'ready',
    room,
    role: 'member',
    you: asha,
    discussion: { discussionId, title: 'Where should it run?', pinned: false },
    canPost: true,
    inhabitants: inhabitants('available'),
    latestMessageSequence: messages.at(-1)?.sequence ?? 0,
    messages,
    limit: 30,
    history: { kind: 'end' },
    catchUpCursor: cursor(messages.length),
    ...extra,
  };
}

const rejected = (code: 'SHARING_UNAVAILABLE' | 'TOO_MANY_REQUESTS') =>
  new ORPCError(code, { status: 429, data: problemDetails(code) });

type Api = Record<string, (input: never) => Promise<unknown>>;
function scopeOf(rooms: Api): AccountScope & { calls: { name: string; input: unknown }[] } {
  const calls: { name: string; input: unknown }[] = [];
  const wrapped = Object.fromEntries(
    Object.entries(rooms).map(([name, handler]) => [
      name,
      (input: never) => {
        calls.push({ name, input });
        return handler(input);
      },
    ]),
  );
  return { active: true, api: { rooms: wrapped }, calls } as unknown as AccountScope & {
    calls: { name: string; input: unknown }[];
  };
}
let counter = 1000;
const newId = () => id(counter++);

describe('merging room messages', () => {
  it('lets a moderator’s hide and restore reach the screen, but never brings back a deleted account’s words', () => {
    const base = [text(1, 'one'), text(2, 'two')];
    expect(mergeRoomMessages(base, [removed(2)]).map((message) => message.status)).toEqual(['available', 'removed']);
    expect(mergeRoomMessages([text(1, 'one'), removed(2)], [text(2, 'two')]).map((message) => message.status)).toEqual([
      'available',
      'available',
    ]);
    expect(mergeRoomMessages([gone(1)], [text(1, 'one')])[0]?.status).toBe('unavailable');
    expect(mergeRoomMessages([text(2, 'b'), text(1, 'a')], []).map((message) => message.sequence)).toEqual([1, 2]);
  });
});

describe('a room discussion on the client', () => {
  it('reads the discussion and settles a sent bubble when its message arrives', async () => {
    const stored: RoomMessage[] = [];
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView(stored)),
      send: (input: { body: { text: string } }) => {
        stored.push(text(stored.length + 1, input.body.text));
        return Promise.resolve({ messageSequence: stored.length, replayed: false });
      },
      changes: () =>
        Promise.resolve({
          status: 'ready',
          changes: stored.map((message) => ({ changeSequence: message.sequence, message })),
          continuation: { kind: 'caught_up', cursor: cursor(stored.length) },
        }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(controller.getState()).toMatchObject({ phase: 'ready', messages: [] });
    await controller.send({ kind: 'text', text: 'hello room' });
    expect(controller.getState().messages).toHaveLength(1);
    expect(controller.getState().outgoing).toEqual([]);
  });

  it('keeps a failed send as one bubble and retries it with the same command', async () => {
    let attempts = 0;
    const stored: RoomMessage[] = [];
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView(stored)),
      send: (input: { body: { text: string } }) => {
        attempts += 1;
        if (attempts === 1) return Promise.reject(new TypeError('network'));
        stored.push(text(1, input.body.text));
        return Promise.resolve({ messageSequence: 1, replayed: false });
      },
      changes: () =>
        Promise.resolve({
          status: 'ready',
          changes: stored.map((message) => ({ changeSequence: message.sequence, message })),
          continuation: { kind: 'caught_up', cursor: cursor(stored.length) },
        }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    await controller.send({ kind: 'text', text: 'again' });
    const [bubble] = controller.getState().outgoing;
    expect(bubble).toMatchObject({ status: 'unconfirmed' });
    await controller.retry(bubble!.commandId);
    expect(controller.getState().outgoing).toEqual([]);
    const sends = scope.calls
      .filter((call) => call.name === 'send')
      .map((call) => (call.input as { commandId: string }).commandId);
    expect(sends[0]).toBe(sends[1]);
  });

  it('reads real preparing and refused state after sending an addressed message, without a second ask path', async () => {
    const stored: RoomMessage[] = [];
    let preparing = false;
    let declined = false;
    const scope = scopeOf({
      readDiscussion: () =>
        Promise.resolve(
          readyView(stored, {
            inhabitants: inhabitants(preparing ? 'preparing' : 'available'),
            ...(declined ? { yourAsk: { residentId: 'r1', outcome: 'could_not_answer' } } : {}),
          }),
        ),
      send: (input: { body: { text: string } }) => {
        stored.push(text(1, input.body.text));
        preparing = true;
        return Promise.resolve({ messageSequence: 1, replayed: false });
      },
      changes: () =>
        Promise.resolve({
          status: 'ready',
          changes: stored.map((message) => ({ changeSequence: message.sequence, message })),
          continuation: { kind: 'caught_up', cursor: cursor(stored.length) },
        }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    await controller.send({ kind: 'text', text: '@Nova how are you' });
    expect(controller.getState().view?.inhabitants[0]?.ask).toBe('preparing');
    expect(scope.calls.filter((call) => call.name === 'send')).toHaveLength(1);
    expect(scope.calls.filter((call) => call.name === 'askInhabitant')).toHaveLength(0);
    preparing = false;
    declined = true;
    await controller.refresh();
    expect(controller.getState().view?.yourAsk?.outcome).toBe('could_not_answer');
  });

  it.each(['send', 'preparing'] as const)(
    'does not skip moderation of older loaded messages when refreshing %s feedback',
    async (kind) => {
      let reads = 0;
      const scope = scopeOf({
        readDiscussion: () => {
          reads++;
          return Promise.resolve(
            reads === 1
              ? readyView([text(1, 'old words'), text(2, 'newer')], {
                  inhabitants: inhabitants(kind === 'preparing' ? 'preparing' : 'available'),
                })
              : { ...readyView([text(2, 'newer'), text(3, '@Nova hello')]), catchUpCursor: cursor(4) },
          );
        },
        send: () => Promise.resolve({ messageSequence: 3, replayed: false }),
        changes: (input: { cursor: string }) => {
          expect(input.cursor).toBe(cursor(2));
          return Promise.resolve({
            status: 'ready',
            changes: [
              { changeSequence: 3, message: text(3, '@Nova hello') },
              { changeSequence: 4, message: removed(1) },
            ],
            continuation: { kind: 'caught_up', cursor: cursor(4) },
          });
        },
      });
      const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
      await controller.load();
      if (kind === 'send') await controller.send({ kind: 'text', text: '@Nova hello' });
      else await controller.refresh();
      expect(controller.getState().messages[0]?.status).toBe('removed');
    },
  );

  it('reads the discussion again while an inhabitant is preparing, so its reply and the end of the wait show', async () => {
    let preparing = true;
    const scope = scopeOf({
      readDiscussion: () =>
        Promise.resolve(readyView([], { inhabitants: inhabitants(preparing ? 'preparing' : 'available') })),
      changes: () =>
        Promise.resolve({ status: 'ready', changes: [], continuation: { kind: 'caught_up', cursor: cursor(0) } }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    preparing = false;
    await controller.refresh();
    expect(controller.getState().view?.inhabitants.map((entry) => entry.ask)).toEqual(['available', 'available']);
    const reads = scope.calls.filter((call) => call.name === 'readDiscussion').length;
    await controller.refresh();
    expect(scope.calls.filter((call) => call.name === 'readDiscussion')).toHaveLength(reads);
  });

  it('points an ask at a message, sends the kind and not the resident, and tells a rested resident from an unavailable one', async () => {
    let answer: () => Promise<unknown> = () => Promise.resolve({ residentId: 'r2', kind: 'challenge' });
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'More traffic means a bigger bill')])),
      askInhabitant: () => answer(),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(await controller.askAbout('challenge', id(101))).toBe('asked');
    expect(scope.calls.find((call) => call.name === 'askInhabitant')?.input).toMatchObject({
      about: { kind: 'challenge', messageId: id(101) },
    });
    expect(scope.calls.find((call) => call.name === 'askInhabitant')?.input).not.toHaveProperty('residentId');
    answer = () => Promise.reject(rejected('TOO_MANY_REQUESTS'));
    expect(await controller.askAbout('other_side', id(101))).toBe('resting');
    answer = () => Promise.reject(rejected('SHARING_UNAVAILABLE'));
    expect(await controller.askAbout('about', id(101))).toBe('unavailable');
  });

  it('asks for a Reel of a Scroll card, reads the discussion again so the card shows how it stands, and says what the ask came to', async () => {
    const queued = (replayed = false) => ({
      version: 'rooms.v1',
      operation: 'room.reel-request',
      result: 'queued',
      ahead: 1,
      replayed,
    });
    let answer: () => Promise<unknown> = () => Promise.resolve(queued());
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'a Scroll')])),
      changes: () =>
        Promise.resolve({ status: 'ready', changes: [], continuation: { kind: 'caught_up', cursor: cursor(1) } }),
      requestReel: () => answer(),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    const reads = scope.calls.filter((call) => call.name === 'readDiscussion').length;
    expect(await controller.requestReel(id(101))).toEqual({ kind: 'queued', ahead: 1 });
    expect(scope.calls.find((call) => call.name === 'requestReel')?.input).toMatchObject({
      version: 'rooms.v1',
      roomId,
      discussionId,
      messageId: id(101),
    });
    expect(scope.calls.filter((call) => call.name === 'readDiscussion')).toHaveLength(reads + 1);
    expect(controller.getState().reelAsk).toEqual({ messageId: id(101), outcome: { kind: 'queued', ahead: 1 } });
    answer = () => Promise.resolve({ ...queued(), result: 'posted' });
    expect(await controller.requestReel(id(101))).toEqual({ kind: 'posted' });
    answer = () => Promise.resolve({ ...queued(), result: 'already_there' });
    expect(await controller.requestReel(id(101))).toEqual({ kind: 'already_there' });
  });

  it('hands back the limit a refused Reel ask met, and reads nothing again because nothing changed', async () => {
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'a Scroll')])),
      requestReel: () =>
        Promise.resolve({
          version: 'rooms.v1',
          operation: 'room.reel-request',
          result: 'refused',
          reason: 'room_limit',
          limit: 3,
        }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    const reads = scope.calls.filter((call) => call.name === 'readDiscussion').length;
    expect(await controller.requestReel(id(101))).toEqual({ kind: 'refused', reason: 'room_limit', limit: 3 });
    expect(scope.calls.filter((call) => call.name === 'readDiscussion')).toHaveLength(reads);
    expect(controller.getState().reelAsk).toEqual({
      messageId: id(101),
      outcome: { kind: 'refused', reason: 'room_limit', limit: 3 },
    });
  });

  it('shows a Reel ask as in flight, keeps its command when the answer never came, and tells an unavailable Scroll from a failed try', async () => {
    let release: (value: unknown) => void = () => undefined;
    let answer: () => Promise<unknown> = () => new Promise((resolve) => (release = resolve));
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'a Scroll')])),
      changes: () =>
        Promise.resolve({ status: 'ready', changes: [], continuation: { kind: 'caught_up', cursor: cursor(1) } }),
      requestReel: () => answer(),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    const pending = controller.requestReel(id(101));
    expect(controller.getState().reelAsk).toEqual({ messageId: id(101), outcome: 'asking' });
    release(Promise.reject(new TypeError('network')));
    expect(await pending).toEqual({ kind: 'failed' });
    answer = () => Promise.reject(new TypeError('network'));
    await controller.requestReel(id(101));
    const commands = scope.calls
      .filter((call) => call.name === 'requestReel')
      .map((call) => (call.input as { commandId: string }).commandId);
    expect(new Set(commands).size).toBe(1);
    answer = () => Promise.reject(rejected('SHARING_UNAVAILABLE'));
    expect(await controller.requestReel(id(101))).toEqual({ kind: 'unavailable' });
    answer = () => Promise.resolve({ version: 'rooms.v1', operation: 'room.reel-request', result: 'posted' });
    await controller.requestReel(id(101));
    const last = scope.calls.filter((call) => call.name === 'requestReel').at(-1)?.input as { commandId: string };
    expect(last.commandId).not.toBe(commands[0]);
  });

  it('reads the discussion again while a Reel is queued or being made, since the card changes without a new message', async () => {
    let stage: 'queued' | 'making' | 'can_ask' = 'queued';
    const scrollCard = (): RoomMessage => ({
      ...(text(1, 'x') as Extract<RoomMessage, { status: 'available' }>),
      body: {
        kind: 'content',
        content: {
          status: 'available',
          target: { assetId: id(300), assetRevision: 1 },
          metadata: { kind: 'scroll', title: 'A Scroll', summary: '', language: 'en' },
        },
      },
      reel:
        stage === 'queued'
          ? { state: 'queued', ahead: 2 }
          : stage === 'making'
            ? { state: 'making' }
            : { state: 'can_ask' },
    });
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([scrollCard()])),
      changes: () =>
        Promise.resolve({ status: 'ready', changes: [], continuation: { kind: 'caught_up', cursor: cursor(1) } }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    stage = 'making';
    await controller.refresh();
    const card = controller.getState().messages[0];
    expect(card?.status === 'available' ? card.reel : undefined).toEqual({ state: 'making' });
    // Nothing live is on screen any more: a refresh is only a catch-up again.
    stage = 'can_ask';
    await controller.refresh();
    await controller.refresh();
    const reads = scope.calls.filter((call) => call.name === 'readDiscussion').length;
    await controller.refresh();
    expect(scope.calls.filter((call) => call.name === 'readDiscussion')).toHaveLength(reads);
  });

  it('keeps the same command for a pointed ask whose outcome is unknown, so a retry never asks twice', async () => {
    let fail = true;
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'words')])),
      askInhabitant: () => (fail ? Promise.reject(new TypeError('network')) : Promise.resolve({})),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(await controller.askAbout('challenge', id(101))).toBe('failed');
    fail = false;
    expect(await controller.askAbout('challenge', id(101))).toBe('asked');
    const commands = scope.calls
      .filter((call) => call.name === 'askInhabitant')
      .map((call) => (call.input as { commandId: string }).commandId);
    expect(commands[0]).toBe(commands[1]);
  });

  it('marks a message Useful and takes the mark back, showing it at once because a mark gives the message no new number', async () => {
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'a reply worth keeping')])),
      markUseful: () => Promise.resolve({}),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(await controller.markUseful(id(101), true)).toBe(true);
    expect(controller.getState().messages[0]).toMatchObject({ usefulByYou: true });
    expect(scope.calls.find((call) => call.name === 'markUseful')?.input).toMatchObject({
      messageId: id(101),
      useful: true,
    });
    expect(await controller.markUseful(id(101), false)).toBe(true);
    expect(controller.getState().messages[0]).not.toHaveProperty('usefulByYou');
  });

  it('reads the discussion again when a mark earned the room a star, so the answer carries it', async () => {
    let starred = false;
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'an answer')])),
      markUseful: () => Promise.resolve(starred ? { star: true } : {}),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(await controller.markUseful(id(101), true)).toBe(true);
    expect(scope.calls.filter((call) => call.name === 'readDiscussion')).toHaveLength(1);
    starred = true;
    expect(await controller.markUseful(id(101), true)).toBe(true);
    expect(scope.calls.filter((call) => call.name === 'readDiscussion')).toHaveLength(2);
  });

  it('votes on a debate and reads the discussion again for the tally', async () => {
    let voted = false;
    const debate = () => ({
      sides: [{ text: 'Dark matter' }, { text: 'Modified gravity' }],
      closesAt: '2026-10-31T08:00:00.000Z',
      state: 'open',
      ...(voted ? { yourVote: 'a' } : {}),
    });
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([], { debate: debate() })),
      voteDebate: () => {
        voted = true;
        return Promise.resolve({});
      },
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(controller.getState().view?.debate).not.toHaveProperty('yourVote');
    expect(await controller.voteDebate('a')).toBe(true);
    expect(scope.calls.find((call) => call.name === 'voteDebate')?.input).toMatchObject({ discussionId, side: 'a' });
    expect(controller.getState().view?.debate).toMatchObject({ yourVote: 'a' });
  });

  it('leaves a message as it was when the server refuses the mark', async () => {
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'my own words')])),
      markUseful: () => Promise.reject(rejected('SHARING_UNAVAILABLE')),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(await controller.markUseful(id(101), true)).toBe(false);
    expect(controller.getState().messages[0]).not.toHaveProperty('usefulByYou');
  });

  it('sends a reply with the id of the message it answers, and a retry sends the same reply again', async () => {
    let attempts = 0;
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'the question')])),
      send: () => {
        attempts += 1;
        if (attempts === 1) return Promise.reject(new TypeError('network'));
        return Promise.resolve({ messageSequence: 2, replayed: false });
      },
      changes: () =>
        Promise.resolve({ status: 'ready', changes: [], continuation: { kind: 'caught_up', cursor: cursor(2) } }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    await controller.send({ kind: 'text', text: 'my answer' }, id(101));
    const [bubble] = controller.getState().outgoing;
    expect(bubble).toMatchObject({ status: 'unconfirmed', replyTo: id(101) });
    await controller.retry(bubble!.commandId);
    const sends = scope.calls.filter((call) => call.name === 'send').map((call) => call.input);
    expect(sends).toHaveLength(2);
    expect(sends[0]).toMatchObject({ replyTo: id(101), body: { text: 'my answer' } });
    expect(sends[1]).toMatchObject({ replyTo: id(101), commandId: bubble!.commandId });
    // A message that answers nothing carries no reply field at all.
    await controller.send({ kind: 'text', text: 'hello' });
    expect(scope.calls.filter((call) => call.name === 'send').at(-1)?.input).not.toHaveProperty('replyTo');
  });

  it('shows a reaction at once, sends the wanted state, and lets the server’s copy replace it', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const withServerReaction = {
      ...text(1, 'worth a spark'),
      reactions: [
        { kind: 'spark' as const, mine: true, people: [asha, { ...asha, personId: id(11), displayName: 'Ravi' }] },
      ],
    } as RoomMessage;
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([text(1, 'worth a spark')])),
      react: async () => {
        await gate;
        return { changed: true };
      },
      changes: () =>
        Promise.resolve({
          status: 'ready',
          changes: [{ changeSequence: 2, message: withServerReaction }],
          continuation: { kind: 'caught_up', cursor: cursor(2) },
        }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    const pending = controller.react(id(101), 'spark', true);
    // Before the server has answered, the reader's own spark is already on the message.
    expect(controller.getState().messages[0]).toMatchObject({
      reactions: [{ kind: 'spark', mine: true, people: [{ personId: asha.personId }] }],
    });
    release();
    expect(await pending).toBe(true);
    expect(scope.calls.find((call) => call.name === 'react')?.input).toMatchObject({
      roomId,
      discussionId,
      messageId: id(101),
      kind: 'spark',
      present: true,
    });
    // The catch-up carried the real picture, with the second person on it.
    const [message] = controller.getState().messages;
    expect(message?.status === 'available' ? message.reactions?.[0]?.people : []).toHaveLength(2);
  });

  it('takes a reaction back at once and puts the message as it was when the server refuses', async () => {
    const reacted = {
      ...text(1, 'a thought'),
      reactions: [{ kind: 'ha' as const, mine: true, people: [asha] }],
    } as RoomMessage;
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView([reacted])),
      react: () => Promise.reject(rejected('SHARING_UNAVAILABLE')),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(await controller.react(id(101), 'ha', false)).toBe(false);
    // The refusal sent the reader back to a fresh read, which still holds the reaction.
    expect(controller.getState().messages[0]).toMatchObject({ reactions: [{ kind: 'ha', mine: true }] });
  });

  it('shows the discussion as unavailable when the server refuses a read without saying why', async () => {
    const scope = scopeOf({ readDiscussion: () => Promise.reject(rejected('SHARING_UNAVAILABLE')) });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(controller.getState().phase).toBe('unavailable');
  });

  it('applies a moderator’s hide to the catch-up and returns whether it was accepted', async () => {
    const stored = [text(1, 'fine'), text(2, 'not fine')];
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView(stored)),
      hideMessage: () => {
        stored[1] = removed(2);
        return Promise.resolve({ hidden: true });
      },
      changes: () =>
        Promise.resolve({
          status: 'ready',
          changes: [{ changeSequence: 3, message: stored[1] }],
          continuation: { kind: 'caught_up', cursor: cursor(3) },
        }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(await controller.hide(stored[1]!.messageId, true)).toBe(true);
    expect(controller.getState().messages.map((message) => message.status)).toEqual(['available', 'removed']);
  });

  it('reads the discussion again after a moderator’s hide and restore, so the header follows the message', async () => {
    const stored = [text(1, 'a post about tides'), text(2, 'a reply')];
    let title = 'Tides are only about the Moon';
    const scope = scopeOf({
      readDiscussion: () => Promise.resolve(readyView(stored, { discussion: { discussionId, title, pinned: false } })),
      hideMessage: (input: { hidden: boolean }) => {
        stored[0] = input.hidden ? removed(1) : text(1, 'a post about tides');
        title = input.hidden ? 'A removed post' : 'Tides are only about the Moon';
        return Promise.resolve({ hidden: input.hidden });
      },
      changes: () =>
        Promise.resolve({
          status: 'ready',
          changes: [{ changeSequence: 3, message: stored[0] }],
          continuation: { kind: 'caught_up', cursor: cursor(3) },
        }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    expect(controller.getState().view?.discussion.title).toBe('Tides are only about the Moon');
    expect(await controller.hide(stored[0]!.messageId, true)).toBe(true);
    expect(controller.getState().view?.discussion.title).toBe('A removed post');
    expect(controller.getState().messages.map((message) => message.status)).toEqual(['removed', 'available']);
    expect(await controller.hide(stored[0]!.messageId, false)).toBe(true);
    expect(controller.getState().view?.discussion.title).toBe('Tides are only about the Moon');
    expect(controller.getState().messages.map((message) => message.status)).toEqual(['available', 'available']);
  });

  it('takes a fresh snapshot after a block or unblock: it replaces what was loaded, older pages too', async () => {
    const blocked = (sequence: number): RoomMessage => ({ messageId: id(100 + sequence), sequence, status: 'blocked' });
    let current: RoomMessage[] = [text(31, 'newest'), text(32, 'newer')];
    const older = [text(1, 'oldest'), text(2, 'older')];
    const scope = scopeOf({
      readDiscussion: () =>
        Promise.resolve(readyView(current, { history: { kind: 'more', cursor: 'krh1_x'.padEnd(30, 'x') } })),
      history: () =>
        Promise.resolve({
          status: 'ready',
          messages: older,
          continuation: { kind: 'end' },
        }),
      changes: () =>
        Promise.resolve({ status: 'ready', changes: [], continuation: { kind: 'caught_up', cursor: cursor(1) } }),
    });
    const controller = createRoomDiscussion({ scope, roomId, discussionId, newId });
    await controller.load();
    await controller.loadOlder();
    expect(controller.getState().messages.map((message) => message.sequence)).toEqual([1, 2, 31, 32]);

    // Ravi was blocked: nothing about it is a change to catch up on, so a catch-up shows no difference...
    current = [blocked(31), text(32, 'newer')];
    await controller.refresh();
    expect(controller.getState().messages.map((message) => message.status)).toEqual([
      'available',
      'available',
      'available',
      'available',
    ]);
    // ...and a fresh snapshot does, and starts the older pages again.
    await controller.resnapshot();
    expect(controller.getState().messages.map((message) => [message.sequence, message.status])).toEqual([
      [31, 'blocked'],
      [32, 'available'],
    ]);
    expect(controller.getState().hasOlder).toBe(true);
    // Unblocking restores the words the same way.
    current = [text(31, 'newest'), text(32, 'newer')];
    await controller.resnapshot();
    expect(controller.getState().messages.map((message) => message.status)).toEqual(['available', 'available']);
  });
});
