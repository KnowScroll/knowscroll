import { useEffect, useRef } from 'react';
import { scopeOf, stageKeyOf } from './stage-keys';

/**
 * Listens on the window for the Universe's keys while `enabled` (the Universe screen is in front and nothing holds the
 * keyboard), whichever of the screen's own controls has focus (#932), and only while the keyboard is inside the element
 * `screen` gives: never on the tab bar, another screen or the page itself (WCAG 2.1.4). `take` is the controller's `key`:
 * true when it was the Universe's key, which then does not also scroll or type. The rules are in `stage-keys.ts`.
 */
export function useStageKeys(
  take: (name: string) => boolean,
  enabled: boolean,
  screen: () => HTMLElement | null,
): void {
  const latest = useRef({ take, screen });
  useEffect(() => {
    latest.current = { take, screen };
  });
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const root = latest.current.screen();
      if (root === null) return;
      const name = stageKeyOf(event, scopeOf(root));
      if (name !== null && latest.current.take(name)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
