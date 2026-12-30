import { useEffect, type RefObject } from 'react';
import { AppState } from 'react-native';
import type { Motion } from './motion';

/**
 * Native: lets time pass for a Scroll while the app is in front and nothing lies over the page (`running`). A phone shows nothing that
 * moves for ever by this clock, so it stands still as soon as everything has arrived, until the motion wakes it.
 */
export function useClock(motion: Motion, _page: RefObject<unknown>, running: boolean): void {
  useEffect(() => {
    if (!running) return undefined;
    let asked = 0;
    let last = 0;
    const wake = () => {
      if (asked === 0) asked = requestAnimationFrame(frame);
    };
    const frame = (now: number) => {
      asked = 0;
      const passed = last === 0 ? 0 : (now - last) / 1000;
      last = 0;
      if (AppState.currentState !== 'active') return;
      motion.step(passed);
      if (motion.arrived()) return;
      last = now;
      wake();
    };
    const unclocked = motion.clocked(wake);
    const app = AppState.addEventListener('change', wake);
    wake();
    return () => {
      unclocked();
      app.remove();
      cancelAnimationFrame(asked);
    };
  }, [motion, running]);
}
