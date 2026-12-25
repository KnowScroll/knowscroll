import { StyleSheet, View } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { Icon, Text } from '@knowscroll/ui';

/**
 * Who can read what was already said (D-510). It stands on paper wherever somebody is asked into a thread: for the one who
 * asks and for the one who is asked.
 */
export function ReadsEverything({ lead, words }: { readonly lead?: string; readonly words: string }) {
  return (
    <View style={styles.box} testID="reads-everything">
      <Icon name="eye" size={20} color={universe.ink} />
      <Text variant="notice" color={universe.ink} style={styles.words}>
        {lead === undefined ? null : (
          <Text variant="uiS" color={universe.ink}>
            {`${lead} `}
          </Text>
        )}
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['2.5'],
    padding: spacing['3.5'],
    borderRadius: radius.card,
    backgroundColor: universe.paper2,
  },
  words: { flex: 1 },
});
