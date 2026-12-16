import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState } from 'react-native';

/** How long a banner stays by itself. */
export const BANNER_STAYS_MS = 4000;

/** Whether the app is what the person looks at. */
export function useAppInFront(): boolean {
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setFront(state !== 'background'));
    return () => listener.remove();
  }, []);
  return front;
}

/**
 * Tells once when a banner has had its time (D-508). The clock stands still while it is `held` and while the app is behind
 * something else, and goes on from where it was. It starts again when `about` changes: another banner, or new words in it.
 */
export function useBannerClock(about: string | undefined, held: boolean, onOver: () => void): void {
  const front = useAppInFront();
  const over = useEffectEvent(onOver);
  const left = useRef({ about, ms: BANNER_STAYS_MS });
  const runs = about !== undefined && !held && front;
  useEffect(() => {
    if (left.current.about !== about) left.current = { about, ms: BANNER_STAYS_MS };
    if (!runs) return;
    const began = Date.now();
    const timer = setTimeout(over, left.current.ms);
    return () => {
      clearTimeout(timer);
      left.current.ms = Math.max(0, left.current.ms - (Date.now() - began));
    };
  }, [about, runs]);
}
