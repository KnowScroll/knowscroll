import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { Button, IconButton, Text } from '@knowscroll/ui';

/** The sheet's words. A spark has no title and no count yet: it says what it is, and that opening it is how a universe begins. */
export const SPARK_KICKER = 'A spark';
export const SPARK_LINE = 'An invitation, not something you have. Opening it is how your universe begins.';

const GLASS = 'rgba(6,26,38,0.92)';
const GLASS_EDGE = 'rgba(255,255,255,0.15)';

/**
 * What a tap on a spark opens: the kicker, one calm line, and the one button that goes to Explore, where a read begins.
 * It writes nothing and neither does the button: Explore does what it always does. A close button and the Escape key put
 * it away. On the web the sheet takes the keyboard when it opens.
 */
export function SparkSheet({ onOpen, onClose }: { readonly onOpen: () => void; readonly onClose: () => void }) {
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
      testID="universe-spark-sheet"
      role="dialog"
      accessibilityLabel={SPARK_KICKER}
      {...(Platform.OS === 'web' ? { onKeyDown } : {})}
      style={styles.sheet}
    >
      <View style={styles.head}>
        <Text variant="label" color={space.label2}>
          {SPARK_KICKER}
        </Text>
        <IconButton icon="close" label="Close" variant="onSpace" onPress={onClose} testID="universe-spark-close" />
      </View>
      <Text variant="body" color="#ffffff">
        {SPARK_LINE}
      </Text>
      <View style={styles.action}>
        <Button label="Open" variant="space" onPress={onOpen} testID="universe-spark-open" />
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
  action: { alignItems: 'flex-start' },
});
