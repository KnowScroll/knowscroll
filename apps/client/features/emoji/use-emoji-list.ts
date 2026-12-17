import { useEffect, useState } from 'react';
import type * as List from '@knowscroll/client-core/emoji-list';

export type EmojiList = typeof List;

let loading: Promise<EmojiList> | undefined;
let loaded: EmojiList | undefined;

/** All emoji with their names: a file of its own, fetched once, when somebody first needs it. */
export function loadEmojiList(): Promise<EmojiList> {
  loading ??= import('@knowscroll/client-core/emoji-list').then(
    (list) => (loaded = list),
    (problem: unknown) => {
      loading = undefined;
      throw problem;
    },
  );
  return loading;
}

/** The list once `wanted` is true and it is there. `failed`: it could not be fetched, and the next one who wants it tries again. */
export function useEmojiList(wanted: boolean): EmojiList | 'failed' | undefined {
  const [list, setList] = useState<EmojiList | 'failed' | undefined>(loaded);
  useEffect(() => {
    if (!wanted || typeof list === 'object') return undefined;
    let gone = false;
    loadEmojiList().then(
      (here) => gone || setList(here),
      () => gone || setList('failed'),
    );
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- A list that failed is asked for again when it is wanted again, not at once.
  }, [wanted]);
  return list;
}
