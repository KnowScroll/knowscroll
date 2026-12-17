import { Image, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { spacing, type TypeRole } from '@knowscroll/design-tokens';
import { useTypeStyle } from '../text/text';
import { useEmoji, type EmojiLook } from './emoji-setting';
import { MovingEmoji } from './moving-emoji';
import { partyPictures } from './party-pictures';
import { StillEmoji } from './still-emoji';

/** One emoji in a square of this size. It moves, unless the person wants it still. */
export function Emoji({ look, size }: { readonly look: EmojiLook; readonly size: number }) {
  const { moving } = useEmoji();
  if (look.party !== undefined) {
    const pictures = partyPictures[look.party.code];
    return pictures === undefined ? null : (
      <Image
        source={moving ? pictures.moving : pictures.still}
        accessibilityRole="image"
        accessibilityLabel={look.party.name}
        resizeMode="contain"
        style={{ width: size, height: size }}
        testID={`party-${look.party.code}`}
      />
    );
  }
  return moving && look.moving !== undefined ? (
    // Another one, or another size, begins anew with its still emoji.
    <MovingEmoji key={`${look.moving} ${String(size)}`} text={look.text} url={look.moving} size={size} />
  ) : (
    <StillEmoji text={look.text} size={size} />
  );
}

/** One message can hold a thousand emoji. After this many of those that move, the rest of its emoji are letters. */
const MOST_MOVING = 30;

/**
 * The words of a text with its emoji drawn, inside a `Text` of the same type role. An emoji that does not move stays a letter
 * among the others, and a text without any stays one run of words.
 */
export function EmojiWords({ variant, children }: { readonly variant: TypeRole; readonly children: string }) {
  const { cut, moving } = useEmoji();
  const { fontSize } = useTypeStyle(variant);
  const size = Math.round(fontSize * 1.5);
  const all = cut(children);
  const moves = (piece: string | EmojiLook) => moving && typeof piece !== 'string' && piece.moving !== undefined;
  const drawn = new Set(all.flatMap((piece, n) => (moves(piece) ? [n] : [])).slice(0, MOST_MOVING));
  const pieces = all.map((piece, n) =>
    typeof piece === 'string' || piece.party !== undefined || drawn.has(n) ? piece : piece.text,
  );
  if (pieces.every((piece) => typeof piece === 'string')) return children;
  return pieces.map((piece, n) =>
    typeof piece === 'string' ? (
      piece
    ) : (
      <View key={n} style={[styles.inText, { width: size, height: size }, onLine(fontSize)]}>
        <Emoji look={piece} size={size} />
      </View>
    ),
  );
}

/** How big they are in a message with nothing else in it: one, a few, or many. */
const bigSize = (count: number): number => (count === 1 ? 76 : count <= 3 ? 58 : 40);

/** A message that has only emoji: no bubble, and the fewer there are the bigger they are. */
export function BigEmoji({ looks, mine }: { readonly looks: readonly EmojiLook[]; readonly mine: boolean }) {
  const size = bigSize(looks.length);
  return (
    <View style={[styles.big, mine ? styles.end : null]} testID="big-emoji">
      {looks.map((look, n) => (
        <Emoji key={n} look={look} size={size} />
      ))}
    </View>
  );
}

/** On the web it stands a little under the line and takes no more height than the words do, so lines keep their distance. */
const onLine = (fontSize: number): ViewStyle | null =>
  Platform.OS === 'web'
    ? ({
        verticalAlign: `${String(-Math.round(fontSize * 0.4))}px`,
        marginVertical: -Math.round(fontSize * 0.2),
      } as unknown as ViewStyle)
    : null;

const styles = StyleSheet.create({
  inText: { marginHorizontal: 1 },
  big: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[1], paddingVertical: spacing[1], maxWidth: 440 },
  end: { justifyContent: 'flex-end' },
});
