import { StyleSheet, View } from 'react-native';
import { opacity, radius, spacing, talkThemes, universe } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { Spinner } from '../feedback/spinner';
import { Icon } from '../icons/icon';
import type { IconName } from '../icons/icon-paths';
import { PressScale } from '../motion';
import { Text } from '../text/text';

const danger = talkThemes.sky.menu.danger;
const kinds = {
  /** The one main action of a card. */
  main: { fill: universe.cobalt, ink: universe.paper, line: 'transparent' },
  plain: { fill: universe.paper, ink: universe.ink, line: universe.ink },
  danger: { fill: universe.paper, ink: danger, line: danger },
  /** Only words: the way back. */
  quiet: { fill: 'transparent', ink: universe.ink2, line: 'transparent' },
} as const;

export interface CardButtonProps {
  readonly label: string;
  /** When the name must say more than the words on it. */
  readonly accessibilityLabel?: string | undefined;
  readonly kind?: keyof typeof kinds;
  readonly icon?: IconName | undefined;
  /** As wide as the card, and a little higher. */
  readonly wide?: boolean;
  readonly busy?: boolean;
  readonly busyLabel?: string | undefined;
  readonly onPress: () => void;
  readonly testID?: string | undefined;
}

/** A button on a paper card of Talk. Paper stays paper on either ground, so it looks the same in both themes. */
export function CardButton({
  label,
  accessibilityLabel,
  kind = 'plain',
  icon,
  wide = false,
  busy = false,
  busyLabel,
  onPress,
  testID,
}: CardButtonProps) {
  const look = kinds[kind];
  const focus = useFocusRing('onLight');
  const words = busy ? (busyLabel ?? label) : label;
  return (
    <PressScale
      {...focus.props}
      row={wide}
      accessibilityRole="button"
      accessibilityLabel={busy ? words : (accessibilityLabel ?? words)}
      aria-busy={busy}
      disabled={busy}
      onPress={onPress}
      testID={testID}
      style={[
        styles.button,
        wide ? styles.wide : null,
        { backgroundColor: look.fill, borderColor: look.line },
        kind === 'main' ? styles.main : null,
        busy ? styles.busy : null,
        focus.style,
      ]}
    >
      {busy ? (
        <Spinner size={18} color={look.ink} />
      ) : icon === undefined ? null : (
        <Icon name={icon} size={18} color={look.ink} />
      )}
      <View style={styles.words}>
        <Text variant="ui" color={look.ink} align="center">
          {words}
        </Text>
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing[4],
    borderRadius: radius.pill,
    borderWidth: 2,
  },
  main: { boxShadow: '0px 4px 0px 0px #1B2FB8' },
  wide: { alignSelf: 'stretch', minHeight: 48 },
  busy: { opacity: opacity.disabled },
  words: { flexShrink: 1 },
});
