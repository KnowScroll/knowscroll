import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { opacity, radius, spacing, universe } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { Icon } from '../icons/icon';
import { PressScale } from '../motion';
import { Text } from '../text/text';

export interface CardRowProps {
  /** A face, a world or an icon. */
  readonly leading?: ReactNode;
  readonly label: string;
  readonly detail?: string | undefined;
  /** It is one of several that can be picked: it has a mark at its end, and this is whether it is picked. */
  readonly checked?: boolean | undefined;
  /** Only one of them can be picked. */
  readonly one?: boolean | undefined;
  /** Why it can't be picked, at its end. The row is no button then. */
  readonly note?: string | undefined;
  readonly disabled?: boolean;
  readonly onPress?: (() => void) | undefined;
  readonly testID?: string | undefined;
}

/** A row to press on a paper card of Talk: what it is, a name, and a quieter line. Lines between rows are the list's. */
export function CardRow({
  leading,
  label,
  detail,
  checked,
  one = false,
  note,
  disabled = false,
  onPress,
  testID,
}: CardRowProps) {
  const focus = useFocusRing('onLight');
  const name = detail === undefined ? label : `${label}, ${detail}`;
  const words = (
    <View style={styles.words}>
      <Text variant="ui" color={universe.ink} numberOfLines={2}>
        {label}
      </Text>
      {detail === undefined ? null : (
        <Text variant="meta" color={universe.ink2}>
          {detail}
        </Text>
      )}
    </View>
  );
  if (note !== undefined)
    return (
      <View role="group" accessibilityLabel={`${name}. ${note}`} testID={testID} style={styles.row}>
        <View style={styles.away}>{leading}</View>
        {words}
        <Text variant="meta" color={universe.ink2}>
          {note}
        </Text>
      </View>
    );
  return (
    <PressScale
      {...focus.props}
      row
      accessibilityRole={checked === undefined ? 'button' : one ? 'radio' : 'checkbox'}
      accessibilityLabel={name}
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[styles.row, disabled ? styles.disabled : null, focus.style]}
    >
      {leading}
      {words}
      {checked === undefined ? null : (
        <View style={[styles.mark, checked ? styles.marked : null]}>
          {checked ? <Icon name="check" size={16} color={universe.paper} /> : null}
        </View>
      )}
    </PressScale>
  );
}

/** The line between two rows of a card. */
export const cardRule = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(21,48,42,0.12)' } as const;

const styles = StyleSheet.create({
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3.5'],
    paddingVertical: spacing[2],
    borderRadius: radius.md,
  },
  disabled: { opacity: opacity.disabled },
  words: { flex: 1 },
  away: { opacity: opacity.disabled },
  mark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: universe.ink2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marked: { borderColor: universe.cobalt, backgroundColor: universe.cobalt },
});
