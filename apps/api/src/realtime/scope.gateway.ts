import { isDeepStrictEqual } from 'node:util';
import { Inject } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayInit,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import {
  ConversationTypingSchema,
  FRIEND_TYPING_HINT_MS,
  ROOM_TYPING_HINT_MS,
  RoomTypingSchema,
  SOCKET_PATH,
  SubscribeScopeRequestSchema,
  socketEvents,
  type ConversationTyping,
  type FeatureName,
  type FriendTyping,
  type PresenceHeartbeatAck,
  type ScopeChangedHint,
  type ScopeRef,
  type ScopeResyncHint,
  type ScopeRevokedHint,
  type SubscribeScopeAck,
} from '@knowscroll/contracts';
import type { ApiConfig } from '@knowscroll/backend/infrastructure/config';
import type { ScopeNotice, ScopeNoticeSink, TypingNotice } from '@knowscroll/backend/infrastructure/notices';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { FORGET_STANDINGS, READ_STANDING, type ReadStanding, type Standing } from '@knowscroll/backend/modules/access';
import { READ_UNIVERSE_ACCESS, type ReadUniverseAccess } from '@knowscroll/backend/modules/identity';
import {
  HOLD_CAST,
  READ_ROOM_MEMBERS_AMONG,
  READ_ROOM_MEMBERSHIP,
  type HoldCast,
  type ReadRoomMembersAmong,
  type ReadRoomMembership,
} from '@knowscroll/backend/modules/rooms';
import {
  READ_INBOX_REVISION,
  RECORD_HEARTBEAT,
  TELL_TYPING,
  type ReadInboxRevision,
  type RecordHeartbeat,
  type TellTyping,
} from '@knowscroll/backend/modules/social';
import { API_CONFIG, CALLERS, LOG_EVENT } from '../tokens.js';
import { cookieValue, sessionCookieName, type CredentialHeaders } from '../http/auth-credentials.js';
import { authorityOf, scopeClaimMatches, type Caller, type SocketCallers } from '../http/callers.js';

function room(scope: ScopeRef): string {
  return `scope:${scope.kind}:${scope.id}`;
}

/** What a connection keeps: who opened it, and what that person's app was last told it may use. */
interface Admission {
  caller?: Caller;
  standing?: Standing;
}

function callerOf(socket: { readonly data: unknown }): Caller | undefined {
  return (socket.data as Admission | undefined)?.caller;
}

/** The scopes named by the caller's own universe. A `room` scope is authorised for all its listeners together. */
type OwnScope = ScopeRef & { readonly kind: Exclude<ScopeRef['kind'], 'room'> };

/** A socket as a relayed notice sees it. */
type ListeningSocket = Awaited<ReturnType<Server['fetchSockets']>>[number];

/** Whether a socket may still receive a scope's hints: yes, not this scope, or not at all. */
type Authorisation = 'ok' | 'scope_revoked' | 'session_invalid';

/** A socket's heartbeats closer together than this are answered without a write (the client sends one every 20 s). */
const HEARTBEAT_FLOOR_MS = 10_000;

/** Typing hints closer together than this on one socket are dropped without a write (the client sends one per `ROOM_TYPING_HINT_MS`). */
const TYPING_FLOOR_MS = ROOM_TYPING_HINT_MS - 1_000;

/** The same for writing in a direct conversation (`FRIEND_TYPING_HINT_MS`), whichever conversation it names. */
const FRIEND_TYPING_FLOOR_MS = FRIEND_TYPING_HINT_MS - 1_000;

/** How long after a failed look the people it missed are looked at again, when feature control was saved. */
const TELL_AGAIN_AFTER_MS = 5_000;

/** One cache entry per session, scope and epoch; a room's ID cannot collide with a universe's. */
function cacheKey(caller: Caller, scope: ScopeRef): string {
  return `${caller.accountId}:${caller.sessionId}:${scope.id}:${caller.privacyEpoch}`;
}

/**
 * Socket.IO gateway for live hints (blueprint §4, §7): authenticated connections, authorised
 * `subscribe_scope`/`unsubscribe_scope` (the caller's `universe` and `inbox` scopes, both named by
 * their own universe, and a `room` scope, named by a room the caller is a current member of), and `scope_changed`/`scope_resync`/`scope_revoked` hints
 * from the LISTEN relay. A client says three things over it, none of them durable: `presence_heartbeat`, an open, visible
 * app is around (D-047); `room_typing`, which holds back an AI turn (D-165); and `conversation_typing`, which the other
 * person of a direct conversation may get as `friend_typing` (D-507). Everything durable is read and written over HTTP.
 *
 * Room membership is a delivery aid, never authority:
 * - every subscribe joins first and then checks the caller's session validity and current access
 *   (so a change committed between the read and the join cannot be missed), and leaves again
 *   when either is refused;
 * - every relayed hint is re-authorised per socket — session validity and scope access, cached at
 *   most `KS_SOCKET_AUTH_CACHE_MS` (≤ 30 s) per session, scope and epoch; a socket whose access no
 *   longer holds leaves the room and is told `scope_revoked`; one whose session is no longer valid
 *   is disconnected (a `room` scope is never cached: every room hint reads the sessions and the memberships of
 *   all its listeners again, two reads however many listen, so a removed member hears nothing more at once);
 * - an access-revocation notice (`revokeAccountSockets`, S1.3 sign-out / session revocation /
 *   epoch change) disconnects every socket of that account at once;
 * - when the relay reconnects, notices sent meanwhile (revocations included) are lost, so the
 *   gateway forgets every cached authorisation and closes every socket's connection before it
 *   relays anything again: each client reconnects and authenticates again (validating its
 *   session), then resubscribes and refetches;
 * - what belongs to a feature is done only for a person who has it (D-522): room hints and room typing need Rooms, inbox hints and
 *   the inbox's number need Talk, typing in a direct conversation needs Talk on both sides. When feature control is saved, only the
 *   sockets of people whose answer changed are told to refetch.
 */
@WebSocketGateway({ path: SOCKET_PATH, serveClient: false })
export class ScopeGateway implements OnGatewayInit, ScopeNoticeSink {
  @WebSocketServer() private server!: Server;
  private readonly authorisations = new Map<string, { readonly result: Authorisation; readonly at: number }>();
  private tellAgain: NodeJS.Timeout | undefined;

  constructor(
    @Inject(CALLERS) private readonly callers: SocketCallers,
    @Inject(READ_UNIVERSE_ACCESS) private readonly readAccess: ReadUniverseAccess,
    @Inject(READ_INBOX_REVISION) private readonly readInboxRevision: ReadInboxRevision,
    @Inject(READ_ROOM_MEMBERSHIP) private readonly readRoomMembership: ReadRoomMembership,
    @Inject(READ_ROOM_MEMBERS_AMONG) private readonly readRoomMembersAmong: ReadRoomMembersAmong,
    @Inject(RECORD_HEARTBEAT) private readonly recordHeartbeat: RecordHeartbeat,
    @Inject(HOLD_CAST) private readonly holdCast: HoldCast,
    @Inject(TELL_TYPING) private readonly tellTyping: TellTyping,
    @Inject(READ_STANDING) private readonly readStanding: ReadStanding,
    @Inject(FORGET_STANDINGS) private readonly forgetStandings: () => void,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(LOG_EVENT) private readonly logEvent: LogEvent,
  ) {}

  afterInit(server: Server): void {
    const cookieName = sessionCookieName(this.config.identity.secureCookies);
    server.use((socket, next) => {
      // Native clients send their bearer token in `auth.token`; browsers send the session cookie,
      // which every page could make them attach, so a cookie handshake must come from this origin
      // (cross-site WebSocket hijacking). Every handshake names its scope in `auth.scope`.
      const token: unknown = (socket.handshake.auth as { token?: unknown }).token;
      const cookie = socket.handshake.headers.cookie;
      if (
        typeof token !== 'string' &&
        cookieValue(cookie, cookieName) !== undefined &&
        socket.handshake.headers.origin !== this.config.identity.publicOrigin
      ) {
        this.logEvent('realtime.connection_refused', { reasonCode: 'ORIGIN_NOT_ALLOWED' });
        next(new Error('ORIGIN_NOT_ALLOWED'));
        return;
      }
      const scope: unknown = (socket.handshake.auth as { scope?: unknown }).scope;
      this.admit(typeof token === 'string' ? { authorization: `Bearer ${token}` } : { cookie }).then(
        ({ caller, standing }) => {
          if (caller === undefined) {
            this.logEvent('realtime.connection_refused', { reasonCode: 'UNAUTHENTICATED' });
            next(new Error('UNAUTHENTICATED'));
            return;
          }
          // The handshake names the scope it opens for (review M1): another account's or an
          // older epoch's socket is refused, and the client rereads its session.
          if (!scopeClaimMatches(caller, scope)) {
            this.logEvent('realtime.connection_refused', { reasonCode: 'SCOPE_MISMATCH' });
            next(new Error('SCOPE_MISMATCH'));
            return;
          }
          Object.assign(socket.data as Admission, { caller, standing });
          next();
        },
        (error: unknown) => {
          this.logEvent('realtime.connection_refused', { reasonCode: 'INTERNAL', error });
          next(new Error('INTERNAL'));
        },
      );
    });
  }

  private async admit(headers: CredentialHeaders): Promise<Admission> {
    const caller = await this.callers.resolve(headers);
    return caller === undefined ? {} : { caller, standing: await this.readStanding(caller.accountId, { pool: true }) };
  }

  private async has(accountId: string, feature: FeatureName): Promise<boolean> {
    return (await this.readStanding(accountId, { pool: true })).features[feature] === 'on';
  }

  @SubscribeMessage(socketEvents.subscribeScope)
  async subscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<SubscribeScopeAck> {
    const request = SubscribeScopeRequestSchema.safeParse(body);
    if (!request.success) return { ok: false, code: 'INVALID_REQUEST' };
    const caller = callerOf(socket);
    if (caller === undefined) return { ok: false, code: 'UNAUTHENTICATED' };
    const name = room(request.data.scope);
    // Join first, then read: a change committed after the read reaches this socket. A hint may
    // therefore arrive before the ack; revisions only grow and clients tolerate duplicates.
    await socket.join(name);
    try {
      if (!(await this.callers.sessionValid(caller))) {
        await socket.leave(name);
        this.logEvent('realtime.subscription_refused', { reasonCode: 'SESSION_INVALID' });
        return { ok: false, code: 'UNAUTHENTICATED' };
      }
      if (request.data.scope.kind === 'room') {
        // A room's hints go to current members only. The ack carries no revision to catch up from: a room hint says
        // that something changed, and the subscriber rereads.
        if (
          !(await this.has(caller.accountId, 'rooms')) ||
          !(await this.readRoomMembership(caller.accountId, request.data.scope.id))
        ) {
          await socket.leave(name);
          this.logEvent('realtime.subscription_refused', { reasonCode: 'FORBIDDEN' });
          return { ok: false, code: 'FORBIDDEN' };
        }
        return { ok: true, revision: 0 };
      }
      const access = await this.readAccess(caller.accountId, request.data.scope.id);
      if (access === undefined || !access.active || access.privacyEpoch !== caller.privacyEpoch) {
        await socket.leave(name);
        this.logEvent('realtime.subscription_refused', { reasonCode: 'FORBIDDEN' });
        return { ok: false, code: 'FORBIDDEN' };
      }
      this.remember(cacheKey(caller, request.data.scope), 'ok');
      // `universe` and `inbox` are both named by the caller's own universe, so one access check covers either.
      if (request.data.scope.kind === 'universe') return { ok: true, revision: access.revision };
      // Without Talk the inbox is as it is for somebody who never had a message. The socket stays, for the day they have Talk.
      const talks = await this.has(caller.accountId, 'talk');
      return { ok: true, revision: talks ? await this.readInboxRevision(caller.accountId) : 0 };
    } catch (error) {
      await socket.leave(name);
      this.logEvent('realtime.subscription_refused', { reasonCode: 'UNAVAILABLE', error });
      return { ok: false, code: 'UNAVAILABLE' };
    }
  }

  /**
   * One heartbeat from an open, visible app: the person is around. The answer is `{ ok: true }`
   * whether or not the person shares availability, and never says which, so nothing can be learned
   * about the setting from it. A beat is stored only for a person who chose to show availability, and
   * only after the session and the caller's own scope are checked again. Beats closer together than
   * `HEARTBEAT_FLOOR_MS` on one socket are acknowledged without a write. A heartbeat is not consumption
   * evidence and grants nothing.
   */
  @SubscribeMessage(socketEvents.presenceHeartbeat)
  async heartbeat(@ConnectedSocket() socket: Socket): Promise<PresenceHeartbeatAck> {
    const caller = callerOf(socket);
    if (caller === undefined) return { ok: false, code: 'UNAUTHENTICATED' };
    const data = socket.data as { lastBeatAt?: number };
    const now = Date.now();
    if (data.lastBeatAt !== undefined && now - data.lastBeatAt < HEARTBEAT_FLOOR_MS) return { ok: true };
    try {
      if ((await this.authorise(caller, { kind: 'universe', id: caller.universeId })) !== 'ok')
        return { ok: false, code: 'UNAUTHENTICATED' };
      await this.recordHeartbeat(caller.accountId);
      data.lastBeatAt = now;
      return { ok: true };
    } catch (error) {
      this.logEvent('realtime.heartbeat_failed', { reasonCode: 'UNAVAILABLE', error });
      return { ok: false, code: 'UNAVAILABLE' };
    }
  }

  /**
   * A member of a room is typing in a discussion (D-067, D-165). The server uses it for one thing: holding back an AI
   * turn for a few seconds. It records the discussion and a time, never the person or the text, relays it to no one
   * and shows it to no one. The answer is `{ ok: true }` whatever happened (a bad body, a non-member, a stale
   * session), so it cannot be used to learn anything, and hints closer than `TYPING_FLOOR_MS` on one socket are
   * dropped. A hint is not consumption evidence and grants nothing.
   */
  @SubscribeMessage(socketEvents.roomTyping)
  async typing(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<{ ok: true }> {
    const caller = callerOf(socket);
    const hint = RoomTypingSchema.safeParse(body);
    if (caller === undefined || !hint.success) return { ok: true };
    const data = socket.data as { lastTypingAt?: number };
    const now = Date.now();
    if (data.lastTypingAt !== undefined && now - data.lastTypingAt < TYPING_FLOOR_MS) return { ok: true };
    data.lastTypingAt = now;
    try {
      if ((await this.has(caller.accountId, 'rooms')) && (await this.callers.sessionValid(caller)))
        await this.holdCast({ accountId: caller.accountId, ...hint.data });
    } catch (error) {
      this.logEvent('realtime.typing_failed', { reasonCode: 'UNAVAILABLE', error });
    }
    return { ok: true };
  }

  /**
   * A person is writing in a direct conversation (D-507). Whether the other person is told is Social's decision, made
   * from the rows each time. The answer is `{ ok: true }` whatever happens (a bad body, a stranger, a block, a switch
   * that is off, a stale session), and it does not wait for the decision, so nothing can be learned from it or from how
   * long it took. Signals closer than `FRIEND_TYPING_FLOOR_MS` on one socket are dropped. Nothing is stored, and a log
   * line says only that a signal failed, never whose.
   */
  @SubscribeMessage(socketEvents.conversationTyping)
  conversationTyping(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): { ok: true } {
    const caller = callerOf(socket);
    const signal = ConversationTypingSchema.safeParse(body);
    if (caller === undefined || !signal.success) return { ok: true };
    const data = socket.data as { lastFriendTypingAt?: number };
    const now = Date.now();
    if (data.lastFriendTypingAt !== undefined && now - data.lastFriendTypingAt < FRIEND_TYPING_FLOOR_MS)
      return { ok: true };
    data.lastFriendTypingAt = now;
    this.tellFriend(caller, signal.data.conversation).catch((error: unknown) =>
      this.logEvent('realtime.typing_failed', { reasonCode: 'UNAVAILABLE', error }),
    );
    return { ok: true };
  }

  private async tellFriend(caller: Caller, conversation: ConversationTyping['conversation']): Promise<void> {
    if ((await this.has(caller.accountId, 'talk')) && (await this.callers.sessionValid(caller)))
      await this.tellTyping(authorityOf(caller), conversation);
  }

  @SubscribeMessage(socketEvents.unsubscribeScope)
  async unsubscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<{ ok: boolean }> {
    const request = SubscribeScopeRequestSchema.safeParse(body);
    if (!request.success) return { ok: false };
    await socket.leave(room(request.data.scope));
    return { ok: true };
  }

  /** Relay sink: one committed change → a hint to each still-authorised socket of that scope. */
  onNotice(notice: ScopeNotice): void {
    this.relayNotice(notice).catch((error: unknown) =>
      this.logEvent('realtime.relay_failed', { reasonCode: 'RELAY_FAILED', error }),
    );
  }

  /**
   * Relay sink: notices may have been lost. At startup (`listening`) every client is asked to
   * refetch. After a reconnect, lost notices may include revocations, so cached authorisations
   * are forgotten and every socket in this process is made to authenticate again: it leaves its
   * rooms at once (no further hint can reach it) and its connection is closed, so the client
   * reconnects, which re-validates its session, and then resubscribes and refetches.
   */
  onResync(reason: 'listening' | 'reconnected'): void {
    this.forgetStandings();
    if (reason === 'listening') {
      const hint: ScopeResyncHint = { reason };
      this.server.emit(socketEvents.scopeResync, hint);
      return;
    }
    this.authorisations.clear();
    let count = 0;
    for (const socket of this.server.sockets.sockets.values()) {
      for (const name of [...socket.rooms]) if (name !== socket.id) void socket.leave(name);
      socket.conn.close();
      count += 1;
    }
    this.logEvent('realtime.sockets_reauthenticated', { reasonCode: 'relay_reconnected', count });
  }

  /** Relay sink: an account's access was revoked somewhere; drop its sockets in this process. */
  onAccessRevoked(accountId: string): void {
    this.disconnectAccount(accountId);
  }

  /** Relay sink: somebody is writing to the owner of this universe; their open apps hear it as any inbox hint. */
  onFriendTyping(notice: TypingNotice): void {
    this.relayTyping(notice).catch((error: unknown) =>
      this.logEvent('realtime.relay_failed', { reasonCode: 'RELAY_FAILED', error }),
    );
  }

  /** Relay sink: feature control was saved. */
  onFeaturesChanged(): void {
    this.forgetStandings();
    void this.tellChangedPeople();
  }

  /**
   * Asks the app of everybody whose answer is not the one it was last told to refetch everything. A person whose answer cannot be read
   * never keeps the others from theirs, and is asked about again a little later.
   */
  private async tellChangedPeople(): Promise<void> {
    clearTimeout(this.tellAgain);
    const hint: ScopeResyncHint = { reason: 'features_changed' };
    const failures: unknown[] = [];
    for (const socket of this.server.sockets.sockets.values()) {
      const admission = socket.data as Admission;
      if (admission.caller === undefined) continue;
      try {
        const standing = await this.readStanding(admission.caller.accountId, { pool: true });
        if (isDeepStrictEqual(standing, admission.standing)) continue;
        admission.standing = standing;
        socket.emit(socketEvents.scopeResync, hint);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length === 0) return;
    this.logEvent('realtime.relay_failed', { reasonCode: 'RELAY_FAILED', error: failures[0] });
    clearTimeout(this.tellAgain);
    this.tellAgain = setTimeout(() => void this.tellChangedPeople(), TELL_AGAIN_AFTER_MS).unref();
  }

  /**
   * Disconnects every socket of `accountId` in this API process and forgets its cached
   * authorisations. Other processes do the same when they receive the same revocation notice.
   * Returns how many sockets were disconnected.
   */
  disconnectAccount(accountId: string): number {
    for (const key of [...this.authorisations.keys()])
      if (key.startsWith(`${accountId}:`)) this.authorisations.delete(key);
    let disconnected = 0;
    for (const socket of this.server.sockets.sockets.values()) {
      if (callerOf(socket)?.accountId !== accountId) continue;
      socket.disconnect(true);
      disconnected += 1;
    }
    if (disconnected > 0) this.logEvent('realtime.access_revoked', { count: disconnected });
    return disconnected;
  }

  private async relayNotice(notice: ScopeNotice): Promise<void> {
    const sockets = await this.server.in(room(notice.scope)).fetchSockets();
    const { kind, id } = notice.scope;
    if (kind === 'room') {
      const authorisations = await this.authoriseListeners(sockets.map(callerOf), id);
      for (const socket of sockets) this.answerSocket(socket, notice, authorisations.get(callerOf(socket)));
      return;
    }
    for (const socket of sockets) {
      const caller = callerOf(socket);
      try {
        if (caller !== undefined && kind === 'inbox' && !(await this.has(caller.accountId, 'talk'))) continue;
        this.answerSocket(socket, notice, caller && (await this.authorise(caller, { kind, id })));
      } catch (error) {
        this.logEvent('realtime.relay_failed', { reasonCode: 'RELAY_FAILED', error });
      }
    }
  }

  /**
   * What one socket gets for a notice: the hint, the news that its subscription ended, or a disconnect. A socket with no
   * answer is not authorised. A socket that cannot be served is logged and never keeps the others from theirs.
   */
  private answerSocket(
    socket: ListeningSocket,
    notice: ScopeNotice,
    authorisation: Authorisation = 'session_invalid',
  ): void {
    try {
      switch (authorisation) {
        case 'ok': {
          const hint: ScopeChangedHint = { scope: notice.scope, revision: notice.revision, eventId: notice.eventId };
          socket.emit(socketEvents.scopeChanged, hint);
          break;
        }
        case 'scope_revoked': {
          socket.leave(room(notice.scope));
          const revoked: ScopeRevokedHint = { scope: notice.scope };
          socket.emit(socketEvents.scopeRevoked, revoked);
          this.logEvent('realtime.subscription_refused', { reasonCode: 'REVOKED' });
          break;
        }
        case 'session_invalid':
          socket.disconnect(true);
          this.logEvent('realtime.subscription_refused', { reasonCode: 'SESSION_INVALID' });
          break;
      }
    } catch (error) {
      this.logEvent('realtime.relay_failed', { reasonCode: 'RELAY_FAILED', error });
    }
  }

  /** Only a socket that may hear the inbox right now; the next hint deals with one that may not. */
  private async relayTyping({ universeId, conversationId }: TypingNotice): Promise<void> {
    const scope: OwnScope = { kind: 'inbox', id: universeId };
    const signal: FriendTyping = { conversationId };
    for (const socket of await this.server.in(room(scope)).fetchSockets()) {
      const caller = callerOf(socket);
      if (
        caller !== undefined &&
        (await this.has(caller.accountId, 'talk')) &&
        (await this.authorise(caller, scope)) === 'ok'
      )
        socket.emit(socketEvents.friendTyping, signal);
    }
  }

  /**
   * Who of a room's listeners may hear one hint: session validity first, then Rooms and membership, each read once for all of them. A
   * membership changes when the maker or the operator removes someone, so nothing here is remembered: the next hint asks
   * again, and a removed member gets no further hint. A read that fails rejects, and then nobody hears the hint.
   */
  private async authoriseListeners(
    listeners: readonly (Caller | undefined)[],
    roomId: string,
  ): Promise<ReadonlyMap<Caller | undefined, Authorisation>> {
    const callers = listeners.filter((caller) => caller !== undefined);
    if (callers.length === 0) return new Map();
    const signedIn = await this.callers.signedIn(callers);
    const accounts: string[] = [];
    for (const accountId of new Set([...signedIn].map((caller) => caller.accountId)))
      if (await this.has(accountId, 'rooms')) accounts.push(accountId);
    const members = accounts.length === 0 ? new Set<string>() : await this.readRoomMembersAmong(accounts, roomId);
    return new Map(
      callers.map((caller) => {
        if (!signedIn.has(caller)) return [caller, 'session_invalid'];
        return [caller, members.has(caller.accountId) ? 'ok' : 'scope_revoked'];
      }),
    );
  }

  /** Session validity first, then access to the caller's own universe; cached per session, scope and epoch. */
  private async authorise(caller: Caller, scope: OwnScope): Promise<Authorisation> {
    const key = cacheKey(caller, scope);
    const cached = this.authorisations.get(key);
    if (cached !== undefined && Date.now() - cached.at < this.config.socketAuthorisationCacheMs) return cached.result;
    let result: Authorisation = 'session_invalid';
    if (await this.callers.sessionValid(caller)) {
      result = (await this.mayHear(caller, scope)) ? 'ok' : 'scope_revoked';
    }
    this.remember(key, result);
    return result;
  }

  private async mayHear(caller: Caller, scope: OwnScope): Promise<boolean> {
    const access = await this.readAccess(caller.accountId, scope.id);
    return access !== undefined && access.active && access.privacyEpoch === caller.privacyEpoch;
  }

  private remember(key: string, result: Authorisation): void {
    if (this.authorisations.size > 10_000) this.authorisations.clear();
    this.authorisations.set(key, { result, at: Date.now() });
  }
}
