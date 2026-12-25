import type {
  ConversationContentProjection,
  ContentThreadRef,
  ContentThreadView,
  MessageReactionKind,
  PublicPersonRef,
  SendThreadBody,
  ThreadEpisode,
  ThreadInvite,
  ThreadMessage,
  ThreadParticipant,
} from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { awayAfter, newestSequence, newSinceAfter } from './away-divider';
import { createChatHistory, type ChatHistory, type ChatHistoryState } from './chat-history';
import {
  outgoingFor,
  resendWaiting,
  type OutgoingBox,
  type OutgoingEntry,
  type OutgoingOwner,
} from './outgoing-messages';
import { createReactionWishes, type ReactionWish, type ReactionWishes } from './reaction-wishes';
import { talkFailure } from './talk-failure';

const VERSION = 'content-thread.v1' as const;
const SNAPSHOT_LIMIT = 30;
const CHANGES_LIMIT = 50;

/** A message the person has sent that the thread has not yet read back in order. */
export type OutgoingThreadMessage = OutgoingEntry<SendThreadBody>;

export interface ContentThreadState extends ChatHistoryState<ThreadMessage> {
  /**
   * `invitation`: the person was invited and has not joined; only the invitation is readable.
   * `unavailable`: not a member, removed, or the friendship that invited them ended; the screen says
   * so without saying why.
   */
  readonly phase: 'loading' | 'ready' | 'invitation' | 'unavailable' | 'failed';
  readonly name: string | undefined;
  readonly root: ConversationContentProjection | undefined;
  readonly participants: readonly ThreadParticipant[];
  /** Friends who were invited after the thread began, for the lines that say so among the messages (D-510). */
  readonly invites: readonly ThreadInvite[];
  readonly sequence: 'single' | 'series';
  readonly episodes: readonly ThreadEpisode[];
  readonly invitedBy: PublicPersonRef | undefined;
  /** The person's own choice: no banner of this thread, and a quieter row in Talk (D-509). */
  readonly muted: boolean;
  readonly outgoing: readonly OutgoingThreadMessage[];
  /** Reactions the person just chose or took back, shown until the message comes back with them. */
  readonly wishes: readonly ReactionWish[];
  /** The last read answer did not arrive; what is shown may be out of date. */
  readonly offline: boolean;
  /** After a lost connection returned with new messages: the sequence the "While you were away" divider follows. */
  readonly awayAfterSequence: number | undefined;
  /**
   * The person's own stored read position when they opened the thread, when others wrote after it: the "New since
   * you were here" line follows it. Set once per opening and kept while it is open.
   */
  readonly newSinceSequence: number | undefined;
  /** Answering an invitation is in flight. */
  readonly responding: boolean;
}

/**
 * What became of an invitation. `refused`: this friend can't be in the thread, and nothing says why. `unconfirmed`: no
 * answer came; trying again is the same invitation.
 */
export type InviteOutcome = 'invited' | 'refused' | 'unconfirmed' | 'failed';

export interface ContentThreadController {
  readonly getState: () => ContentThreadState;
  readonly subscribe: (listener: () => void) => () => void;
  /** Reads the thread afresh: newest messages, participants and the caller's own visited markers. */
  readonly load: () => Promise<void>;
  /** Catches up from the last confirmed change, after a hint, a reconnect, a focus or a poll. */
  readonly refresh: () => Promise<void>;
  readonly loadOlder: () => Promise<void>;
  /**
   * Reads the messages around one that a search found (`around` comes with it), unless it is there already. Says whether it
   * is there now. What is missing between it and the newest messages is `gap`, and `loadBetween` reads that.
   */
  readonly openAt: (sequence: number, around: string) => Promise<boolean>;
  readonly loadBetween: () => Promise<void>;
  /**
   * Sends one message once, optionally as a reply. Without a connection it waits and goes once more by itself
   * (`outgoing-messages.ts`); one that did not go stays a single bubble until it is tried again or removed.
   */
  readonly send: (body: SendThreadBody, replyTo?: string) => Promise<void>;
  /**
   * Puts one of the five reactions on a message, or takes it off. It shows at once (`wishes`) until the message comes
   * back with the new count. The wanted state is the command, so pressing twice is harmless and the last tap wins.
   */
  readonly react: (messageId: string, kind: MessageReactionKind, present: boolean) => Promise<void>;
  readonly retry: (commandId: string) => Promise<void>;
  readonly dismiss: (commandId: string) => void;
  /**
   * A reply the server refused (its original was removed before it was sent) can never be sent as it is: this
   * drops that bubble and sends the same words as a plain message, under a new command.
   */
  readonly sendWithoutQuote: (commandId: string) => Promise<void>;
  /** While the thread is on screen its newest messages count as read. Reading never creates evidence. */
  readonly setActive: (active: boolean) => void;
  /** Accepts or declines an invitation; joining reads the thread. Returns whether the server accepted. */
  readonly respond: (response: 'join' | 'decline') => Promise<boolean>;
  /** Invites one friend of this person into the thread, who can read everything already said once they join (D-510). */
  readonly invite: (personId: string) => Promise<InviteOutcome>;
  /** Mutes or unmutes the thread for this person only. Returns whether the server accepted. */
  readonly mute: (muted: boolean) => Promise<boolean>;
  readonly leave: () => Promise<boolean>;
}

export interface ContentThreadOptions {
  readonly scope: AccountScope;
  readonly thread: ContentThreadRef;
  readonly newId: () => string;
}

const emptyState: ContentThreadState = {
  phase: 'loading',
  name: undefined,
  root: undefined,
  participants: [],
  invites: [],
  sequence: 'single',
  episodes: [],
  invitedBy: undefined,
  messages: [],
  muted: false,
  outgoing: [],
  wishes: [],
  hasOlder: false,
  loadingOlder: false,
  gap: undefined,
  loadingBetween: false,
  offline: false,
  awayAfterSequence: undefined,
  newSinceSequence: undefined,
  responding: false,
};

/**
 * One thread's client state. The server owns the messages, the participants and the episodes; this
 * keeps what the person has read so far, asks for what is missing from its last confirmed position,
 * and holds the bubbles it is still sending. Which episode is selected, and where in it, is the
 * person's own and lives on the device (the screen), never here and never on the server.
 *
 * Nothing here depends on a hint: hints, focus, reconnects and a slow poll all call `refresh`, and a
 * refresh is "read from my cursor", so a lost hint only delays an update. A cursor the server calls
 * stale starts over from a fresh snapshot.
 */
export function createContentThread(options: ContentThreadOptions): ContentThreadController {
  const session = new ContentThreadSession(options);
  return {
    getState: () => session.getState(),
    subscribe: (listener) => session.subscribe(listener),
    load: () => session.load(),
    refresh: () => session.refresh(),
    loadOlder: () => session.history.older(),
    openAt: (sequence, around) => session.history.openAt(sequence, around),
    loadBetween: () => session.history.between(),
    send: (body, replyTo) => session.send(body, replyTo),
    react: (messageId, kind, present) => session.react(messageId, kind, present),
    retry: (commandId) => session.retry(commandId),
    dismiss: (commandId) => session.dismiss(commandId),
    sendWithoutQuote: (commandId) => session.sendWithoutQuote(commandId),
    setActive: (active) => session.setActive(active),
    respond: (response) => session.respond(response),
    invite: (personId) => session.invite(personId),
    mute: (muted) => session.mute(muted),
    leave: () => session.leave(),
  };
}

type ReadyThreadView = Extract<ContentThreadView, { status: 'ready' }>;

class ContentThreadSession {
  private state: ContentThreadState = emptyState;
  private readonly scope: AccountScope;
  private readonly thread: ContentThreadRef;
  private readonly newId: () => string;
  private readonly listeners = new Set<() => void>();
  private readonly outgoing: OutgoingBox<SendThreadBody>;
  private readonly sender: OutgoingOwner<SendThreadBody>;
  private readonly reactions: ReactionWishes;
  /** The messages that are held, and how far back they go. */
  readonly history: ChatHistory<ThreadMessage>;
  private lostAfter: number | undefined;
  /** Where the next catch-up starts. */
  private catchUpCursor: string | undefined;
  private readThrough = 0;
  private readOnce = false;
  private active = false;
  private syncing: Promise<void> | undefined;
  private syncAgain = false;
  private marking = false;
  /** Counts the mutes chosen here: an answer that was asked for before one of them says nothing about it. */
  private mutes = 0;
  /** Counts the fresh reads: a page of changes that was asked for before one of them knows less. */
  private snapshots = 0;
  /**
   * The command of an invitation whose outcome is unknown, by friend: trying again is the same one. Once the thread was read
   * again they are let go, since that says who was invited, and the friend may have said no by then.
   */
  private readonly inviteCommands = new Map<string, string>();
  private respondIntent: { readonly response: 'join' | 'decline'; readonly commandId: string } | undefined;

  constructor(options: ContentThreadOptions) {
    this.scope = options.scope;
    this.thread = options.thread;
    this.newId = options.newId;
    this.outgoing = outgoingFor(options.scope, options.thread.threadId);
    this.sender = {
      send: ({ commandId, body, replyTo }) =>
        this.api.send({
          version: VERSION,
          commandId,
          thread: this.thread,
          body,
          ...(replyTo === undefined ? {} : { replyTo }),
        }),
      // What the chat has already read back is in the chat: it is not shown as being sent as well.
      changed: () => this.publish({ outgoing: this.outgoing.settle(this.state.messages) }),
      readOn: () => this.catchUp(),
      lost: (error) => this.failed(error),
      refused: () => void this.load(),
    };
    this.history = createChatHistory({
      page: (cursor) =>
        this.api.history({
          version: VERSION,
          readId: this.newId(),
          thread: this.thread,
          limit: SNAPSHOT_LIMIT,
          cursor,
          emojiReactions: true,
        }),
      changed: (held) => this.publish({ ...held, outgoing: this.outgoing.settle(held.messages) }),
      unavailable: () => this.publish({ phase: 'unavailable' }),
      failed: (error) => this.failed(error),
    });
    this.reactions = createReactionWishes({
      send: ({ messageId, kind, present }) =>
        this.api.react({ version: VERSION, commandId: this.newId(), thread: this.thread, messageId, kind, present }),
      settled: () => this.catchUp(),
      changed: (wishes) => this.publish({ wishes }),
    });
  }

  private get api() {
    return this.scope.api.threads;
  }

  getState(): ContentThreadState {
    return this.state;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    this.outgoing.own(this.sender);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.outgoing.release(this.sender);
    };
  }

  private publish(patch: Partial<ContentThreadState>): void {
    if (!this.scope.active) return;
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  private failed(error: unknown): void {
    const kind = talkFailure(error);
    if (kind === 'ended') return;
    if (kind === 'unavailable') this.publish({ phase: 'unavailable' });
    else if (this.state.phase === 'loading') this.publish({ phase: 'failed', offline: kind === 'offline' });
    else {
      if (!this.state.offline) this.lostAfter = newestSequence(this.state.messages);
      this.publish({ offline: true });
    }
  }

  /** The divider patch for messages read right after a lost connection came back. */
  private returned(messages: readonly ThreadMessage[]): Partial<ContentThreadState> {
    const ownId = this.state.participants.find((participant) => participant.you)?.person.personId;
    const isOwn = (message: ThreadMessage) =>
      message.status === 'available' && ownId !== undefined && message.author.personId === ownId;
    const away = this.state.offline ? awayAfter(this.lostAfter, messages, isOwn) : undefined;
    this.lostAfter = undefined;
    return away === undefined ? {} : { awayAfterSequence: away };
  }

  // --- Reading ---

  /** Reads the thread afresh. What was read further back stays, unless the server said that this device is too far behind. */
  async load(behind = false): Promise<void> {
    this.outgoing.own(this.sender);
    try {
      const view = await this.api.read({
        version: VERSION,
        readId: this.newId(),
        thread: this.thread,
        limit: SNAPSHOT_LIMIT,
        emojiReactions: true,
      });
      if (view.status === 'unavailable') this.publish({ phase: 'unavailable' });
      else if (view.status === 'invitation') {
        this.publish({
          phase: 'invitation',
          name: view.name,
          root: view.root,
          invitedBy: view.invitedBy,
          offline: false,
        });
      } else {
        this.applySnapshot(view, behind);
        void this.markRead();
        void resendWaiting(this.scope);
      }
    } catch (error) {
      this.failed(error);
    }
  }

  private applySnapshot(view: ReadyThreadView, behind: boolean): void {
    this.snapshots++;
    this.inviteCommands.clear();
    if (behind) this.history.startOver(view);
    // Older messages may have changed since the last catch-up, and only that tells: it goes on from where it was.
    const heldMore = !behind && this.history.read(view);
    if (!heldMore || this.catchUpCursor === undefined) this.catchUpCursor = view.catchUpCursor;
    this.readThrough = view.own.readThroughSequence;
    const { messages } = this.state;
    const newSince = this.readOnce ? {} : this.newSinceOnOpen(view, messages);
    this.readOnce = true;
    this.publish({
      phase: 'ready',
      name: view.name,
      root: view.root,
      participants: view.participants,
      invites: view.invites,
      sequence: view.sequence.kind,
      episodes: view.episodes,
      muted: view.own.muted,
      offline: false,
      ...this.returned(messages),
      ...newSince,
    });
  }

  /** The "new since you were here" patch, for the first read of an opening only: later reads follow a position this opening moved. */
  private newSinceOnOpen(view: ReadyThreadView, messages: readonly ThreadMessage[]): Partial<ContentThreadState> {
    const ownId = view.participants.find((participant) => participant.you)?.person.personId;
    const isOwn = (message: ThreadMessage) =>
      message.status === 'available' && ownId !== undefined && message.author.personId === ownId;
    const after = newSinceAfter(view.own.readThroughSequence, messages, isOwn);
    return after === undefined ? {} : { newSinceSequence: after };
  }

  /** Reads from the last confirmed change until caught up; a cursor the server calls stale starts over. */
  private async catchUpOnce(): Promise<void> {
    try {
      while (this.catchUpCursor !== undefined) {
        const { mutes, snapshots } = this;
        const page = await this.api.changes({
          version: VERSION,
          readId: this.newId(),
          thread: this.thread,
          limit: CHANGES_LIMIT,
          cursor: this.catchUpCursor,
          emojiReactions: true,
        });
        if (page.status === 'unavailable') {
          this.publish({ phase: 'unavailable' });
          return;
        }
        if (page.status === 'refresh_required') {
          await this.load(true);
          return;
        }
        if (snapshots !== this.snapshots) continue;
        this.inviteCommands.clear();
        this.history.changes(page.changes.map((change) => change.message));
        this.catchUpCursor = page.continuation.cursor;
        this.publish({
          participants: page.participants,
          invites: page.invites,
          ...(mutes === this.mutes ? { muted: page.own.muted } : {}),
          offline: false,
          ...this.returned(this.state.messages),
        });
        if (page.continuation.kind === 'caught_up') break;
      }
      void this.markRead();
      void resendWaiting(this.scope);
    } catch (error) {
      this.failed(error);
    }
  }

  /** One catch-up at a time; a request that arrives meanwhile asks for one more round afterwards. */
  private catchUp(): Promise<void> {
    if (this.syncing !== undefined) {
      this.syncAgain = true;
      // Done once that extra round is: what was just sent may be too new for the round already running.
      return this.syncing.then(() => this.syncing);
    }
    this.syncing = this.catchUpOnce().finally(() => {
      this.syncing = undefined;
      if (this.syncAgain) {
        this.syncAgain = false;
        void this.catchUp();
      }
    });
    return this.syncing;
  }

  async refresh(): Promise<void> {
    if (this.state.phase === 'unavailable') return;
    if (this.catchUpCursor === undefined) await this.load();
    else await this.catchUp();
  }

  // --- Reading position ---

  setActive(next: boolean): void {
    this.active = next;
    if (next) void this.markRead();
  }

  private async markRead(): Promise<void> {
    const latest = this.state.messages.at(-1)?.sequence ?? 0;
    if (!this.active || this.marking || latest <= this.readThrough || this.state.phase !== 'ready') return;
    this.marking = true;
    try {
      const accepted = await this.api.markRead({
        version: VERSION,
        commandId: this.newId(),
        thread: this.thread,
        throughSequence: latest,
      });
      this.readThrough = Math.max(this.readThrough, accepted.acceptedThroughSequence);
    } catch {
      // Reading position is a convenience; the next refresh tries again.
    } finally {
      this.marking = false;
    }
  }

  // --- Sending ---

  async send(body: SendThreadBody, replyTo?: string): Promise<void> {
    this.outgoing.own(this.sender);
    await this.outgoing.send(this.newId(), body, replyTo);
  }

  retry(commandId: string): Promise<void> {
    return this.outgoing.retry(commandId);
  }

  async sendWithoutQuote(commandId: string): Promise<void> {
    const body = this.outgoing.takeRefusedReply(commandId);
    if (body !== undefined) await this.outgoing.send(this.newId(), body);
  }

  dismiss(commandId: string): void {
    this.outgoing.dismiss(commandId);
  }

  async react(messageId: string, kind: MessageReactionKind, present: boolean): Promise<void> {
    try {
      await this.reactions.wish({ messageId, kind, present });
    } catch (error) {
      // A refusal means the standing changed (left, removed, the message went): read again to find out.
      if (talkFailure(error) === 'unavailable') void this.load();
      else this.failed(error);
    }
  }

  // --- Membership ---

  async respond(response: 'join' | 'decline'): Promise<boolean> {
    if (this.state.responding) return false;
    this.publish({ responding: true });
    // The command ID is kept for each intent: after an unknown outcome the retry is the same command.
    const intent =
      this.respondIntent?.response === response ? this.respondIntent : { response, commandId: this.newId() };
    this.respondIntent = intent;
    try {
      await this.api.respond({ version: VERSION, commandId: intent.commandId, thread: this.thread, response });
      this.respondIntent = undefined;
      this.publish({ responding: false });
      if (response === 'join') await this.load();
      else this.publish({ phase: 'unavailable' });
      return true;
    } catch (error) {
      this.publish({ responding: false });
      // A refusal means the invitation changed meanwhile; reading says how.
      if (talkFailure(error) === 'unavailable') {
        this.respondIntent = undefined;
        await this.load();
      } else this.failed(error);
      return false;
    }
  }

  async invite(personId: string): Promise<InviteOutcome> {
    const commandId = this.inviteCommands.get(personId) ?? this.newId();
    try {
      await this.api.invite({ version: VERSION, commandId, thread: this.thread, personId });
      this.inviteCommands.delete(personId);
      await this.catchUp();
      return 'invited';
    } catch (error) {
      const kind = talkFailure(error);
      if (kind === 'offline') {
        this.inviteCommands.set(personId, commandId);
        return 'unconfirmed';
      }
      this.inviteCommands.delete(personId);
      if (kind !== 'unavailable') return 'failed';
      // They may be in it by now, the thread may be full, or this person may be out of it: reading says what is so.
      await this.load();
      return this.invitedByMe(personId) ? 'invited' : 'refused';
    }
  }

  /** An earlier try of this person did arrive, though its answer never came. */
  private invitedByMe(personId: string): boolean {
    const own = this.state.participants.find(({ you }) => you)?.person.personId;
    return this.state.invites.some(({ person, by }) => person.personId === personId && by?.personId === own);
  }

  async mute(muted: boolean): Promise<boolean> {
    try {
      await this.api.mute({ version: VERSION, commandId: this.newId(), thread: this.thread, muted });
      this.mutes++;
      this.publish({ muted });
      return true;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }

  async leave(): Promise<boolean> {
    try {
      await this.api.leave({ version: VERSION, commandId: this.newId(), thread: this.thread });
      this.publish({ phase: 'unavailable' });
      return true;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }
}
