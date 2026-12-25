import { Pressable, StyleSheet, View } from 'react-native';
import { callTagWords } from '@knowscroll/client-core';
import type { ThreadCall } from '@knowscroll/contracts';
import { radius, spacing, target, universe } from '@knowscroll/design-tokens';
import { Icon, Text, useFocusRing } from '@knowscroll/ui';

/**
 * The small chip on a part's row, while its call has something to say. It brings the call to the end of the chat, also when it
 * was put away. It takes a full touch around it.
 */
export function CallChip({ call, onOpen }: { readonly call: ThreadCall; readonly onOpen: () => void }) {
  const focus = useFocusRing('onLight');
  const words = callTagWords(call);
  if (words === undefined) return null;
  return (
    <Pressable
      {...focus.props}
      role="button"
      accessibilityLabel={`${words}. Open the call before Part ${String(call.part)}`}
      onPress={onOpen}
      style={[styles.touch, focus.style]}
      testID={`call-chip-${String(call.part)}`}
    >
      <View style={styles.tag}>
        <Icon name="callIt" size={14} color={universe.ink} />
        <Text variant="metaS" color={universe.ink}>
          {words}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touch: { minHeight: target.minimum, justifyContent: 'center', borderRadius: radius.pill },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
    minHeight: 26,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    backgroundColor: universe.focus,
    boxShadow: `inset 0px 0px 0px 1.3px ${universe.ink}`,
  },
});
