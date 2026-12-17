/** Searching the messages of Talk (D-511): how typed words are matched, and which part of a message is shown. */

import { decodePosition, encodePosition } from './cursors.js';

/** The words of what was typed, each once. A message has to have every one of them, in any order. */
export function searchWords(typed: string): readonly string[] {
  const words = new Map<string, string>();
  for (const word of typed.split(/\s+/u)) {
    const key = word.toLowerCase();
    if (word !== '' && !words.has(key)) words.set(key, word);
  }
  return [...words.values()];
}

/** A pattern that finds `word` anywhere in a text. `%`, `_` and `\` in the word stand for themselves. */
export const likePattern = (word: string): string => `%${word.replace(/[\\%_]/gu, '\\$&')}%`;

/** About two lines on a phone, and how much of it may stand before the word. */
const EXCERPT_LETTERS = 160;
const LETTERS_BEFORE = 40;
/** How far a cut may move to fall between two words. */
const CUT_MOVES = 20;

/** The part of `text` around the first of the words, on one line, cut between words where there is a space near. */
export function excerptOf(text: string, words: readonly string[]): string {
  const line = text.replace(/\s+/gu, ' ').trim();
  const letters = [...line];
  if (letters.length <= EXCERPT_LETTERS) return line;
  const anyWord = new RegExp(words.map((word) => word.replace(/[$()*+.?[\\\]^{|}]/gu, '\\$&')).join('|'), 'iu');
  const found = line.search(anyWord);
  const at = found < 0 ? 0 : [...line.slice(0, found)].length;
  let start = Math.max(0, Math.min(at - LETTERS_BEFORE, letters.length - EXCERPT_LETTERS));
  if (start > 0) {
    const space = letters.indexOf(' ', start);
    if (space >= 0 && space < Math.min(at, start + CUT_MOVES)) start = space + 1;
  }
  let end = Math.min(letters.length, start + EXCERPT_LETTERS);
  if (end < letters.length) {
    const space = letters.lastIndexOf(' ', end);
    if (space > end - CUT_MOVES) end = space;
  }
  return `${start > 0 ? '…' : ''}${letters.slice(start, end).join('')}${end < letters.length ? '…' : ''}`;
}

export interface TalkSearchPosition {
  /** When the last message of the page was sent, in milliseconds since the epoch. */
  readonly recordedMs: number;
  readonly messageId: string;
}

export const talkSearchCursor = {
  encode: (position: TalkSearchPosition) =>
    encodePosition('kts1', { number: position.recordedMs, uuid: position.messageId }),
  decode(token: string): TalkSearchPosition | undefined {
    const fields = decodePosition('kts1', token);
    // A time past the range of a Date cannot be queried; treat it as a position that does not exist.
    if (!fields || !Number.isFinite(new Date(fields.number).getTime())) return undefined;
    return { recordedMs: fields.number, messageId: fields.uuid };
  },
};
