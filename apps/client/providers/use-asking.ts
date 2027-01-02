import { useEffect, useEffectEvent, useRef } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { useAppInFront } from '../platform/use-app-in-front';

const ASK_AGAIN_MS = 30_000;

/**
 * Asks when the app comes to the front and at a reconnect and, while there is no answer, every 30 s. Behind another app or in a hidden
 * tab it asks nothing.
 */
export function useAsking(onAsk: () => void, unanswered: boolean): void {
  const ask = useEffectEvent(onAsk);
  const front = useAppInFront();
  const wasBehind = useRef(false);
  useEffect(() => {
    if (!front) {
      wasBehind.current = true;
      return;
    }
    if (wasBehind.current) ask();
    wasBehind.current = false;
    return onlineManager.subscribe((online) => {
      if (online) ask();
    });
  }, [front]);
  useEffect(() => {
    if (!front || !unanswered) return;
    const clock = setInterval(ask, ASK_AGAIN_MS);
    return () => clearInterval(clock);
  }, [front, unanswered]);
}
