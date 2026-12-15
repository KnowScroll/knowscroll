import type { NativeSyntheticEvent, TargetedEvent } from 'react-native';

/**
 * Whether a focus event is the keyboard's. A press, and a dialog that opens under one, give the focus to a button too: the
 * web's `:focus-visible` tells them apart. Anywhere else every focus counts.
 */
export function keyboardFocus(event: NativeSyntheticEvent<TargetedEvent> | undefined): boolean {
  const node = event?.target as unknown as { matches?: (selector: string) => boolean } | null | undefined;
  return typeof node?.matches === 'function' ? node.matches(':focus-visible') : true;
}
