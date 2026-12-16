import type { TalkSearchHit } from '@knowscroll/contracts';
import type { AccountScope } from './account-scope';
import { searchable } from './search-words';
import { talkFailure } from './talk-failure';

const VERSION = 'talk-search.v1' as const;
const LIMIT = 30;
/** How long a person has to pause before what they typed is searched for. */
export const SEARCH_WAIT_MS = 250;

export interface TalkSearchState {
  /**
   * `idle`: fewer than two letters. `searching`: the answer to the newest words is on its way, and `hits` are still those of
   * `words`. `too_slow`: the server stopped looking. `failed`: no answer came.
   */
  readonly phase: 'idle' | 'searching' | 'ready' | 'too_slow' | 'failed';
  /** The words that `hits` were found for. */
  readonly words: string | undefined;
  /** Messages, newest first. */
  readonly hits: readonly TalkSearchHit[];
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  /** The next messages didn't come; asking again is the same question. */
  readonly moreFailed: boolean;
}

export interface TalkSearch {
  readonly getState: () => TalkSearchState;
  readonly subscribe: (listener: () => void) => () => void;
  /** What is in the field now. It is searched for after a short pause. */
  readonly type: (typed: string) => void;
  /** Searches for the same words once more, after `too_slow` or `failed`. */
  readonly again: () => void;
  readonly more: () => Promise<void>;
  /** The screen has gone: nothing is asked and nothing is told any more. */
  readonly stop: () => void;
}

const nothing: TalkSearchState = {
  phase: 'idle',
  words: undefined,
  hits: [],
  hasMore: false,
  loadingMore: false,
  moreFailed: false,
};

/**
 * The search for messages by their words (D-511), for one open search screen. What is typed lives here and in the questions to
 * the server, and nowhere else: it isn't kept on the device. Names are matched by the screen, from the lists it has.
 */
export function createTalkSearch(options: {
  readonly scope: AccountScope;
  readonly newId: () => string;
  /** Only in this chat or thread. */
  readonly within?: string | undefined;
}): TalkSearch {
  const { scope, newId, within } = options;
  const listeners = new Set<() => void>();
  let state = nothing;
  /** The words that were typed last, as they are asked for. */
  let wanted: string | undefined;
  let cursor: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function publish(patch: Partial<TalkSearchState>): void {
    if (stopped || !scope.active) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }

  const ask = (words: string, after?: string) =>
    scope.api.talkSearch.search({
      version: VERSION,
      readId: newId(),
      words,
      limit: LIMIT,
      ...(within === undefined ? {} : { within }),
      ...(after === undefined ? {} : { cursor: after }),
    });

  async function search(words: string): Promise<void> {
    const found = { words, hits: [], hasMore: false, loadingMore: false, moreFailed: false };
    try {
      const page = await ask(words);
      if (wanted !== words) return;
      if (page.status !== 'ready') {
        publish({ ...found, phase: page.status === 'too_slow' ? 'too_slow' : 'failed' });
        return;
      }
      cursor = page.continuation.kind === 'more' ? page.continuation.cursor : undefined;
      publish({ ...found, phase: 'ready', hits: page.items, hasMore: cursor !== undefined });
    } catch (error) {
      if (wanted === words && talkFailure(error) !== 'ended') publish({ ...found, phase: 'failed' });
    }
  }

  function after(wait: number, words: string): void {
    clearTimeout(timer);
    publish({ phase: 'searching' });
    timer = setTimeout(() => void search(words), wait);
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    type(typed) {
      const words = searchable(typed);
      if (stopped || words === wanted) return;
      wanted = words;
      if (words !== undefined) {
        after(SEARCH_WAIT_MS, words);
        return;
      }
      clearTimeout(timer);
      cursor = undefined;
      publish(nothing);
    },
    again() {
      if (wanted !== undefined && !stopped) after(0, wanted);
    },
    async more() {
      const { words } = state;
      const from = cursor;
      if (words === undefined || from === undefined || words !== wanted || state.loadingMore) return;
      publish({ loadingMore: true, moreFailed: false });
      try {
        const page = await ask(words, from);
        if (cursor !== from || wanted !== words) return;
        if (page.status !== 'ready') {
          publish({ loadingMore: false, moreFailed: true });
          return;
        }
        cursor = page.continuation.kind === 'more' ? page.continuation.cursor : undefined;
        const known = new Set(state.hits.map((hit) => hit.messageId));
        publish({
          hits: [...state.hits, ...page.items.filter((hit) => !known.has(hit.messageId))],
          hasMore: cursor !== undefined,
          loadingMore: false,
        });
      } catch {
        if (cursor === from && wanted === words) publish({ loadingMore: false, moreFailed: true });
      }
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      listeners.clear();
    },
  };
}
