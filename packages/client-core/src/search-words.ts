import { MAX_SEARCH_LETTERS, MIN_SEARCH_LETTERS } from '@knowscroll/contracts';
import { emojiPieces } from './emoji/emoji-pieces';

/** What was typed as the server takes it: on one line and at most 80 letters. Nothing while there are fewer than two. */
export function searchable(typed: string): string | undefined {
  const line = typed.replace(/[\s\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  const words = [...line].slice(0, MAX_SEARCH_LETTERS).join('').trim();
  return [...words].length < MIN_SEARCH_LETTERS ? undefined : words;
}

/** The single words, the longest first, so that a word inside another one doesn't take its place. */
const wordsOf = (typed: string) =>
  typed
    .split(/\s+/u)
    .filter((word) => word !== '')
    .sort((one, two) => two.length - one.length);

/** Whether a name has every one of the typed words in it, as the server looks for them in a message. */
export function hasWords(name: string, typed: string): boolean {
  const text = name.toLowerCase();
  return wordsOf(typed).every((word) => text.includes(word.toLowerCase()));
}

/** A piece of a text: one of the words that were searched for, or what stands between them. */
export interface FoundPiece {
  readonly text: string;
  readonly found: boolean;
}

/** The text in pieces, so that a screen can mark the words that were found. Together the pieces are the text. */
export function markWords(text: string, typed: string): readonly FoundPiece[] {
  const wanted = wordsOf(typed).map((word) => word.replace(/[$()*+.?[\\\]^{|}]/gu, '\\$&'));
  if (wanted.length === 0) return [{ text, found: false }];
  const words = new RegExp(`(${wanted.join('|')})`, 'giu');
  const pieces: FoundPiece[] = [];
  let between = '';
  const markBetween = () => {
    pieces.push(...between.split(words).map((piece, n) => ({ text: piece, found: n % 2 === 1 })));
    between = '';
  };
  for (const piece of emojiPieces(text)) {
    const own = piece.kind === 'party' ? `:${piece.code}:` : piece.text;
    // A party emoji is marked whole, or the halves of its code would be words again.
    if (piece.kind === 'party' && own.search(words) >= 0) {
      markBetween();
      pieces.push({ text: own, found: true });
    } else between += own;
  }
  markBetween();
  return pieces.filter((piece) => piece.text !== '');
}
