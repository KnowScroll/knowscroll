import {
  holdBetween,
  holdChanges,
  holdFarBack,
  holdNewest,
  holdOlder,
  holds,
  nothingHeld,
  type HeldMessages,
  type MessageGap,
} from './held-messages';

interface Placed {
  readonly sequence: number;
  readonly status: 'available' | 'unavailable';
}

/** What an open chat shows of its messages. */
export interface ChatHistoryState<M extends Placed> {
  /** Messages the server confirmed, oldest first, tombstones included. */
  readonly messages: readonly M[];
  readonly hasOlder: boolean;
  readonly loadingOlder: boolean;
  /**
   * Messages that are missing between a place far back that a search opened and the newest ones (D-511): they come after
   * `after` and before `before`. The screen says so there, and `between` reads them.
   */
  readonly gap: Pick<MessageGap, 'after' | 'before'> | undefined;
  readonly loadingBetween: boolean;
}

/** An answer to a read of the chat's history, as both chats get it. */
type Page<M> =
  | {
      readonly status: 'ready';
      readonly messages: readonly M[];
      readonly continuation: { readonly kind: 'more'; readonly cursor: string } | { readonly kind: 'end' };
      readonly newer?: string | undefined;
    }
  | { readonly status: 'unavailable' | 'refresh_required' };

/** The newest messages, as a fresh read of the chat gives them. */
interface Snapshot<M> {
  readonly messages: readonly M[];
  readonly history: { readonly kind: 'more'; readonly cursor: string } | { readonly kind: 'end' };
}

interface ChatHistoryOptions<M extends Placed> {
  /** Reads the messages before a place in the chat. Always with the same limit: `newer` counts on it. */
  readonly page: (cursor: string) => Promise<Page<M>>;
  readonly changed: (state: ChatHistoryState<M>) => void;
  readonly unavailable: () => void;
  readonly failed: (error: unknown) => void;
}

export interface ChatHistory<M extends Placed> {
  /** The chat was read afresh. Says whether more is held than that answer has: what changed there has to be asked for. */
  readonly read: (snapshot: Snapshot<M>) => boolean;
  /** The chat was read afresh, and nothing that was held may stay. */
  readonly startOver: (snapshot: Snapshot<M>) => void;
  /** New and changed messages. */
  readonly changes: (messages: readonly M[]) => void;
  readonly older: () => Promise<void>;
  /** Reads the messages around one that a search found, unless it is there. Says whether it is there now. */
  readonly openAt: (sequence: number, around: string) => Promise<boolean>;
  readonly between: () => Promise<void>;
  /**
   * Reads one held message again, with the page it came on. False when that page didn't come, and when the message came with
   * the chat itself: then reading the chat afresh brings it.
   */
  readonly again: (sequence: number) => Promise<boolean>;
}

/**
 * The part of a chat's client state that is about its messages and how far back they go; both chats use it. It asks for a page
 * at a time, and a page that comes back after the chat went to another place is dropped.
 */
export function createChatHistory<M extends Placed>(options: ChatHistoryOptions<M>): ChatHistory<M> {
  let held: HeldMessages<M> = nothingHeld;
  let loadingOlder = false;
  let loadingBetween = false;
  /** Counts the times the held messages were replaced by others, so that a page asked for before can be told apart. */
  let moves = 0;
  /** Counts the places that were asked for: the last one is where the person wants to be. */
  let openings = 0;
  /** Where each page that was read by its cursor begins and ends. */
  let pages: { readonly first: number; readonly last: number; readonly cursor: string }[] = [];

  function changed(next: HeldMessages<M> = held): void {
    held = next;
    options.changed({
      messages: held.messages,
      hasOlder: held.older !== undefined,
      loadingOlder,
      gap: held.gap === undefined ? undefined : { after: held.gap.after, before: held.gap.before },
      loadingBetween,
    });
  }

  /** One page, when it came and still belongs here. */
  async function read(cursor: string): Promise<Extract<Page<M>, { status: 'ready' }> | undefined> {
    const asked = moves;
    try {
      const page = await options.page(cursor);
      if (asked !== moves) return undefined;
      if (page.status === 'unavailable') options.unavailable();
      if (page.status !== 'ready') return undefined;
      const [first, last] = [page.messages[0], page.messages.at(-1)];
      if (first !== undefined && last !== undefined)
        pages = [...pages, { first: first.sequence, last: last.sequence, cursor }];
      return page;
    } catch (error) {
      if (asked === moves) options.failed(error);
      return undefined;
    }
  }

  return {
    read(snapshot) {
      const first = held.messages[0]?.sequence;
      const next = holdNewest(held, snapshot);
      if (first !== undefined && !holds(next, first)) {
        moves++;
        pages = [];
      }
      changed(next);
      return (
        next.messages.length > snapshot.messages.length ||
        next.messages[0]?.sequence !== snapshot.messages[0]?.sequence
      );
    },
    startOver(snapshot) {
      moves++;
      pages = [];
      changed(holdNewest<M>(nothingHeld, snapshot));
    },
    changes: (messages) => changed(holdChanges(held, messages)),
    async older() {
      if (held.older === undefined || loadingOlder) return;
      loadingOlder = true;
      changed();
      const page = await read(held.older);
      loadingOlder = false;
      changed(page === undefined ? held : holdOlder(held, page));
    },
    async openAt(sequence, around) {
      const opening = ++openings;
      while (!holds(held, sequence)) {
        const asked = moves;
        const page = await read(around);
        if (opening !== openings) break;
        // The chat started over meanwhile, and the page went with what was held before: it is asked for once more.
        if (page === undefined && asked !== moves) continue;
        if (page === undefined) break;
        // Reading further back can have brought the message in the meantime.
        if (holds(held, sequence)) break;
        moves++;
        changed(holdFarBack(held, page));
        break;
      }
      return holds(held, sequence);
    },
    async between() {
      if (held.gap === undefined || loadingBetween) return;
      loadingBetween = true;
      changed();
      const page = await read(held.gap.cursor);
      loadingBetween = false;
      changed(page === undefined ? held : holdBetween(held, page));
    },
    async again(sequence) {
      const from = pages.findLast((page) => page.first <= sequence && page.last >= sequence);
      if (from === undefined) return false;
      const page = await read(from.cursor);
      if (page === undefined) return false;
      changed(holdChanges(held, page.messages));
      return true;
    },
  };
}
