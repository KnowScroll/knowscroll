import { useEffect, useRef } from 'react';
import { dialogIsOpen, stageKeyOf } from './stage-keys';

/**
 * Listens on the window for the Universe's keys while `enabled` (the Universe screen is in front and nothing holds the
 * keyboard), whichever of its own controls has focus (#932). `take` is the controller's `key`: true when it was the
 * Universe's key, which then does not also scroll or type. The rules are in `stage-keys.ts`.
 */
export function useStageKeys(take: (name: string) => boolean, enabled: boolean): void {
  const latest = useRef(take);
  useEffect(() => {
    latest.current = take;
  });
  useEffect(() => {
    if (!enabled) return;
    const page = { dialogOpen: () => dialogIsOpen(document) };
    const onKeyDown = (event: KeyboardEvent) => {
      const name = stageKeyOf(event, page);
      if (name !== null && latest.current(name)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
