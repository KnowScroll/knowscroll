import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Platform, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Where the keyboard goes on when the button it was on is gone. Web only: a phone's screen reader finds its own next place. The
 * page never scrolls for it, because somebody with a mouse is moved too.
 */

const focusIsLost = (): boolean => document.activeElement === null || document.activeElement === document.body;

/** The first of the places that is still on the page takes it. */
export function takeLostFocus(...places: readonly (HostInstance | null)[]): void {
  if (Platform.OS !== 'web') return;
  for (const place of places)
    if (focusIsLost()) (place as unknown as HTMLElement | null)?.focus({ preventScroll: true });
}

/** Takes the focus when it is lost and `turn` is a new number; 0 is no turn. */
export function useTakesLostFocus(place: RefObject<HostInstance | null>, turn: number): void {
  useEffect(() => {
    if (turn > 0) takeLostFocus(place.current);
  }, [place, turn]);
}

/** For a place that has the focus and is no button: the browser's own ring would look like one. */
export const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as ViewStyle) : null;

/** Something that is no button and can have the focus: a heading, a row, a sentence. */
export function FocusPlace({
  turn,
  role,
  style,
  children,
}: {
  readonly turn: number;
  readonly role?: 'listitem';
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}) {
  const place = useRef<HostInstance>(null);
  useTakesLostFocus(place, turn);
  return (
    <View ref={place} role={role} tabIndex={-1} style={[style, noOutline]}>
      {children}
    </View>
  );
}
