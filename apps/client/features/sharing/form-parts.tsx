import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { useTypeStyle } from '@knowscroll/ui';

/** The style of a text box of the share sheet: a ruled box with the body type. */
export function useInputStyle() {
  const type = useTypeStyle('bodyS');
  return [styles.input, { fontFamily: type.fontFamily, fontSize: type.fontSize, lineHeight: type.lineHeight }];
}

/** The row that says the server has it, with the way to what was made. It is announced when it appears. */
export function Receipt({ children }: { readonly children: ReactNode }) {
  return (
    <View style={styles.receipt} accessibilityLiveRegion="polite">
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 48,
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    color: content.ink,
    backgroundColor: content.paper,
  },
  receipt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
    padding: spacing[3],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.md,
    backgroundColor: content.freshTint,
  },
});
