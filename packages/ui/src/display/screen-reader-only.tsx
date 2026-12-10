import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Words for assistive tech alone: in the accessibility tree, out of sight. A one-pixel box that clips its content, the
 * usual technique on the web; a native screen reader reads an element whatever its size.
 */
export function ScreenReaderOnly({ children }: { readonly children: ReactNode }) {
  return <View style={screenReaderOnly.hidden}>{children}</View>;
}

/** The same box as a style, for a view that must carry its own props (a live region that is also found by its test id). */
export const screenReaderOnly = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, margin: -1, overflow: 'hidden' },
});
