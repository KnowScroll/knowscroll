import { QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRIEND_TYPING_HINT_MS, PRESENCE_HEARTBEAT_MS, ROOM_TYPING_HINT_MS, socketEvents } from '@knowscroll/contracts';
import { ACCESS_QUERY_KEY, connectScopeSocket } from './account-scope-socket';
import { noticesKey } from './notices';
import { roomListKey } from './room';
import { id, visitServer } from './test-support/visit-fixture';

/** A labelled stand-in for the Socket.IO client: it records what the app says and lets a test connect it. */
const fake = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const sent: { event: string; args: unknown[] }[] = [];
  const socket = {
    connected: false,
    on(event: string, handler: (...args: unknown[]) => void) {
      handlers.set(event, handler);
      return socket;
    },
    emit(event: string, ...args: unknown[]) {
      sent.push({ event, args });
      return socket;
    },
    removeAllListeners() {
      handlers.clear();
    },
    close() {
      socket.connected = false;
    },
  };
  return { handlers, sent, socket };
});
vi.mock('socket.io-client', () => ({ io: () => fake.socket }));

const heartbeats = () => fake.sent.filter((entry) => entry.event === socketEvents.presenceHeartbeat);
const context = (visible?: () => boolean) => ({
  baseUrl: 'https://socket.fixture.test',
  bearerToken: () => undefined,
  onRevoked: () => undefined,
  onMismatch: () => undefined,
  ...(visible === undefined ? {} : { visible }),
});
function connect(visible?: () => boolean) {
  const server = visitServer();
  const connection = connectScopeSocket(server.scope, context(visible));
  fake.socket.connected = true;
  fake.handlers.get('connect')?.();
  return { server, connection };
}
beforeEach(() => {
  vi.useFakeTimers();
  fake.sent.length = 0;
  fake.handlers.clear();
  fake.socket.connected = false;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the scope socket’s heartbeat', () => {
  it('says the person is around when it connects and then every interval', () => {
    const { connection } = connect();
    expect(heartbeats()).toHaveLength(1);
    vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS * 3);
    expect(heartbeats()).toHaveLength(4);
    connection.close();
  });

  it('sends nothing while the app is not visible', () => {
    let visible = false;
    const { connection } = connect(() => visible);
    vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS * 2);
    expect(heartbeats()).toHaveLength(0);
    visible = true;
    vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS);
    expect(heartbeats()).toHaveLength(1);
    connection.close();
  });

  it('stops when the connection drops and when the scope’s socket is closed', () => {
    const { connection } = connect();
    fake.socket.connected = false;
    fake.handlers.get('disconnect')?.('transport close');
    vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS * 5);
    expect(heartbeats()).toHaveLength(1);
    fake.socket.connected = true;
    fake.handlers.get('connect')?.();
    expect(heartbeats()).toHaveLength(2);
    connection.close();
    vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS * 5);
    expect(heartbeats()).toHaveLength(2);
  });

  it('stops once the account scope has ended', () => {
    const { server, connection } = connect();
    server.scope.end();
    vi.advanceTimersByTime(PRESENCE_HEARTBEAT_MS * 3);
    expect(heartbeats()).toHaveLength(1);
    connection.close();
  });
});

describe('the scope socket and a room’s hints', () => {
  const roomOne = id(501);
  const roomTwo = id(502);
  const roomSubscriptions = () =>
    fake.sent.filter(
      (entry) =>
        entry.event === socketEvents.subscribeScope &&
        (entry.args[0] as { scope: { kind: string } }).scope.kind === 'room',
    );
  const hint = (roomId: string, revision: number) =>
    fake.handlers.get(socketEvents.scopeChanged)?.({
      scope: { kind: 'room', id: roomId },
      revision,
      eventId: id(900 + revision),
    });

  it('asks for a room only while a screen watches it, and asks again on a new connection', () => {
    const { connection } = connect();
    expect(roomSubscriptions()).toHaveLength(0);
    connection.watchRooms?.([roomOne]);
    expect(roomSubscriptions()).toHaveLength(1);
    connection.watchRooms?.([roomOne]);
    expect(roomSubscriptions()).toHaveLength(1);
    connection.watchRooms?.([]);
    expect(fake.sent.some((entry) => entry.event === socketEvents.unsubscribeScope)).toBe(true);
    connection.watchRooms?.([roomOne]);
    expect(roomSubscriptions()).toHaveLength(2);
    fake.handlers.get('connect')?.();
    expect(roomSubscriptions()).toHaveLength(3);
  });

  it('marks the room’s queries and the open discussions stale on a hint, coalesces a burst, and ignores a room nobody watches', () => {
    const { server, connection } = connect();
    const invalidate = vi.spyOn(server.scope.queryClient, 'invalidateQueries');
    connection.watchRooms?.([roomOne]);
    invalidate.mockClear();
    hint(roomOne, 1000);
    expect(invalidate.mock.calls.map((call) => call[0]?.queryKey)).toEqual([
      server.scope.queryKey('talk', 'room', roomOne),
      server.scope.queryKey('talk', 'room-discussion'),
    ]);
    // A burst inside the quiet window is answered by exactly one more refresh when it ends: a revision means
    // nothing to catch up from, so even a repeated or older one must not be skipped (a message right after another).
    invalidate.mockClear();
    hint(roomOne, 1000);
    hint(roomOne, 900);
    hint(roomOne, 1000);
    hint(roomTwo, 5000);
    expect(invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(invalidate).toHaveBeenCalledTimes(2);
    // Nothing more is owed once the window has passed, and a later hint refreshes at once again.
    vi.advanceTimersByTime(600);
    expect(invalidate).toHaveBeenCalledTimes(2);
    hint(roomOne, 1001);
    expect(invalidate).toHaveBeenCalledTimes(4);
    connection.close();
  });
});

describe('the scope socket’s typing hint (D-165)', () => {
  const typing = () => fake.sent.filter((entry) => entry.event === socketEvents.roomTyping);
  const room = '0199a000-0000-7000-8000-0000000000a1';
  const discussion = '0199a000-0000-7000-8000-0000000000a2';

  it('says only the room and the discussion, and at most once every interval however fast the person types', () => {
    const { connection } = connect();
    for (let key = 0; key < 20; key++) connection.noteTyping?.(room, discussion);
    expect(typing()).toHaveLength(1);
    expect(typing()[0]!.args[0]).toEqual({ roomId: room, discussionId: discussion });
    vi.advanceTimersByTime(ROOM_TYPING_HINT_MS - 1);
    connection.noteTyping?.(room, discussion);
    expect(typing()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    connection.noteTyping?.(room, discussion);
    expect(typing()).toHaveLength(2);
    connection.close();
  });

  it('sends nothing while the socket is not connected', () => {
    const { connection } = connect();
    fake.socket.connected = false;
    connection.noteTyping?.(room, discussion);
    expect(typing()).toHaveLength(0);
    connection.close();
  });
});

describe('the scope socket’s inbox hint', () => {
  it('reads the room list and the notices again, because both live under Talk’s key', () => {
    const { server, connection } = connect();
    const { scope } = server;
    scope.queryClient.setQueryData(roomListKey(scope), []);
    scope.queryClient.setQueryData(noticesKey(scope), []);
    fake.handlers.get(socketEvents.scopeChanged)?.({
      scope: { kind: 'inbox', id: scope.account.universeId },
      revision: 5,
      eventId: id(905),
    });
    expect(scope.queryClient.getQueryState(roomListKey(scope))?.isInvalidated).toBe(true);
    expect(scope.queryClient.getQueryState(noticesKey(scope))?.isInvalidated).toBe(true);
    connection.close();
  });
});

describe('the scope socket and what the account may use (#1132)', () => {
  it('reads it again at a resync and at a new connection, and not for a change of the universe, as each Save is', () => {
    const { server, connection } = connect();
    const { scope } = server;
    const [access, saved] = [scope.queryKey(...ACCESS_QUERY_KEY), scope.queryKey('saved')];
    const fresh = () => [access, saved].forEach((key) => scope.queryClient.setQueryData(key, 'read'));
    const old = () => [access, saved].map((key) => scope.queryClient.getQueryState(key)?.isInvalidated);

    fresh();
    fake.handlers.get(socketEvents.scopeChanged)?.({
      scope: { kind: 'universe', id: scope.account.universeId },
      revision: 5,
      eventId: id(906),
    });
    expect(old()).toEqual([false, true]);

    fresh();
    fake.handlers.get(socketEvents.scopeResync)?.();
    expect(old()).toEqual([true, true]);

    fresh();
    const subscribed = fake.sent.find(({ event }) => event === socketEvents.subscribeScope);
    expect(subscribed?.args[0]).toMatchObject({ scope: { kind: 'universe' } });
    (subscribed?.args[1] as (ack: object) => void)({ ok: true, revision: 5 });
    expect(old()).toEqual([true, true]);
    connection.close();
  });

  it('reads it again at a resync also while the first answer is on its way, which may be from before the change', async () => {
    const { server, connection } = connect();
    const { scope } = server;
    const answers: ((value: string) => void)[] = [];
    const access = new QueryObserver(scope.queryClient, {
      queryKey: scope.queryKey(...ACCESS_QUERY_KEY),
      queryFn: () => new Promise<string>((resolve) => answers.push(resolve)),
    });
    const stop = access.subscribe(() => undefined);
    expect(answers).toHaveLength(1);

    fake.handlers.get(socketEvents.scopeResync)?.();
    answers[0]!('before the change');
    await vi.advanceTimersByTimeAsync(0);
    expect(answers).toHaveLength(2);
    answers[1]!('after it');
    await vi.advanceTimersByTimeAsync(0);
    expect(access.getCurrentResult().data).toBe('after it');
    stop();
    connection.close();
  });

  it('shows the first answer although the connection comes back again and again meanwhile, and reads once more after it', async () => {
    const { server, connection } = connect();
    const { scope } = server;
    const answers: ((value: string) => void)[] = [];
    const access = new QueryObserver(scope.queryClient, {
      queryKey: scope.queryKey(...ACCESS_QUERY_KEY),
      // As the app does: a read that is ended gives no answer.
      queryFn: ({ signal }) =>
        new Promise<string>((resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('ended')));
          answers.push(resolve);
        }),
    });
    const stop = access.subscribe(() => undefined);
    for (let n = 0; n < 4; n++) {
      fake.sent.length = 0;
      fake.handlers.get('connect')?.();
      const subscribed = fake.sent.find(({ event }) => event === socketEvents.subscribeScope);
      (subscribed?.args[1] as (ack: object) => void)({ ok: true, revision: n });
      await vi.advanceTimersByTimeAsync(3000);
    }
    answers[0]!('first');
    await vi.advanceTimersByTimeAsync(0);
    expect(access.getCurrentResult().data).toBe('first');
    expect(answers).toHaveLength(2);
    answers[1]!('second');
    await vi.advanceTimersByTimeAsync(0);
    expect(access.getCurrentResult().data).toBe('second');
    expect(answers).toHaveLength(2);
    stop();
    connection.close();
  });
});

describe('typing in a direct conversation (D-507)', () => {
  const said = () => fake.sent.filter((entry) => entry.event === socketEvents.conversationTyping);
  const conversation = { conversationId: id(60), membershipId: id(61), membershipRevision: 1 };
  const second = { conversationId: id(62), membershipId: id(63), membershipRevision: 1 };
  const hear = (signal: unknown) => fake.handlers.get(socketEvents.friendTyping)?.(signal);

  it('says which conversation and nothing of the words, at most once every few seconds', () => {
    const { connection } = connect();
    for (let key = 0; key < 20; key++) connection.noteWriting?.(conversation);
    expect(said().map((entry) => entry.args[0])).toEqual([{ conversation }]);
    vi.advanceTimersByTime(FRIEND_TYPING_HINT_MS - 1);
    // The server counts per connection, so another conversation waits its turn as well.
    connection.noteWriting?.(second);
    expect(said()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    connection.noteWriting?.(second);
    expect(said().map((entry) => entry.args[0])).toEqual([{ conversation }, { conversation: second }]);
    connection.close();
  });

  it('sends nothing while the socket is not connected, and nothing to be sent later', () => {
    const { connection } = connect();
    fake.socket.connected = false;
    connection.noteWriting?.(conversation);
    expect(said()).toHaveLength(0);
    fake.socket.connected = true;
    fake.handlers.get('connect')?.();
    expect(said()).toHaveLength(0);
    connection.close();
  });

  it('keeps who is writing for the scope, and takes nothing else for a signal', () => {
    const { server, connection } = connect();
    hear({ conversationId: 'not-an-id' });
    hear({ conversationId: conversation.conversationId, text: 'hello' });
    hear(undefined);
    expect(server.scope.friendTyping.signalOf(conversation.conversationId)).toBeUndefined();
    hear({ conversationId: conversation.conversationId });
    expect(server.scope.friendTyping.signalOf(conversation.conversationId)).toBeDefined();
    expect(server.scope.friendTyping.signalOf(second.conversationId)).toBeUndefined();
    connection.close();
  });

  it('forgets it when the connection goes, and when the scope ends', () => {
    const { server, connection } = connect();
    hear({ conversationId: conversation.conversationId });
    fake.handlers.get('disconnect')?.('transport close');
    expect(server.scope.friendTyping.signalOf(conversation.conversationId)).toBeUndefined();
    hear({ conversationId: conversation.conversationId });
    server.scope.end();
    expect(server.scope.friendTyping.signalOf(conversation.conversationId)).toBeUndefined();
    hear({ conversationId: conversation.conversationId });
    expect(server.scope.friendTyping.signalOf(conversation.conversationId)).toBeUndefined();
    connection.close();
  });
});
