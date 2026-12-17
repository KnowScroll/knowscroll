import { useRef } from 'react';
import { StyleSheet, type HostInstance } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Icon, PressScale, useFocusOnMount, useFocusRing, useTalkTheme } from '@knowscroll/ui';

/** Puts Talk's list away, where it stands beside an open chat (#1055). */
export function HideListButton({
  onPress,
  justShown,
}: {
  readonly onPress: () => void;
  /** The list was brought back just now: the keyboard's focus goes to the button that puts it away. */
  readonly justShown: boolean;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const button = useRef<HostInstance>(null);
  useFocusOnMount(button, justShown, false);
  return (
    <PressScale
      {...focus.props}
      ref={button}
      accessibilityRole="button"
      accessibilityLabel="Hide the chat list"
      onPress={onPress}
      testID="talk-hide-list"
      style={[styles.button, { backgroundColor: theme.pill.fill }, focus.style]}
    >
      <Icon name="sideColumn" size={20} strokeWidth={2.2} color={universe.ink} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
