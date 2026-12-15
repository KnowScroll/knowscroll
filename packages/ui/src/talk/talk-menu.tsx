import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { borderWidth, spacing } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { Icon } from '../icons/icon';
import type { IconName } from '../icons/icon-paths';
import { Text } from '../text/text';
import { useTalkTheme } from './talk-theme';

/** The actions of a held message, on a card under it (`HoldLayer`). */
export function MenuList({ children }: { readonly children: ReactNode }) {
  const theme = useTalkTheme();
  return (
    <View
      style={[styles.list, { backgroundColor: theme.menu.fill, boxShadow: theme.menu.shadow }]}
      role="menu"
      accessibilityLabel="Message actions"
    >
      <View style={styles.rows}>{children}</View>
    </View>
  );
}

export interface MenuRowProps {
  readonly icon: IconName;
  readonly label: string;
  /** The key that does the same on a keyboard, shown at the end of the row ("R"). */
  readonly keyHint?: string;
  readonly danger?: boolean;
  readonly onPress: () => void;
  readonly testID?: string;
}

/** One action of the menu: a 48 px row with its icon and, on a keyboard, its key. */
export function MenuRow({ icon, label, keyHint, danger = false, onPress, testID }: MenuRowProps) {
  const theme = useTalkTheme();
  const focus = useFocusRing('onLight');
  const color = danger ? theme.menu.danger : theme.menu.text;
  return (
    <Pressable
      {...focus.props}
      role="menuitem"
      accessibilityLabel={label}
      accessibilityHint={keyHint === undefined ? undefined : `Key ${keyHint}`}
      onPress={onPress}
      testID={testID}
      style={[styles.row, { borderTopColor: theme.menu.rule }, focus.style]}
    >
      <Icon name={icon} size={20} color={color} />
      <View style={styles.rowLabel}>
        <Text variant="ui" color={color}>
          {label}
        </Text>
      </View>
      {keyHint === undefined ? null : (
        <Text variant="monoXs" color={color}>
          {keyHint}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: 20, paddingHorizontal: spacing[4], paddingVertical: spacing[1], overflow: 'hidden' },
  /** Takes the line over the first row out of sight: a line only ever stands between two. */
  rows: { marginTop: -borderWidth.hairline },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderTopWidth: borderWidth.hairline,
  },
  rowLabel: { flex: 1 },
});
