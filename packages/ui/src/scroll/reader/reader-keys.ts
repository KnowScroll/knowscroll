/** What a key does while the reader has focus (D-134, D-425). Reading is scrolling: ↓ ↑ move a paragraph, Space and Page Down too. */
export type ReaderKey =
  | { readonly action: 'next-stop' }
  | { readonly action: 'previous-stop' }
  | { readonly action: 'page-down' }
  | { readonly action: 'page-up' }
  | { readonly action: 'to-start' }
  | { readonly action: 'to-end' }
  | { readonly action: 'next-part' }
  | { readonly action: 'previous-part' }
  | { readonly action: 'next-topic' }
  | { readonly action: 'universe' }
  | { readonly action: 'ask' }
  | { readonly action: 'text-version' }
  | { readonly action: 'format' }
  | { readonly action: 'like' }
  | { readonly action: 'save' }
  | { readonly action: 'share-moment' }
  | { readonly action: 'report' };

const BY_KEY: Readonly<Record<string, ReaderKey>> = {
  ArrowDown: { action: 'next-stop' },
  ArrowUp: { action: 'previous-stop' },
  // The same letters go up and down through the covers (D-531).
  j: { action: 'next-stop' },
  k: { action: 'previous-stop' },
  ' ': { action: 'page-down' },
  PageDown: { action: 'page-down' },
  PageUp: { action: 'page-up' },
  Home: { action: 'to-start' },
  End: { action: 'to-end' },
  ArrowRight: { action: 'next-part' },
  ArrowLeft: { action: 'previous-part' },
  n: { action: 'next-topic' },
  u: { action: 'universe' },
  a: { action: 'ask' },
  '?': { action: 'ask' },
  t: { action: 'text-version' },
  f: { action: 'format' },
  // The rows of the ••• sheet and the row at the foot each have a key (V3 G5, D-429).
  s: { action: 'save' },
  l: { action: 'like' },
  h: { action: 'share-moment' },
  r: { action: 'report' },
};

/** Every key the reader listens to, as `KeyboardEvent.key` names (Shift + Space is Space's); the keyboard map lists each one. */
export const READER_KEY_NAMES: readonly string[] = Object.keys(BY_KEY);

/** The reader's action for a `KeyboardEvent.key`, or none (the browser keeps the key). Letters are case-insensitive. */
export function readerKeyOf(key: string, shift = false): ReaderKey | undefined {
  if (key === ' ' && shift) return { action: 'page-up' };
  return BY_KEY[key.length === 1 ? key.toLowerCase() : key];
}
