import { StyleSheet } from 'react-native';
import { borderWidth, opacity, radius, spacing } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { Icon } from '../icons/icon';
import type { IconName } from '../icons/icon-paths';
import { PressScale } from '../motion';
import { Text } from '../text/text';
import { useTalkTheme } from './talk-theme';

export interface TalkButtonProps {
  readonly label: string;
  readonly icon?: IconName | undefined;
  /** Only words: the second choice beside a button. */
  readonly quiet?: boolean;
  /** Glass like the message box's +, for a small thing under a message. */
  readonly glass?: boolean;
  readonly accessibilityHint?: string | undefined;
  readonly disabled?: boolean;
  readonly onPress: () => void;
  readonly testID?: string;
}

/** A paper button that stands on Talk's ground, beside the messages: "Try again", "Send without it". */
export function TalkButton({
  label,
  icon,
  quiet = false,
  glass = false,
  accessibilityHint,
  disabled = false,
  onPress,
  testID,
}: TalkButtonProps) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const ink = quiet ? theme.textQuiet : glass ? theme.bar.text : theme.pill.text;
  const paper = {
    backgroundColor: theme.pill.fill,
    borderColor: theme.pill.edge,
    boxShadow: theme.pill.shadow,
  };
  return (
    <PressScale
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={[
        styles.button,
        quiet ? null : glass ? { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge } : paper,
        disabled ? styles.off : null,
        focus.style,
      ]}
    >
      {icon === undefined ? null : <Icon name={icon} size={18} color={ink} />}
      <Text variant="uiS" color={ink} numberOfLines={1}>
        {label}
      </Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    minHeight: 44,
    paddingHorizontal: spacing[4],
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    borderColor: 'transparent',
  },
  off: { opacity: opacity.disabled },
});
