import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';

/**
 * The clock and the battery of the phone: light on a dark ground, dark on a pale one, from when the screen is in front. `undefined` leaves
 * them to a part of the screen that knows its own ground.
 */
export function useStatusIcons(style: 'light' | 'dark' | undefined): void {
  useFocusEffect(
    useCallback(() => {
      if (style !== undefined) setStatusBarStyle(style);
    }, [style]),
  );
}
