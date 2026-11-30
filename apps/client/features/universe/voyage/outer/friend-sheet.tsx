import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { Button, IconButton, Text } from '@knowscroll/ui';

/** What the card says above the friend's name. It says nothing of what the friend shares: the roster does not know. */
export const FRIEND_KICKER = 'Another universe';

const GLASS = 'rgba(6,26,38,0.92)';
const GLASS_EDGE = 'rgba(255,255,255,0.15)';

/**
 * What a tap on a friend's bubble at the outer stop opens (Round 7.3, "Another universe"): the friend's name and the one
 * action, Visit, which is what the tap did before (the visit's own crossing film plays). Opening it writes nothing. A close
 * button and Escape put it away; Escape is heard here and goes no further, so it never also leaves the stop. On the web the
 * card takes the keyboard when it opens, and the screen gives it back to the bubble that opened it.
 */
export function FriendSheet({
  name,
  onVisit,
  onClose,
}: {
  readonly name: string;
  readonly onVisit: () => void;
  readonly onClose: () => void;
}) {
  const dialog = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const element = dialog.current as unknown as HTMLElement | null;
    if (element) {
      element.tabIndex = -1;
      element.focus();
    }
  }, []);
  const onKeyDown: NonNullable<ViewProps['onKeyDown']> = (event) => {
    if (!('key' in event.nativeEvent) || event.nativeEvent.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };
  return (
    <View
      ref={dialog}
      testID="outer-friend-sheet"
      role="dialog"
      accessibilityLabel={`${FRIEND_KICKER}, ${name}`}
      {...(Platform.OS === 'web' ? { onKeyDown } : {})}
      style={styles.sheet}
    >
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text variant="label" color={space.label2}>
            {FRIEND_KICKER}
          </Text>
          <Text variant="title" heading={2} color="#ffffff" testID="outer-friend-name">
            {name}
          </Text>
        </View>
        <IconButton icon="close" label="Close" variant="onSpace" onPress={onClose} testID="outer-friend-close" />
      </View>
      <View style={styles.action}>
        <Button label="Visit" variant="space" onPress={onVisit} testID="outer-friend-visit" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: GLASS,
    borderColor: GLASS_EDGE,
    borderWidth: 1,
    borderRadius: 24,
    padding: spacing[4],
    gap: spacing[3],
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[3] },
  headText: { flex: 1, minWidth: 0 },
  action: { alignItems: 'flex-start' },
});
