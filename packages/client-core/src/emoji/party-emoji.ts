import { PARTY_EMOJI_CODES, type PartyEmojiCode } from '@knowscroll/contracts';

/** An emoji that has no character of its own: a message holds its code, as `:party-parrot:`, and the app draws it (D-515). */
export interface PartyEmoji {
  readonly code: string;
  /** What a screen reader says. */
  readonly name: string;
}

const NAMES: Readonly<Record<PartyEmojiCode, string>> = {
  'party-parrot': 'party parrot',
  'fast-parrot': 'fast party parrot',
  'green-parrot': 'green parrot',
  'parrot-left': 'party parrot looking left',
  'party-blob': 'party blob',
  'blob-conga': 'blobs in a conga line',
  'blob-rainbow': 'rainbow blob',
  'blob-party-hat': 'blob with a party hat',
  'blob-cheer': 'cheering blob',
  'blob-dance': 'dancing blob',
  'blob-wiggle': 'wiggling blob',
  'blob-jam': 'blob with headphones',
  'blob-bongo': 'blob playing bongos',
  'blob-drums': 'blob playing drums',
  'blob-guitar': 'blob playing guitar',
  'blob-sax': 'blob playing saxophone',
  'blob-maracas': 'blob with maracas',
  'blob-bounce': 'bouncing blob',
  'blob-roll': 'rolling blob',
  'blob-yes': 'nodding blob',
  'blob-no': 'blob shaking its head',
  'blob-laugh': 'laughing blob',
  'blob-love': 'blob in love',
  'blob-kiss': 'kissing blob',
  'blob-couple': 'two blobs kissing',
  'blob-aww': 'touched blob',
  'blob-pat': 'blob being patted',
  'blob-wave': 'waving blob',
  'blob-salute': 'saluting blob',
  'blob-popcorn': 'blob eating popcorn',
  'blob-cookie': 'blob eating a cookie',
  'blob-think': 'thinking blob',
  'blob-work': 'blob at a laptop',
  'blob-cool': 'blob with sunglasses',
  'blob-peek': 'blob peeking round a wall',
  'blob-eyeroll': 'blob rolling its eyes',
  'blob-shrug': 'shrugging blob',
  'blob-cry': 'crying blob',
  'blob-panic': 'panicking blob',
  'blob-scream': 'screaming blob',
  'blob-rage': 'raging blob',
  'blob-fire': 'blob on fire',
  'blob-melt': 'melting blob',
  'blob-sleep': 'sleeping blob',
  'blob-goodnight': 'blob saying good night',
  'blob-gift': 'blob with a present',
  'blob-happy': 'happy blob',
  'happy-cat': 'happy cat',
};

/** In the order the picker shows them. The picture of each is `packages/ui/assets/emoji/party/<code>.gif`. */
export const PARTY_EMOJI: readonly PartyEmoji[] = PARTY_EMOJI_CODES.map((code) => ({ code, name: NAMES[code] }));
