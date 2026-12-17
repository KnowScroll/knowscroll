import { StyleSheet, View } from 'react-native';
import { opacity, radius, spacing, talkThemes, talkTiming, universe } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { linkPress } from '../display/link';
import { linkSemantics } from '../display/semantics';
import { Spinner } from '../feedback/spinner';
import { Icon } from '../icons/icon';
import type { IconName } from '../icons/icon-paths';
import { PressScale } from '../motion';
import { Text } from '../text/text';

const danger = talkThemes.sky.menu.danger;
const kinds = {
  /** The one main action of a card. */
  main: { fill: universe.cobalt, ink: universe.paper, line: 'transparent' },
  /** The way into a Reel or Scroll. */
  ink: { fill: universe.ink, ink: universe.paper, line: 'transparent' },
  plain: { fill: universe.paper, ink: universe.ink, line: universe.ink },
  danger: { fill: universe.paper, ink: danger, line: danger },
  /** Only words: the way back. */
  quiet: { fill: 'transparent', ink: universe.ink2, line: 'transparent' },
} as const;

export interface CardButtonProps {
  readonly label: string;
  /** When the name must say more than the words on it. */
  readonly accessibilityLabel?: string | undefined;
  readonly accessibilityHint?: string | undefined;
  readonly kind?: keyof typeof kinds;
  /** It goes somewhere: a real link on the web, with this address. */
  readonly href?: string | undefined;
  /** Smaller words, where two stand side by side on a narrow card. It is as high as the others. */
  readonly small?: boolean;
  /** It stands in a message, which is held for its menu: letting go of that hold is not a press of this. */
  readonly inMessage?: boolean;
  readonly icon?: IconName | undefined;
  /** Only its icon, in a circle: the words are its name. For a row of buttons that has no room for them all. */
  readonly round?: boolean;
  /** As wide as the card, and a little higher. */
  readonly wide?: boolean;
  readonly busy?: boolean;
  readonly busyLabel?: string | undefined;
  /** Not now: the button beside it is still at work. */
  readonly disabled?: boolean;
  readonly onPress: () => void;
  readonly testID?: string | undefined;
}

/** A button on a paper card of Talk. Paper stays paper on either ground, so it looks the same in both themes. */
export function CardButton({
  label,
  accessibilityLabel,
  accessibilityHint,
  kind = 'plain',
  href,
  small = false,
  inMessage = false,
  icon,
  round = false,
  wide = false,
  busy = false,
  busyLabel,
  disabled = false,
  onPress,
  testID,
}: CardButtonProps) {
  const look = kinds[kind];
  const focus = useFocusRing('onLight');
  const words = busy ? (busyLabel ?? label) : label;
  return (
    <PressScale
      {...focus.props}
      {...(href === undefined ? { accessibilityRole: 'button' as const, onPress } : linkSemantics(true))}
      {...(href === undefined ? null : linkPress({ href, onNavigate: onPress }))}
      {...(inMessage ? { onLongPress: () => undefined, delayLongPress: talkTiming.hold } : null)}
      row={wide}
      accessibilityLabel={busy ? words : (accessibilityLabel ?? words)}
      accessibilityHint={accessibilityHint}
      aria-busy={busy}
      aria-disabled={busy || disabled}
      disabled={busy || disabled}
      testID={testID}
      style={[
        styles.button,
        wide ? styles.wide : null,
        small ? styles.small : null,
        round ? styles.round : null,
        { backgroundColor: look.fill, borderColor: look.line },
        kind === 'main' ? styles.main : null,
        busy || disabled ? styles.busy : null,
        focus.style,
      ]}
    >
      {busy ? (
        <Spinner size={18} color={look.ink} />
      ) : icon === undefined ? null : (
        <Icon name={icon} size={18} color={look.ink} />
      )}
      {round ? null : (
        <View style={styles.words}>
          <Text variant={small ? 'uiS' : 'ui'} color={look.ink} align="center">
            {words}
          </Text>
        </View>
      )}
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
  small: { paddingHorizontal: spacing['3.5'] },
  round: { width: 44, paddingHorizontal: 0 },
  busy: { opacity: opacity.disabled },
  words: { flexShrink: 1 },
});
