import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Whether the app is what the person looks at: not behind another app, and on the web not in a hidden tab. */
export function useAppInFront(): boolean {
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setFront(state !== 'background'));
    return () => listener.remove();
  }, []);
  return front;
}
