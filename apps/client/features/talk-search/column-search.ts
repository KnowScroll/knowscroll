import { useSyncExternalStore } from 'react';
import type { AccountScope, TalkSearch } from '@knowscroll/client-core';

/**
 * The search that is open in Talk's column on a desktop (D-511). Every chat there is a page with the column in it, so the
 * search is kept beside the pages: it stays while its results are opened one after another. It is only in memory, and belongs
 * to the person who is signed in.
 */
interface ColumnSearch {
  readonly get: () => TalkSearch | undefined;
  readonly subscribe: (listener: () => void) => () => void;
  readonly open: (search: TalkSearch) => void;
  readonly close: () => void;
  /** How far down its results are scrolled: every chat is a page of its own, and the next one goes on from there. */
  readonly scrolledTo: () => number;
  readonly noteScrolled: (y: number) => void;
}

function createColumnSearch(): ColumnSearch {
  const listeners = new Set<() => void>();
  let scrolled = 0;
  let current: TalkSearch | undefined;
  const set = (next: TalkSearch | undefined) => {
    if (next === current) return;
    current?.stop();
    current = next;
    scrolled = 0;
    for (const listener of [...listeners]) listener();
  };
  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open: set,
    close: () => set(undefined),
    scrolledTo: () => scrolled,
    noteScrolled(y) {
      scrolled = y;
    },
  };
}

const searches = new WeakMap<AccountScope, ColumnSearch>();

function columnSearchOf(scope: AccountScope): ColumnSearch {
  const known = searches.get(scope);
  if (known !== undefined) return known;
  const made = createColumnSearch();
  searches.set(scope, made);
  return made;
}

export function useColumnSearch(scope: AccountScope) {
  const column = columnSearchOf(scope);
  const search = useSyncExternalStore(column.subscribe, column.get, column.get);
  const { open, close, scrolledTo, noteScrolled, get } = column;
  return { search, open, close, scrolledTo, noteScrolled, get };
}
