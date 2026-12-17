import { emojiPieces } from './emoji-pieces';
import { PARTY_EMOJI } from './party-emoji';

/** The first of the letters that no language uses. The app has a font in which they are blank and as wide as an emoji (D-515). */
const FIRST = 0xe000;
const letterOf = new Map(PARTY_EMOJI.map(({ code }, n) => [code, String.fromCharCode(FIRST + n)]));
const LETTERS = new RegExp(
  `[${String.fromCharCode(FIRST)}-${String.fromCharCode(FIRST + PARTY_EMOJI.length - 1)}]`,
  'gu',
);

/**
 * A message as it stands in the box of a browser: each party emoji is one blank letter, with its picture drawn over it, so the
 * cursor and the Delete key treat it as the one thing it looks like. What is sent and kept as a draft has the codes.
 */
export const boxText = (message: string): string =>
  emojiPieces(message)
    // Such a letter from somewhere else (a font of icons) means nothing here, and must not become an emoji.
    .map((piece) =>
      piece.kind === 'party' ? (letterOf.get(piece.code) ?? '') : piece.text.replace(LETTERS, '\u{fffd}'),
    )
    .join('');

/** What the box holds, as a message: every blank letter is a code again. */
export const messageText = (box: string): string =>
  box.replace(LETTERS, (letter) => `:${PARTY_EMOJI[letter.charCodeAt(0) - FIRST]?.code ?? ''}:`);

/** A whole code that ends at the cursor (`:tada:`) as its emoji. Like the list, it never takes a time or an address for one. */
export function turnCode(
  text: string,
  caret: number,
  emojiOf: (code: string) => string | undefined,
): { readonly text: string; readonly caret: number } {
  const code = /(?:^|[^\p{L}\p{N}:/.]):([a-z0-9_+-]{1,60}):$/u.exec(text.slice(0, caret))?.[1];
  const emoji = code === undefined ? undefined : emojiOf(code);
  if (code === undefined || emoji === undefined) return { text, caret };
  const start = caret - code.length - 2;
  return { text: text.slice(0, start) + emoji + text.slice(caret), caret: start + emoji.length };
}
