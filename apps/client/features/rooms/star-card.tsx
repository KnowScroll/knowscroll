import { StyleSheet, View } from 'react-native';
import { ROOM_STARS_PER_CONSTELLATION, type RoomMessageStar } from '@knowscroll/contracts';
import { content, spacing } from '@knowscroll/design-tokens';
import { Icon, Text } from '@knowscroll/ui';
import { useChatPaper } from './chat-paper';

/**
 * "+1 star for the room" (R3 F4): what an answer carries when another member found it useful and that earned the room a star.
 * It says which of the constellation's seven it lit. It is not the answer's score and names nobody: who marked it is never said
 * (D-168), and nobody owns a star. Drawn under the answer it belongs to, for everyone who reads it.
 */
export function StarCard({ star }: { readonly star: RoomMessageStar }) {
  const paper = useChatPaper();
  const place = `${String(star.place)} of ${String(ROOM_STARS_PER_CONSTELLATION)}`;
  return (
    <View
      style={[paper.style, styles.card]}
      {...paper.surface}
      role="group"
      accessibilityLabel={`Plus one star for the room: an answer someone found useful. Star ${place}.`}
      testID="star-card"
    >
      <Icon name="star" size={18} color={content.ink} />
      <View style={styles.words}>
        <Text variant="ui">+1 star for the room</Text>
        <Text variant="metaS" color={content.ink2}>
          Someone found this answer useful. Star {place}.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    marginTop: spacing[1],
    alignSelf: 'flex-start',
  },
  words: { flexShrink: 1, gap: spacing[0] },
});
