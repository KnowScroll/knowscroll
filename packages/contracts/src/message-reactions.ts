import { z } from 'zod';

/**
 * The five reactions of Talk (T3: Spark, Mind blown, Ha, Heart, Question; D-147). A client draws each of them itself, and
 * they come first in the bar and on a message.
 */
export const MESSAGE_REACTION_KINDS = ['spark', 'mind_blown', 'ha', 'heart', 'question'] as const;

/**
 * The emoji that have no character of their own (D-515). A text and a reaction hold their code, as `:party-parrot:`. A code
 * is never changed or taken away once people have used it.
 */
export const PARTY_EMOJI_CODES = [
  'party-parrot',
  'fast-parrot',
  'green-parrot',
  'parrot-left',
  'party-blob',
  'blob-conga',
  'blob-rainbow',
  'blob-party-hat',
  'blob-cheer',
  'blob-dance',
  'blob-wiggle',
  'blob-jam',
  'blob-bongo',
  'blob-drums',
  'blob-guitar',
  'blob-sax',
  'blob-maracas',
  'blob-bounce',
  'blob-roll',
  'blob-yes',
  'blob-no',
  'blob-laugh',
  'blob-love',
  'blob-kiss',
  'blob-couple',
  'blob-aww',
  'blob-pat',
  'blob-wave',
  'blob-salute',
  'blob-popcorn',
  'blob-cookie',
  'blob-think',
  'blob-work',
  'blob-cool',
  'blob-peek',
  'blob-eyeroll',
  'blob-shrug',
  'blob-cry',
  'blob-panic',
  'blob-scream',
  'blob-rage',
  'blob-fire',
  'blob-melt',
  'blob-sleep',
  'blob-goodnight',
  'blob-gift',
  'blob-happy',
  'happy-cat',
] as const;
export type PartyEmojiCode = (typeof PARTY_EMOJI_CODES)[number];

/**
 * A sign that is a picture by itself, or because the colour sign, a skin tone or a joiner follows. In the range where new emoji
 * get their places any picture counts, for an older phone does not know yet that a new one stands by itself.
 */
const SIGN = String.raw`(?:(?![\p{RI}\p{Emoji_Modifier}])\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FAFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=️|\p{Emoji_Modifier}|‍))️?\p{Emoji_Modifier}?`;
const JOINED = String.raw`(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?){0,3}`;
/** England, Scotland and Wales: the only emoji that are written with letters nobody sees. */
const TAGGED = String.raw`🏴\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}`;
const ONE_EMOJI = new RegExp(`^(?:\\p{RI}\\p{RI}|[0-9#*]\\uFE0F\\u20E3|${TAGGED}|${SIGN}${JOINED})$`, 'u');
const FIXED: ReadonlySet<string> = new Set([
  ...MESSAGE_REACTION_KINDS,
  ...PARTY_EMOJI_CODES.map((code) => `:${code}:`),
]);

/**
 * One reaction (D-516): one of the five, one emoji as its own character, or the code of a party emoji. Never words. This says
 * what an emoji looks like, so that a page can read one that is newer than itself. The server lets in only those that exist.
 */
export const MessageReactionKindSchema = z
  .string()
  .max(40)
  .refine((kind) => FIXED.has(kind) || ONE_EMOJI.test(kind));
export type MessageReactionKind = z.infer<typeof MessageReactionKindSchema>;

/** The most different reactions one message can have. One that is there can always be joined. */
export const MAX_REACTION_KINDS = 20;

const FIVE: readonly string[] = MESSAGE_REACTION_KINDS;
/** The five in their own order, then the others by character. It says nothing about who reacted first (D-147). */
export function compareReactionKinds(a: string, b: string): number {
  const [first, second] = [a, b].map((kind) => (FIVE.includes(kind) ? FIVE.indexOf(kind) : FIVE.length));
  if (first !== second) return first! - second!;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Said with a read of messages by a page that can draw emoji reactions. Without it the server leaves them out, so a page that
 * was open before D-516 still reads its chats.
 */
export const DrawsEmojiReactions = { emojiReactions: z.literal(true).optional() };
