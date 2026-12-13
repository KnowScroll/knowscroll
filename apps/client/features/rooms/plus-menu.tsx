import { Pressable, StyleSheet, View } from 'react-native';
import { borderWidth, content, spacing } from '@knowscroll/design-tokens';
import { BottomSheet, Icon, Text, type IconName } from '@knowscroll/ui';

function Choice({
  icon,
  label,
  detail,
  onPress,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly detail: string;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  return (
    <Pressable role="button" onPress={onPress} style={styles.row} testID={testID}>
      <View style={styles.glyph} aria-hidden>
        <Icon name={icon} size={20} color={content.ink} />
      </View>
      <View style={styles.text}>
        <Text variant="ui">{label}</Text>
        <Text variant="metaS" color={content.ink2}>
          {detail}
        </Text>
      </View>
      <Icon name="forward" size={16} color={content.ink2} />
    </Pressable>
  );
}

/**
 * The "+" in the message box (V5_P04): what a person can add to the room. Share a Reel or Scroll, and a new thread for a side topic.
 * Nothing else is offered yet: What if, Continue and Activities are not part of this build, and a choice that does nothing is not drawn.
 */
export function PlusMenu({
  visible,
  onClose,
  onShare,
  onNewThread,
}: {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onShare: () => void;
  readonly onNewThread: () => void;
}) {
  return (
    <BottomSheet visible={visible} title="Add to the room" onClose={onClose} testID="plus-menu">
      <View style={styles.list}>
        <Choice
          icon="scroll"
          label="Share a Reel or Scroll"
          detail="From Keep, or one you just finished"
          onPress={onShare}
          testID="plus-share"
        />
        <Choice
          icon="talk"
          label="New thread"
          detail="Give a side topic its own place"
          onPress={onNewThread}
          testID="plus-thread"
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing[1] },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderBottomWidth: borderWidth.hairline,
    borderBottomColor: content.rule,
  },
  glyph: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: spacing['0.5'] },
});
