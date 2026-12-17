import type * as List from '@knowscroll/client-core/emoji-list';

export type EmojiList = typeof List;

/** All emoji with their names, in a file of its own. On its own here, because a test cannot fetch a file late. */
export const fetchEmojiList = (): Promise<EmojiList> => import('@knowscroll/client-core/emoji-list');
