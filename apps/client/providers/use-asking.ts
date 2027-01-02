import { useEffect, useEffectEvent } from 'react';
import { AppState } from 'react-native';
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
  useEffect(() => {
    // Not from `front`: a phone that slept can hear of both changes in one moment, and nothing is drawn in between.
    let behind = AppState.currentState === 'background';
    const listener = AppState.addEventListener('change', (state) => {
      const returns = behind && state !== 'background';
      behind = state === 'background';
      if (returns) ask();
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!front) return;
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
