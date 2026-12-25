import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { borderWidth, spacing } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { Icon } from '../icons/icon';
import type { IconName } from '../icons/icon-paths';
import { Text } from '../text/text';
import { moveInMenu, pressInMenu } from './menu-keys';
import { useTalkTheme } from './talk-theme';

/** A card of actions: those of a held message (`HoldLayer`), and what a + offers (`PlusMenu`). The arrows go through it. */
export function MenuList({
  label = 'Message actions',
  children,
}: {
  readonly label?: string;
  readonly children: ReactNode;
}) {
  const theme = useTalkTheme();
  const onKeyDown = (event: unknown) => {
    const press = event as KeyboardEvent;
    if (moveInMenu(press.currentTarget as HTMLElement, press.key) || pressInMenu(press.target as HTMLElement, press))
      press.preventDefault();
  };
  return (
    <View
      style={[styles.list, { backgroundColor: theme.menu.fill, boxShadow: theme.menu.shadow }]}
      role="menu"
      accessibilityLabel={label}
      onKeyDown={onKeyDown}
    >
      <View>
        {children}
        {/* A line only ever stands between two actions: this takes the first one's out of sight. */}
        <View pointerEvents="none" style={[styles.firstLine, { backgroundColor: theme.menu.fill }]} />
      </View>
    </View>
  );
}

export interface MenuRowProps {
  readonly icon: IconName;
  readonly label: string;
  /** The key that does the same on a keyboard, shown at the end of the row ("R"). */
  readonly keyHint?: string;
  /** One short line under it, on what it does, or why it is off. */
  readonly detail?: string;
  /** What it does, only for a screen reader. */
  readonly hint?: string | undefined;
  /** It stands there and can't be used now. */
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly onPress: () => void;
  readonly testID?: string;
}

/** One action of the menu: a 48 px row with its icon and, on a keyboard, its key. */
export function MenuRow({
  icon,
  label,
  keyHint,
  detail,
  hint,
  disabled = false,
  danger = false,
  onPress,
  testID,
}: MenuRowProps) {
  const theme = useTalkTheme();
  const focus = useFocusRing('onLight');
  const color = disabled ? theme.menu.quiet : danger ? theme.menu.danger : theme.menu.text;
  return (
    <Pressable
      {...focus.props}
      role="menuitem"
      // A browser reads no hints, and why a row is off has to be heard everywhere.
      accessibilityLabel={disabled && detail !== undefined ? `${label}, ${detail}` : label}
      accessibilityHint={keyHint === undefined ? (disabled ? undefined : (detail ?? hint)) : `Key ${keyHint}`}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[styles.row, detail === undefined ? null : styles.tall, { borderTopColor: theme.menu.rule }, focus.style]}
    >
      <Icon name={icon} size={detail === undefined ? 20 : 22} color={color} />
      <View style={styles.rowLabel}>
        <Text variant="ui" color={color}>
          {label}
        </Text>
        {detail === undefined ? null : (
          <Text variant="meta" color={theme.menu.quiet}>
            {detail}
          </Text>
        )}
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
  firstLine: { position: 'absolute', top: 0, left: 0, right: 0, height: borderWidth.hairline },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderTopWidth: borderWidth.hairline,
  },
  tall: { paddingVertical: 11 },
  rowLabel: { flex: 1 },
});
