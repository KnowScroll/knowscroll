import { useEffect, useEffectEvent, useRef } from 'react';

/** Runs `back` each time the screen is in front again after another one was. Not when it opens. */
export function useWhenBack(front: boolean, back: () => void): void {
  const run = useEffectEvent(back);
  const behind = useRef(false);
  useEffect(() => {
    if (front && behind.current) run();
    behind.current = !front;
  }, [front]);
}
