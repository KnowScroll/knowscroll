import { useEffect, useState } from 'react';
import { fetchEmojiList, type EmojiList } from './load-emoji-list';

export type { EmojiList };

let loading: Promise<EmojiList> | undefined;
let loaded: EmojiList | undefined;

/** All emoji with their names: a file of its own, fetched once, when somebody first needs it. */
export function loadEmojiList(): Promise<EmojiList> {
  loading ??= fetchEmojiList().then(
    (list) => (loaded = list),
    (problem: unknown) => {
      loading = undefined;
      throw problem;
    },
  );
  return loading;
}

/**
 * The list, once something wants it (`wantedBy` is its name) and it is there. `failed`: it could not be fetched. Whatever wants
 * it next tries again, and until then nothing is said to have failed.
 */
export function useEmojiList(wantedBy: string | undefined): EmojiList | 'failed' | undefined {
  const [list, setList] = useState<EmojiList | 'failed' | undefined>(loaded);
  const [asked, setAsked] = useState(wantedBy);
  if (asked !== wantedBy) {
    setAsked(wantedBy);
    if (list === 'failed') setList(undefined);
  }
  const there = typeof list === 'object';
  useEffect(() => {
    if (wantedBy === undefined || there) return undefined;
    let gone = false;
    loadEmojiList().then(
      (here) => gone || setList(here),
      () => gone || setList('failed'),
    );
    return () => {
      gone = true;
    };
  }, [wantedBy, there]);
  return list;
}
