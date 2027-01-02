import { hashKey } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  FRIEND_TYPING_HINT_MS,
  FriendTypingSchema,
  PRESENCE_HEARTBEAT_MS,
  ROOM_TYPING_HINT_MS,
  SOCKET_PATH,
  ScopeChangedHintSchema,
  socketEvents,
  type ScopeRef,
} from '@knowscroll/contracts';
import type { AccountScope, ScopeConnection } from './account-scope';

/** What the socket needs from the scope manager besides the scope. */
export interface SocketContext {
  readonly baseUrl: string;
  /** The scope's own native bearer token, or `undefined` on the web (the same-origin cookie authenticates). */
  readonly bearerToken: () => string | undefined;
  /** The server dropped this account's sockets (sign-out or revocation): recheck the session. */
  readonly onRevoked: () => void;
  /** The server refused the handshake as made for another scope (`SCOPE_MISMATCH`): reread the session. */
  readonly onMismatch: () => void;
  /**
   * Whether the app is open and visible right now. Heartbeats go only while it is, so a closed tab or
   * a backgrounded app stops looking "Online" within a minute. Omitted means always visible.
   */
  readonly visible?: () => boolean;
}

/** How long after a room refresh further hints for it are held and then answered by one more refresh. */
const ROOM_HINT_QUIET_MS = 300;

/** The query-key prefix under which Talk's queries live; an inbox hint refreshes only these. */
export const TALK_QUERY_KEY = 'talk';

/** The key of what the account may use. It is no part of the universe, so a change of the universe does not make it old. */
export const ACCESS_QUERY_KEY = ['account', 'access'] as const;

/**
 * The account scope's hint socket (blueprint §4, §18): Socket.IO on the API origin, subscribed to
 * the scope's own universe and its inbox (both named by the person's own universe ID). Hints carry
 * no data: a `scope_changed` above what the scope has seen for that scope kind, or a `scope_resync`,
 * marks queries stale so they refetch through authorised HTTP reads. A universe hint refreshes
 * every query of the scope but what the account may use (`ACCESS_QUERY_KEY`), which a resync and a new connection do; an inbox
 * hint only Talk's (`TALK_QUERY_KEY`). "io server disconnect"
 * means the server dropped the account's sockets: the manager rechecks the session; a handshake
 * refused as `SCOPE_MISMATCH` (another account or epoch is now this device's) makes it reread the
 * session. Closing it (the scope's first step when it ends) removes every handler first, so no hint
 * of an ended scope reaches anything.
 *
 * A room is subscribed only while a screen watches it (`AccountScope.watchRoom`): its hint marks that room's
 * queries and every open room discussion stale, so a message or a face appearing is read within seconds without
 * waiting for the slow poll.
 *
 * It also carries two more things the client says: `room_typing` while a member types in a room, which only holds back an AI
 * turn and is never shown or stored (D-165), and `conversation_typing` while the person writes in a direct conversation,
 * which the other person may see (D-507). The same signal from a friend, `friend_typing`, goes to the scope's
 * `friendTyping`: it is the one thing that arrives here and is shown, and it refreshes nothing. And it says "I'm around" every `PRESENCE_HEARTBEAT_MS` while connected and visible. The server
 * stores that only for a person who chose to show availability, and answers the same either way, so the
 * socket never learns the choice. A beat is not consumption evidence.
 */
export function connectScopeSocket(scope: AccountScope, context: SocketContext): ScopeConnection {
  const token = context.bearerToken();
  // The handshake names the scope it opens for (review M1), as every HTTP request does.
  const socket = io(context.baseUrl, {
    path: SOCKET_PATH,
    transports: ['websocket'],
    auth: token === undefined ? { scope: scope.id } : { scope: scope.id, token },
  });
  const highest: Record<Exclude<ScopeRef['kind'], 'room'>, number> = { universe: -1, inbox: -1 };
  /** Rooms whose last refresh is still inside the quiet window: a hint meanwhile asks for one more refresh after it. */
  const cooling = new Map<string, { again: boolean; timer: ReturnType<typeof setTimeout> }>();
  const desiredRooms = new Set<string>();
  const subscribedRooms = new Set<string>();
  const refreshRoom = (roomId: string) => {
    if (!scope.active) return;
    void scope.queryClient.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY, 'room', roomId) });
    void scope.queryClient.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY, 'room-discussion') });
  };
  /**
   * A room hint carries nothing to catch up from (its revision is a time, not a position), so a burst of them is
   * coalesced rather than deduplicated: the first refreshes at once, any others inside `ROOM_HINT_QUIET_MS` ask for
   * exactly one more when it ends. A message sent right after another is therefore never skipped.
   */
  const onRoomHint = (roomId: string) => {
    const waiting = cooling.get(roomId);
    if (waiting !== undefined) {
      waiting.again = true;
      return;
    }
    refreshRoom(roomId);
    const entry = {
      again: false,
      timer: setTimeout(() => {
        cooling.delete(roomId);
        if (entry.again) onRoomHint(roomId);
      }, ROOM_HINT_QUIET_MS),
    };
    cooling.set(roomId, entry);
  };
  const forgetCooling = (roomId: string) => {
    const entry = cooling.get(roomId);
    if (entry !== undefined) clearTimeout(entry.timer);
    cooling.delete(roomId);
  };
  /** Brings the server's subscriptions in line with the rooms screens are watching. */
  const syncRooms = () => {
    if (!socket.connected) return;
    for (const roomId of subscribedRooms)
      if (!desiredRooms.has(roomId)) {
        subscribedRooms.delete(roomId);
        forgetCooling(roomId);
        socket.emit(socketEvents.unsubscribeScope, { scope: { kind: 'room', id: roomId } });
      }
    for (const roomId of desiredRooms)
      if (!subscribedRooms.has(roomId)) {
        subscribedRooms.add(roomId);
        socket.emit(socketEvents.subscribeScope, { scope: { kind: 'room', id: roomId } }, (ack: { ok: boolean }) => {
          // Whatever happened while this subscription was not there is only visible by reading again.
          if (ack.ok) refreshRoom(roomId);
          else subscribedRooms.delete(roomId);
        });
      }
  };
  const accessKey = scope.queryKey(...ACCESS_QUERY_KEY);
  const accessHash = hashKey(accessKey);
  let accessOwed = false;
  /**
   * A read that is running can be from before the change, and on a slow connection it is the only one that ever arrives: it ends first,
   * and one more follows it, however often this is asked meanwhile.
   */
  const refreshAccess = () => {
    if (accessOwed) return;
    const again = () => {
      accessOwed = false;
      if (scope.active) void scope.queryClient.invalidateQueries({ queryKey: accessKey });
    };
    if (scope.queryClient.getQueryState(accessKey)?.fetchStatus !== 'fetching') {
      again();
      return;
    }
    accessOwed = true;
    void scope.queryClient.refetchQueries({ queryKey: accessKey }, { cancelRefetch: false }).then(again);
  };
  const refresh = (what: 'everything' | 'universe' | 'inbox') => {
    if (!scope.active) return;
    void scope.queryClient.invalidateQueries({
      queryKey: what === 'inbox' ? scope.queryKey(TALK_QUERY_KEY) : scope.queryKey(),
      predicate: ({ queryHash }) => queryHash !== accessHash,
    });
    if (what === 'everything') refreshAccess();
  };
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const beat = () => {
    if (scope.active && socket.connected && (context.visible?.() ?? true))
      socket.emit(socketEvents.presenceHeartbeat, () => undefined);
  };
  const stopHeartbeat = () => {
    if (heartbeat !== undefined) clearInterval(heartbeat);
    heartbeat = undefined;
  };
  socket.on('connect', () => {
    stopHeartbeat();
    beat();
    heartbeat = setInterval(beat, PRESENCE_HEARTBEAT_MS);
    // A new connection has no subscriptions: ask for the rooms again.
    subscribedRooms.clear();
    syncRooms();
    for (const kind of ['universe', 'inbox'] as const)
      socket.emit(
        socketEvents.subscribeScope,
        { scope: { kind, id: scope.account.universeId } },
        (ack: { ok: boolean; revision?: number }) => {
          if (ack.ok && typeof ack.revision === 'number') highest[kind] = Math.max(highest[kind], ack.revision);
          // Anything committed while this socket was away is only visible by reading again.
          refresh(kind === 'universe' ? 'everything' : kind);
        },
      );
  });
  socket.on(socketEvents.scopeChanged, (raw: unknown) => {
    const hint = ScopeChangedHintSchema.safeParse(raw);
    if (!hint.success) return;
    const named = hint.data.scope;
    if (named.kind === 'room') {
      if (desiredRooms.has(named.id)) onRoomHint(named.id);
      return;
    }
    if (named.id !== scope.account.universeId) return;
    if (hint.data.revision <= highest[named.kind]) return;
    highest[named.kind] = hint.data.revision;
    refresh(named.kind);
  });
  socket.on(socketEvents.scopeResync, () => {
    refresh('everything');
    for (const roomId of desiredRooms) refreshRoom(roomId);
  });
  socket.on(socketEvents.friendTyping, (raw: unknown) => {
    const signal = FriendTypingSchema.safeParse(raw);
    if (signal.success && scope.active) scope.friendTyping.heard(signal.data.conversationId);
  });
  socket.on('disconnect', (reason) => {
    stopHeartbeat();
    scope.friendTyping.clear();
    if (reason === 'io server disconnect' && scope.active) context.onRevoked();
  });
  socket.on('connect_error', (error: Error) => {
    if (error.message === 'SCOPE_MISMATCH' && scope.active) context.onMismatch();
  });
  /** When each discussion was last announced, so a person typing sends one hint every few seconds, not one per key. */
  const lastTyping = new Map<string, number>();
  /** The same for direct conversations, all together: the server counts them per connection. */
  let lastWriting = 0;
  return {
    noteTyping(roomId, discussionId) {
      if (!scope.active || !socket.connected) return;
      const now = Date.now();
      if (now - (lastTyping.get(discussionId) ?? 0) < ROOM_TYPING_HINT_MS) return;
      lastTyping.set(discussionId, now);
      socket.emit(socketEvents.roomTyping, { roomId, discussionId }, () => undefined);
    },
    noteWriting(conversation) {
      if (!scope.active || !socket.connected) return;
      const now = Date.now();
      if (now - lastWriting < FRIEND_TYPING_HINT_MS) return;
      lastWriting = now;
      socket.emit(socketEvents.conversationTyping, { conversation }, () => undefined);
    },
    watchRooms(roomIds) {
      desiredRooms.clear();
      for (const roomId of roomIds) desiredRooms.add(roomId);
      syncRooms();
    },
    close() {
      for (const roomId of [...cooling.keys()]) forgetCooling(roomId);
      stopHeartbeat();
      socket.removeAllListeners();
      socket.close();
    },
  };
}
