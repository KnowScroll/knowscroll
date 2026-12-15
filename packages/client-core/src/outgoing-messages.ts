import type { EncounterMetadata } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { talkFailure } from './talk-failure';

/**
 * A message the person has sent that their chat has not yet read back in order.
 * - `sending`: the request is in flight.
 * - `accepted`: the server stored it; it leaves this list when its message arrives in the chat.
 * - `waiting`: no answer came. It goes once more by itself when the connection works again.
 * - `unconfirmed`: that one try had no answer either. It may or may not have been stored; trying again sends the
 *   identical command, so it can never appear twice.
 * - `not_sent`: the server refused it. It never goes again by itself.
 */
export interface OutgoingEntry<Body> {
  readonly commandId: string;
  readonly body: Body;
  /** The message this one answers, kept with the command so a retry names the same one. */
  readonly replyTo?: string;
  /** How a shared Reel or Scroll looks while it is on its way. It stays on the device: the server has its own. */
  readonly shows?: EncounterMetadata;
  readonly status: 'sending' | 'accepted' | 'waiting' | 'unconfirmed' | 'not_sent';
  readonly sequence?: number;
}

/** The open chat: how it sends, and what it does when something happens to what it is sending. */
export interface OutgoingOwner<Body> {
  readonly send: (entry: OutgoingEntry<Body>) => Promise<{ readonly messageSequence: number }>;
  /** Something about them changed: show what `settle` gives. */
  readonly changed: () => void;
  /** Reads the chat on: what was just stored arrives in order, or it turns out that the connection is back. */
  readonly readOn: () => Promise<void>;
  /** No answer came: the chat has no connection. */
  readonly lost: (error: unknown) => void;
  /** The server refused it, which means something changed (left, blocked, withdrawn): read again to find out what. */
  readonly refused: () => void;
}

export interface OutgoingBox<Body> {
  readonly entries: () => readonly OutgoingEntry<Body>[];
  /** Makes this chat the one that is told. Another that opens the same conversation takes over. */
  readonly own: (owner: OutgoingOwner<Body>) => void;
  /** The chat was closed. What waits stays. */
  readonly release: (owner: OutgoingOwner<Body>) => void;
  readonly send: (commandId: string, body: Body, replyTo?: string, shows?: EncounterMetadata) => Promise<void>;
  /** Puts a message here for a chat that is not open yet. It goes by itself once the chat opens. */
  readonly leave: (commandId: string, body: Body) => void;
  readonly retry: (commandId: string) => Promise<void>;
  /** Forgets one that did not go. */
  readonly dismiss: (commandId: string) => void;
  /** Takes out a refused reply, so its words can go again as a plain message. */
  readonly takeRefusedReply: (commandId: string) => Body | undefined;
  /** Drops what has arrived in order and says what is left, for the owner to show together with the messages. */
  readonly settle: (messages: readonly { readonly sequence: number }[]) => readonly OutgoingEntry<Body>[];
  readonly resendWaiting: () => Promise<void>;
}

function createOutgoingBox<Body>(): OutgoingBox<Body> {
  let entries: readonly OutgoingEntry<Body>[] = [];
  let owner: OutgoingOwner<Body> | undefined;
  /** Kept when the chat closes, so what waits can still go. */
  let send: OutgoingOwner<Body>['send'] | undefined;
  let resending = false;

  const set = (next: readonly OutgoingEntry<Body>[]) => {
    entries = next;
    owner?.changed();
  };
  const find = (commandId: string) => entries.find((entry) => entry.commandId === commandId);
  const without = (commandId: string) => entries.filter((entry) => entry.commandId !== commandId);
  const patch = (commandId: string, change: Partial<OutgoingEntry<Body>>) =>
    set(entries.map((entry) => (entry.commandId === commandId ? { ...entry, ...change } : entry)));

  async function attempt(entry: OutgoingEntry<Body>, byItself: boolean): Promise<void> {
    const { commandId } = entry;
    if (send === undefined) return;
    patch(commandId, { status: 'sending' });
    try {
      const { messageSequence } = await send(entry);
      // With the chat closed nothing reads it back; the next opening does.
      if (owner === undefined) set(without(commandId));
      else patch(commandId, { status: 'accepted', sequence: messageSequence });
    } catch (error) {
      const kind = talkFailure(error);
      if (kind === 'ended') return;
      const lost = kind === 'offline';
      patch(commandId, { status: !lost ? 'not_sent' : byItself ? 'unconfirmed' : 'waiting' });
      if (lost) owner?.lost(error);
      else if (kind === 'unavailable') owner?.refused();
      return;
    }
    await owner?.readOn();
  }

  return {
    entries: () => entries,
    own(next) {
      if (owner === next) return;
      owner = next;
      send = next.send;
      if (entries.length > 0) next.changed();
    },
    release(leaving) {
      if (owner !== leaving) return;
      owner = undefined;
      // Nothing waits, so nothing needs the way to send, which would keep the whole chat in memory.
      if (entries.length === 0) send = undefined;
    },
    async send(commandId, body, replyTo, shows) {
      const entry = {
        commandId,
        body,
        ...(replyTo === undefined ? {} : { replyTo }),
        ...(shows === undefined ? {} : { shows }),
      };
      // It never goes past one that waits. It joins them, and reading on now finds out whether they can go.
      if (entries.some(({ status }) => status === 'waiting')) {
        set([...entries, { ...entry, status: 'waiting' }]);
        await owner?.readOn();
        return;
      }
      set([...entries, { ...entry, status: 'sending' }]);
      await attempt({ ...entry, status: 'sending' }, false);
    },
    leave(commandId, body) {
      set([...entries, { commandId, body, status: 'waiting' }]);
    },
    async retry(commandId) {
      const entry = find(commandId);
      if (entry && entry.status !== 'sending' && entry.status !== 'accepted') await attempt(entry, false);
    },
    dismiss(commandId) {
      const status = find(commandId)?.status;
      if (status === 'unconfirmed' || status === 'not_sent') set(without(commandId));
    },
    takeRefusedReply(commandId) {
      const entry = find(commandId);
      if (entry?.status !== 'not_sent' || entry.replyTo === undefined) return undefined;
      set(without(commandId));
      return entry.body;
    },
    settle(messages) {
      const have = new Set(messages.map((message) => message.sequence));
      entries = entries.filter((entry) => entry.sequence === undefined || !have.has(entry.sequence));
      return entries;
    },
    async resendWaiting() {
      // Nothing can go before the chat has been open once: what was left for it waits for that.
      if (resending || send === undefined) return;
      resending = true;
      try {
        for (;;) {
          const next = entries.find((entry) => entry.status === 'waiting');
          if (next === undefined) return;
          await attempt(next, true);
          // Still no connection: the others keep their own one try for later.
          if (find(next.commandId)?.status === 'unconfirmed') return;
        }
      } finally {
        resending = false;
      }
    },
  };
}

const boxes = new WeakMap<AccountScope, Map<string, OutgoingBox<unknown>>>();

/**
 * What the person is sending in one conversation. It belongs to their account scope and not to the open chat, so a
 * message that waits for the connection is still there when the chat was left, for as long as the app is open. It is
 * never stored on the device.
 */
export function outgoingFor<Body>(scope: AccountScope, conversationId: string): OutgoingBox<Body> {
  const ofScope = boxes.get(scope) ?? new Map<string, OutgoingBox<unknown>>();
  boxes.set(scope, ofScope);
  const box = ofScope.get(conversationId) ?? createOutgoingBox<unknown>();
  ofScope.set(conversationId, box);
  return box as OutgoingBox<Body>;
}

/** A read of Talk just worked, so there is a connection: every message that waits goes once more, by itself. */
export async function resendWaiting(scope: AccountScope): Promise<void> {
  if (!scope.active) return;
  await Promise.all([...(boxes.get(scope)?.values() ?? [])].map((box) => box.resendWaiting()));
}
