import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { content } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';

/** Most changes are done before this, and a line that comes and goes at once is only a flicker. */
const SLOW_MS = 400;

/**
 * Something is opening over what is on the screen. Nothing is laid over the picture or the words (#1108): a slow change shows a thin line
 * at the top edge, and a screen reader hears `label` at once.
 */
export function OpeningLine({ label }: { readonly label: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.line} pointerEvents="none">
      {slow ? <View testID="opening-line" style={styles.bar} /> : null}
      <View role="status" accessibilityLiveRegion="polite" aria-busy style={styles.heard}>
        <Text variant="uiS">{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  bar: { flex: 1, backgroundColor: content.accent },
  heard: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
