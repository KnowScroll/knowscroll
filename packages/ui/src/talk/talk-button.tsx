import { StyleSheet, View } from 'react-native';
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
  /** A low outline, for what stands right under a message. A finger has as much room as on the others. */
  readonly small?: boolean;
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
  small = false,
  accessibilityHint,
  disabled = false,
  onPress,
  testID,
}: TalkButtonProps) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const ink = quiet ? theme.textQuiet : small ? theme.text : theme.pill.text;
  const paper = {
    backgroundColor: theme.pill.fill,
    borderColor: theme.pill.edge,
    boxShadow: theme.pill.shadow,
  };
  const words = (
    <>
      {icon === undefined ? null : <Icon name={icon} size={18} color={ink} />}
      <Text variant="uiS" color={ink} numberOfLines={1}>
        {label}
      </Text>
    </>
  );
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
      style={[styles.button, small ? styles.target : quiet ? null : paper, disabled ? styles.off : null, focus.style]}
    >
      {small ? <View style={[styles.outline, { borderColor: theme.textFaint }]}>{words}</View> : words}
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
  /** The room for a finger round the outline. */
  target: { paddingHorizontal: 0, borderWidth: 0 },
  outline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
    minHeight: 30,
    paddingHorizontal: spacing[3],
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  off: { opacity: opacity.disabled },
});
