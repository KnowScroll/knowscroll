import { useEffect, useState } from 'react';
import { talkFailure, type AccountScope } from '@knowscroll/client-core';
import type { EncounterMetadata, SavedPageResponse } from '@knowscroll/contracts';
import { savedQueryOptions } from './saved-query';

/** A kept Reel or Scroll that can be shared: the revision that stands now, whichever one was kept. */
export interface KeptItem {
  readonly assetId: string;
  readonly assetRevision: number;
  readonly kind: EncounterMetadata['kind'];
  readonly metadata: EncounterMetadata;
}

export type KeptState = (
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | {
      readonly status: 'ready';
      /** The newest first. */
      readonly items: readonly KeptItem[];
      /** Whether more was kept before these. */
      readonly older: 'none' | 'more' | 'loading' | 'failed';
    }
) & {
  /** Reads what is missing: the list when it failed, or what was kept before the last one shown. */
  readonly again: () => void;
};

const itemsOf = (page: SavedPageResponse): readonly KeptItem[] =>
  page.items.flatMap((item) =>
    item.availability === 'withdrawn'
      ? []
      : {
          assetId: item.assetId,
          assetRevision: item.availability === 'corrected' ? item.currentAssetRevision : item.assetRevision,
          kind: item.kind,
          metadata: item.metadata,
        },
  );

/**
 * The Reels and Scrolls a person kept, to bring into a chat or a room. It is their own Keep list, read when they open a
 * sheet that offers it; nothing is said about what they chose until they send it.
 */
export function useKept(scope: AccountScope, enabled: boolean): KeptState {
  const [list, setList] = useState<{ readonly items: readonly KeptItem[]; readonly next: string | undefined }>();
  /** What is being read. A new object reads it again. */
  const [asked, setAsked] = useState<{ readonly after: string | undefined }>({ after: undefined });
  const [last, setLast] = useState<'reading' | 'read' | 'failed'>('reading');
  useEffect(() => {
    if (!enabled) return undefined;
    const request = new AbortController();
    savedQueryOptions(scope, 'all', asked.after)
      .queryFn({ signal: request.signal })
      .then((page) => {
        if (request.signal.aborted) return;
        const { continuation } = page;
        const items = itemsOf(page);
        setList((before) => {
          const kept = asked.after === undefined ? [] : (before?.items ?? []);
          const have = new Set(kept.map(({ assetId }) => assetId));
          return {
            items: [...kept, ...items.filter(({ assetId }) => !have.has(assetId))],
            next: continuation.status === 'more' ? continuation.cursor : undefined,
          };
        });
        setLast('read');
      })
      .catch((error: unknown) => {
        if (!request.signal.aborted && talkFailure(error) !== 'ended') setLast('failed');
      });
    return () => request.abort();
  }, [scope, enabled, asked]);
  const again = () => {
    setLast('reading');
    setAsked({ after: list?.next });
  };
  if (list === undefined) return { status: last === 'failed' ? 'failed' : 'loading', again };
  const older =
    list.next === undefined ? 'none' : last === 'failed' ? 'failed' : last === 'reading' ? 'loading' : 'more';
  return { status: 'ready', items: list.items, older, again };
}
