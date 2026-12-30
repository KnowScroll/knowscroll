import { useEffect, type RefObject } from 'react';
import { AppState } from 'react-native';
import type { Motion } from './motion';

/** Native: lets time pass for a Scroll while the app is in front and nothing lies over the page (`running`). */
export function useClock(motion: Motion, _page: RefObject<unknown>, running: boolean): void {
  useEffect(() => {
    if (!running) return undefined;
    const leave = motion.clocked();
    let asked = 0;
    let last = 0;
    const frame = (now: number) => {
      asked = requestAnimationFrame(frame);
      if (AppState.currentState === 'active') motion.step(last === 0 ? 0 : (now - last) / 1000);
      last = now;
    };
    asked = requestAnimationFrame(frame);
    return () => {
      leave();
      cancelAnimationFrame(asked);
    };
  }, [motion, running]);
}
