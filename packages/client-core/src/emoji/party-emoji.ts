/** An emoji that has no character of its own: a message holds its code, as `:party-parrot:`, and the app draws it (D-515). */
export interface PartyEmoji {
  /** Never changed once people have used it: it stands in their messages. */
  readonly code: string;
  /** What a screen reader says. */
  readonly name: string;
}

/** In the order the picker shows them. The picture of each is `packages/ui/assets/emoji/party/<code>.gif`. */
export const PARTY_EMOJI: readonly PartyEmoji[] = [
  { code: 'party-parrot', name: 'party parrot' },
  { code: 'fast-parrot', name: 'fast party parrot' },
  { code: 'green-parrot', name: 'green parrot' },
  { code: 'parrot-left', name: 'party parrot looking left' },
  { code: 'party-blob', name: 'party blob' },
  { code: 'blob-conga', name: 'blobs in a conga line' },
  { code: 'blob-rainbow', name: 'rainbow blob' },
  { code: 'blob-party-hat', name: 'blob with a party hat' },
  { code: 'blob-cheer', name: 'cheering blob' },
  { code: 'blob-dance', name: 'dancing blob' },
  { code: 'blob-wiggle', name: 'wiggling blob' },
  { code: 'blob-jam', name: 'blob with headphones' },
  { code: 'blob-bongo', name: 'blob playing bongos' },
  { code: 'blob-drums', name: 'blob playing drums' },
  { code: 'blob-guitar', name: 'blob playing guitar' },
  { code: 'blob-sax', name: 'blob playing saxophone' },
  { code: 'blob-maracas', name: 'blob with maracas' },
  { code: 'blob-bounce', name: 'bouncing blob' },
  { code: 'blob-roll', name: 'rolling blob' },
  { code: 'blob-yes', name: 'nodding blob' },
  { code: 'blob-no', name: 'blob shaking its head' },
  { code: 'blob-laugh', name: 'laughing blob' },
  { code: 'blob-love', name: 'blob in love' },
  { code: 'blob-kiss', name: 'kissing blob' },
  { code: 'blob-couple', name: 'two blobs kissing' },
  { code: 'blob-aww', name: 'touched blob' },
  { code: 'blob-pat', name: 'blob being patted' },
  { code: 'blob-wave', name: 'waving blob' },
  { code: 'blob-salute', name: 'saluting blob' },
  { code: 'blob-popcorn', name: 'blob eating popcorn' },
  { code: 'blob-cookie', name: 'blob eating a cookie' },
  { code: 'blob-think', name: 'thinking blob' },
  { code: 'blob-work', name: 'blob at a laptop' },
  { code: 'blob-cool', name: 'blob with sunglasses' },
  { code: 'blob-peek', name: 'blob peeking round a wall' },
  { code: 'blob-eyeroll', name: 'blob rolling its eyes' },
  { code: 'blob-shrug', name: 'shrugging blob' },
  { code: 'blob-cry', name: 'crying blob' },
  { code: 'blob-panic', name: 'panicking blob' },
  { code: 'blob-scream', name: 'screaming blob' },
  { code: 'blob-rage', name: 'raging blob' },
  { code: 'blob-fire', name: 'blob on fire' },
  { code: 'blob-melt', name: 'melting blob' },
  { code: 'blob-sleep', name: 'sleeping blob' },
  { code: 'blob-goodnight', name: 'blob saying good night' },
  { code: 'blob-gift', name: 'blob with a present' },
  { code: 'blob-happy', name: 'happy blob' },
  { code: 'happy-cat', name: 'happy cat' },
];
