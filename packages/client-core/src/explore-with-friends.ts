import type { ContentThreadRef, ConversationContentRef, PublicPersonRef } from '@knowscroll/contracts';
import { MAX_THREAD_FRIENDS } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { readFriendChoices } from './friend-choices';
import { talkFailure } from './talk-failure';

const VERSION = 'content-thread.v1' as const;
const NAME_LIMIT = 80;

export type CreateStatus =
  | { readonly status: 'idle' }
  | { readonly status: 'creating' }
  /** "Created" is shown only after the server's receipt. */
  | { readonly status: 'created'; readonly thread: ContentThreadRef }
  /** No answer: the identical command is kept, so Retry cannot make a second thread. */
  | { readonly status: 'unconfirmed' }
  | { readonly status: 'unavailable' }
  | { readonly status: 'failed' };

export interface ExploreWithFriendsState {
  readonly friends: {
    readonly status: 'loading' | 'ready' | 'failed';
    readonly items: readonly PublicPersonRef[];
    /** How many of the first `items` the person already talks to ("Recent"); the rest are other friends. */
    readonly recentCount: number;
  };
  /** Chosen people, by public person ID, in the order they were chosen. */
  readonly selected: readonly string[];
  readonly name: string;
  readonly create: CreateStatus;
}

export interface ExploreWithFriendsSession {
  readonly getState: () => ExploreWithFriendsState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly loadFriends: () => Promise<void>;
  /** Adds or removes a person; locked while a create's outcome is known or unknown; at most the contract's limit. */
  readonly toggle: (personId: string) => void;
  readonly setName: (name: string) => void;
  /** Creates the thread; calling it again after an unknown outcome retries the same command. */
  readonly create: () => Promise<void>;
}

/** The starts of one signed-in person that were sent and not seen answered: what was asked, and its command's ID. */
const starts = new WeakMap<AccountScope, Map<string, string>>();
function openStarts(scope: AccountScope): Map<string, string> {
  const known = starts.get(scope) ?? new Map<string, string>();
  starts.set(scope, known);
  return known;
}

export interface ExploreWithFriendsOptions {
  readonly scope: AccountScope;
  /** The exact revision the thread starts from. */
  readonly root: ConversationContentRef;
  readonly newId: () => string;
}

/**
 * The state behind "Explore with friends" (H01): who the person can ask, who they chose and the one
 * create command. Choosing people or seeing the list gives no evidence of anything and tells nobody.
 * The create command's ID is minted once per intent and reused by every retry, so a retry after an
 * unknown outcome returns the same thread instead of making another, also from a sheet that was closed and opened again.
 */
export function createExploreWithFriends(options: ExploreWithFriendsOptions): ExploreWithFriendsSession {
  const { scope, root, newId } = options;
  const listeners = new Set<() => void>();
  let state: ExploreWithFriendsState = {
    friends: { status: 'loading', items: [], recentCount: 0 },
    selected: [],
    name: '',
    create: { status: 'idle' },
  };

  function publish(patch: Partial<ExploreWithFriendsState>): void {
    if (!scope.active) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }

  const locked = () => state.create.status === 'creating' || state.create.status === 'unconfirmed';

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async loadFriends() {
      try {
        publish({ friends: { ...state.friends, status: 'loading' } });
        publish({ friends: { status: 'ready', ...(await readFriendChoices(scope, newId)) } });
      } catch (error) {
        if (talkFailure(error) !== 'ended') publish({ friends: { status: 'failed', items: [], recentCount: 0 } });
      }
    },
    toggle(personId) {
      if (locked() || state.create.status === 'created') return;
      if (state.selected.includes(personId)) publish({ selected: state.selected.filter((id) => id !== personId) });
      else if (state.selected.length < MAX_THREAD_FRIENDS) publish({ selected: [...state.selected, personId] });
    },
    setName(name) {
      if (!locked()) publish({ name: name.slice(0, NAME_LIMIT) });
    },
    async create() {
      if (state.selected.length === 0 || state.create.status === 'creating' || state.create.status === 'created')
        return;
      const name = state.name.trim();
      // A different choice is a different intent; the same choice after an unknown outcome is the same command.
      const intent = JSON.stringify([root, state.selected, name]);
      const open = openStarts(scope);
      const commandId = open.get(intent) ?? newId();
      open.set(intent, commandId);
      publish({ create: { status: 'creating' } });
      try {
        const created = await scope.api.threads.create({
          version: VERSION,
          commandId,
          root,
          friendPersonIds: [...state.selected],
          ...(name === '' ? {} : { name }),
        });
        // With nobody there to see the answer, the next start of the same thread must find this one.
        if (listeners.size > 0) open.delete(intent);
        publish({ create: { status: 'created', thread: created.thread } });
      } catch (error) {
        const kind = talkFailure(error);
        if (kind === 'ended') return;
        // A refusal is a definite no (the whole command is unavailable, and nothing says who); anything
        // else may have been stored, so the same command stays for a retry.
        if (kind === 'unavailable') open.delete(intent);
        publish({
          create: { status: kind === 'unavailable' ? 'unavailable' : kind === 'offline' ? 'unconfirmed' : 'failed' },
        });
      }
    },
  };
}
