import { useEffect, type RefObject } from 'react';
import { AccessibilityInfo, type ViewInstance } from 'react-native';

/**
 * Native: moves the screen reader's focus to the view when it appears (or when `enabled` turns on, or becomes another number).
 * A press that replaces the button it was made on would otherwise leave focus nowhere.
 */
export function useFocusOnMount(
  ref: RefObject<ViewInstance | null>,
  enabled: boolean | number = true,
  _scrolls = true,
): void {
  useEffect(() => {
    if (!enabled || ref.current === null) return;
    AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
  }, [ref, enabled]);
}
