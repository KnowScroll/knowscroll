import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import type { View } from 'react-native';
import { wayOfKey } from '@knowscroll/ui';
import type { CoverKeys } from './cover-keys';

/** Keys typed into a field, or pressed with a modifier, are not the cover's. */
function ownsKey(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return true;
  return !(target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

/**
 * The covers' keys on the web: the arrows, J and K go where a swipe goes, Enter opens the cover and Esc is Back. Every one of them also
 * has a button on the cover.
 */
export function useCoverKeys(rootRef: RefObject<ComponentRef<typeof View> | null>, enabled: boolean, keys: CoverKeys) {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  useEffect(() => {
    const root = rootRef.current as unknown as HTMLElement | null;
    if (!enabled || !root) return;
    const onKey = (event: KeyboardEvent) => {
      if (!ownsKey(event) || event.defaultPrevented || event.repeat) return;
      const target = event.target instanceof HTMLElement ? event.target : undefined;
      // Keys are the covers' only while focus is on the page itself or inside the covers: a tab of the app's rail, a
      // switch or a sheet keeps its own keys, so Enter there never opens a Scroll the person did not choose.
      if (target && target !== document.body && !root.contains(target)) return;
      const way = wayOfKey(event.key);
      if (way !== undefined) latest.current.onGo(way);
      // Enter on a focused button presses that button; anywhere else it opens the cover.
      else if (event.key === 'Enter' && !target?.closest('button, a, [role="button"], [role="link"]'))
        latest.current.onOpen();
      else if (event.key === 'Escape') latest.current.onBack();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rootRef, enabled]);
}
