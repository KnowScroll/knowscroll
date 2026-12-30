import { useEffect, type RefObject } from 'react';
import { watchView } from '../../emoji/in-view';
import type { Motion } from './motion';

/**
 * Web: lets time pass for a Scroll while it can be seen. Out of sight, in a hidden tab and under an overlay (`running` false) nothing
 * moves and nothing is drawn. Seen, it never stops: smoke, water and birds in the picture move for ever. A reader who wants still
 * pictures has no clock: the page and the slider say when to draw.
 */
export function useClock(motion: Motion, page: RefObject<unknown>, running: boolean): void {
  useEffect(() => {
    const element = page.current;
    if (!running || !(element instanceof Element)) return undefined;
    const unclocked = motion.clocked(() => undefined);
    let asked = 0;
    let last = 0;
    const frame = (now: number) => {
      asked = requestAnimationFrame(frame);
      motion.step(last === 0 ? 0 : (now - last) / 1000);
      last = now;
    };
    const stop = () => {
      cancelAnimationFrame(asked);
      asked = 0;
      last = 0;
    };
    const leave = watchView(element, (inView) => {
      if (!inView) stop();
      else if (asked === 0) asked = requestAnimationFrame(frame);
    });
    return () => {
      leave();
      stop();
      unclocked();
    };
  }, [motion, page, running]);
}
