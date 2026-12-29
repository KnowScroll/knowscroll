import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import type { Way } from '@knowscroll/ui';

export interface CoverKeys {
  readonly onGo: (way: Way) => void;
  readonly onOpen: () => void;
  readonly onBack: () => void;
}

/** A native device has no keys to bind here: a cover has its swipes and its buttons, and the platform's Back is the encounter's. */
export function useCoverKeys(
  _rootRef: RefObject<ComponentRef<typeof View> | null>,
  _enabled: boolean,
  _keys: CoverKeys,
) {
  // Nothing to bind natively.
}
