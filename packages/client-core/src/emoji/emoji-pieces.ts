import { movingCodeOf } from './moving-emoji';
import { PARTY_EMOJI, type PartyEmoji } from './party-emoji';

/** A run of a text: words as they were written, one party emoji, or one emoji of the world's own set. */
export type EmojiPiece =
  | { readonly kind: 'words'; readonly text: string }
  | ({ readonly kind: 'party' } & PartyEmoji)
  | {
      readonly kind: 'emoji';
      readonly text: string;
      /** The name of its moving picture, where there is one. */
      readonly moving?: string;
    };

/** More than this and it is an ordinary message, as in Slack. */
const MOST_BIG = 23;

const partyByCode = new Map(PARTY_EMOJI.map((emoji) => [emoji.code, emoji]));

/** One sign that is drawn as a picture: by itself, or because the colour sign, a skin tone or a joiner follows. */
const SIGN = String.raw`(?:(?!\p{RI})\p{Emoji_Presentation}(?!︎)️?|\p{Extended_Pictographic}(?=️|\p{Emoji_Modifier}|‍)️?)\p{Emoji_Modifier}?`;
const JOINED = String.raw`(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?)*`;
const TAGS = String.raw`(?:[\u{E0020}-\u{E007E}]+\u{E007F})?`;
const EMOJI = new RegExp(
  `:(${PARTY_EMOJI.map(({ code }) => code).join('|')}):|\\p{RI}\\p{RI}|[0-9#*]\\uFE0F\\u20E3|${SIGN}${JOINED}${TAGS}`,
  'gu',
);

/** Cuts a text into words and emoji. Put together again the pieces are the text, so nothing is lost or tidied. */
export function emojiPieces(text: string): readonly EmojiPiece[] {
  const pieces: EmojiPiece[] = [];
  let done = 0;
  for (const match of text.matchAll(EMOJI)) {
    if (match.index > done) pieces.push({ kind: 'words', text: text.slice(done, match.index) });
    const party = match[1] === undefined ? undefined : partyByCode.get(match[1]);
    const moving = party === undefined ? movingCodeOf(match[0]) : undefined;
    pieces.push(
      party === undefined
        ? { kind: 'emoji', text: match[0], ...(moving === undefined ? {} : { moving }) }
        : { kind: 'party', ...party },
    );
    done = match.index + match[0].length;
  }
  if (done < text.length) pieces.push({ kind: 'words', text: text.slice(done) });
  return pieces;
}

/** The emoji of a message that has nothing else in it, up to 23: those are drawn big. */
export function onlyEmoji(text: string): readonly EmojiPiece[] | undefined {
  const pieces = emojiPieces(text).filter((piece) => piece.kind !== 'words' || piece.text.trim() !== '');
  return pieces.length === 0 || pieces.length > MOST_BIG || pieces.some((piece) => piece.kind === 'words')
    ? undefined
    : pieces;
}

/** The text as it is said aloud: a party emoji by its name. The others a screen reader names by itself. */
export function spokenEmoji(text: string): string {
  let said = '';
  let afterParty = false;
  for (const piece of emojiPieces(text)) {
    const party = piece.kind === 'party';
    const next = party ? piece.name : piece.text;
    if (said !== '' && (party || afterParty) && !/\s$/u.test(said) && !/^[\s.,!?;:)]/u.test(next))
      said += party && afterParty ? ', ' : ' ';
    said += next;
    afterParty = party;
  }
  return said;
}

const written = (piece: EmojiPiece): string => (piece.kind === 'party' ? `:${piece.code}:` : piece.text);

/** The text in at most this many characters, ended with `…` when something was left out, and never with half an emoji. */
export function cutShort(text: string, most: number): string {
  if ([...text].length <= most) return text;
  let kept = '';
  let room = most - 1;
  for (const piece of emojiPieces(text)) {
    const characters = [...written(piece)];
    if (characters.length > room) {
      if (piece.kind === 'words') kept += characters.slice(0, room).join('');
      break;
    }
    kept += written(piece);
    room -= characters.length;
  }
  return `${kept.trimEnd()}…`;
}

const isHalf = (fits: (code: string) => boolean) => PARTY_EMOJI.some(({ code }) => fits(code));

/**
 * A text that the server cut short (`…`) in the middle of a party emoji's code, without that half. For previews, never for a
 * message. "…left: look" is words, so a first half must be longer than a common word or have a hyphen.
 */
export function tidyCut(text: string): string {
  return text
    .replace(/\s*:([a-z-]+)…$/u, (cut, half: string) => (isHalf((code) => code.startsWith(half)) ? '…' : cut))
    .replace(/^…([a-z-]+):\s*/u, (cut, half: string) =>
      (half.length > 4 || half.includes('-')) && isHalf((code) => code.endsWith(half)) ? '…' : cut,
    );
}
