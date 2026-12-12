import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { layout, spacing } from '@knowscroll/design-tokens';

/** A page of the room that scrolls on its own (the Feed, all the threads) and reads on a column, so a long list is never wider than a reading measure. */
export function PanelScroll({ children, testID }: { readonly children: ReactNode; readonly testID: string }) {
  return (
    <ScrollView contentContainerStyle={styles.scroll} testID={testID}>
      <View style={styles.column}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingBottom: spacing[8] },
  column: {
    gap: spacing[4],
    padding: layout.gutter,
    width: '100%',
    maxWidth: layout.measureDesktop,
    alignSelf: 'center',
  },
});
