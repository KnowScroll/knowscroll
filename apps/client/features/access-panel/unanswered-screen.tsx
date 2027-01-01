import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { ErrorState } from '@knowscroll/ui';

/** The server could not be asked. It does not say what the page is, because nobody knows yet who is looking. */
export function UnansweredScreen({ onRetry }: { readonly onRetry: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View role="main" style={[styles.ground, { paddingTop: insets.top + spacing[24] }]}>
      <ErrorState title="Can't reach KnowScroll" body="This page needs an answer from the server." onRetry={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: content.paper, paddingHorizontal: layout.gutter, alignItems: 'center' },
});
