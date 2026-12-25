import { useRef } from 'react';
import { StyleSheet, type HostInstance } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Icon, PressScale, useFocusOnMount, useFocusRing, useTalkTheme } from '@knowscroll/ui';

/** Talk's search button, beside its +. */
export function SearchButton({
  onPress,
  justClosed = false,
}: {
  readonly onPress: () => void;
  /** The search has just given its place back to the list: the keyboard's focus goes to where it began. */
  readonly justClosed?: boolean;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const button = useRef<HostInstance>(null);
  useFocusOnMount(button, justClosed);
  return (
    <PressScale
      {...focus.props}
      ref={button}
      accessibilityRole="button"
      accessibilityLabel="Search Talk"
      onPress={onPress}
      testID="talk-search"
      style={[styles.button, { backgroundColor: theme.pill.fill }, focus.style]}
    >
      <Icon name="search" size={20} strokeWidth={2.4} color={universe.ink} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
