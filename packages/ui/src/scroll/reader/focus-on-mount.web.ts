import { useEffect, type RefObject } from 'react';
import type { ViewInstance } from 'react-native';
import { elementOf } from '../../display/web-only';

/**
 * Web: focuses the element when it appears (or when `enabled` turns on, or becomes another number). The element carries
 * `tabIndex={-1}`, so it takes focus from a script and never joins the Tab order. A press that replaces
 * the button it was made on would otherwise drop focus to the page. Without `scrolls` the page stays where it is, for an element
 * that was just put in its place.
 */
export function useFocusOnMount(
  ref: RefObject<ViewInstance | null>,
  enabled: boolean | number = true,
  scrolls = true,
): void {
  useEffect(() => {
    if (!enabled) return;
    elementOf(ref.current)?.focus({ preventScroll: !scrolls });
  }, [ref, enabled, scrolls]);
}
