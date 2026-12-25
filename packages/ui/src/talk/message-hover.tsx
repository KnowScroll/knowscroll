import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type PointerEvent } from 'react-native';
import { spacing } from '@knowscroll/design-tokens';
import { IconButton } from '../actions/icon-button';
import { keyboardFocus } from '../display/keyboard-focus';
import { useTalkTheme } from './talk-theme';

export interface MessageHoverProps {
  /** The side the message sits on; ⋯ stands on the other. */
  readonly side: 'start' | 'end';
  /** Names the button, with whose message it is. */
  readonly label: string;
  readonly hint?: string | undefined;
  readonly onOptions: () => void;
  readonly menuOpen: boolean;
  readonly testID: string;
  readonly children: ReactNode;
}

/**
 * A message and its ⋯, as one region for the pointer: the button comes when the pointer is over the message and stays
 * while it moves to the button and while the menu is open (#703). The keyboard finds it too. A finger holds the message
 * instead and never sees it. The space between the two belongs to the button, so there is no gap to fall through.
 */
export function MessageHover({ side, label, hint, onOptions, menuOpen, testID, children }: MessageHoverProps) {
  const theme = useTalkTheme();
  const [over, setOver] = useState(false);
  const [focused, setFocused] = useState(false);
  const shown = over || focused || menuOpen;
  const button = (
    <View
      // Out of sight it lets a finger through. (A phone's own screen reader presses it where it is, so there it stays.)
      pointerEvents={shown || Platform.OS !== 'web' ? 'auto' : 'none'}
      style={[side === 'start' ? styles.after : styles.before, { opacity: shown ? 1 : 0 }]}
      testID={`${testID}-options`}
    >
      <IconButton
        icon="more"
        label={label}
        accessibilityHint={hint}
        variant="onSpace"
        surface={theme.surface}
        size={44}
        onPress={onOptions}
        onFocus={(event) => setFocused(keyboardFocus(event))}
        onBlur={() => setFocused(false)}
        testID={`${testID}-options-button`}
      />
    </View>
  );
  return (
    <View
      style={styles.row}
      onPointerEnter={(event: PointerEvent) => setOver(event.nativeEvent.pointerType === 'mouse')}
      onPointerLeave={() => setOver(false)}
      testID={testID}
    >
      {side === 'end' ? button : null}
      {children}
      {side === 'start' ? button : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%' },
  before: { paddingRight: spacing['2.5'] },
  after: { paddingLeft: spacing['2.5'] },
});
