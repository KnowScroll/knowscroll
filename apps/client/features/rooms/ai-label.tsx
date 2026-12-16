import { StyleSheet, View } from 'react-native';
import { content, radius, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { labelColoursOf } from './identity/room-emblem';
import { OrbitRing } from './orbit-ring';

/**
 * The label an AI inhabitant always carries ("AI · Skeptic"). It is a pill with words, so it
 * never relies on colour alone, and the screen-reader name says "AI, Skeptic" before any content.
 * The text comes from the server (the role's fixed label); a client cannot show an inhabitant
 * without it. It always wears the orbit ring (v3 R-8b, D-279): there is no way to draw this label without the ring, and the
 * ring has a name of its own for a screen reader. Among messages the pill has the resident's `colour` and the ring is in it (D-513);
 * elsewhere it is dark, with the ring beside it.
 */
export function AiLabel({
  label,
  testID,
  ringLabel,
  colour,
}: {
  readonly label: string;
  readonly testID?: string;
  /** What a screen reader says for the ring; a resident's says "resident, AI". */
  readonly ringLabel?: string;
  readonly colour?: string;
}) {
  const named = ringLabel === undefined ? {} : { label: ringLabel };
  const words = (ink: string) => (
    <Text variant={colour === undefined ? 'label' : 'monoXs'} color={ink}>
      {label}
    </Text>
  );
  const spoken = {
    accessible: true,
    accessibilityRole: 'text',
    accessibilityLabel: label.replace(/\s·\s/g, ', '),
    testID,
  } as const;
  if (colour === undefined)
    return (
      <View style={styles.row}>
        <OrbitRing {...named} />
        <View {...spoken} style={styles.pill}>
          {words(content.paper)}
        </View>
      </View>
    );
  const tag = labelColoursOf(colour);
  return (
    <View style={[styles.row, styles.tag, { backgroundColor: tag.fill }]} testID="ai-tag">
      <OrbitRing size={13} colour={tag.words} {...named} />
      <View {...spoken}>{words(tag.words)}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing['1.5'] },
  pill: {
    alignSelf: 'flex-start',
    minHeight: 26,
    justifyContent: 'center',
    paddingHorizontal: spacing['2.5'],
    borderRadius: radius.pill,
    backgroundColor: content.ink,
  },
  tag: { gap: spacing[1], minHeight: 20, paddingHorizontal: spacing['1.5'], borderRadius: 6 },
});
