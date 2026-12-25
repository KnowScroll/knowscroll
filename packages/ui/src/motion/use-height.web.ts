import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import type { HostInstance } from 'react-native';
import type { HeightProps } from './use-height';

/**
 * In a browser `onLayout` comes a moment after the new height has been drawn, so whoever answers it is one frame late.
 * The browser's own observer tells it before that.
 */
export function useHeight(onHeight: (height: number) => void): HeightProps {
  const view = useRef<HostInstance>(null);
  const tell = useEffectEvent(onHeight);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([seen]) => {
      if (seen !== undefined) tell(seen.contentRect.height);
    });
    observer.observe(view.current as unknown as Element);
    return () => observer.disconnect();
  }, []);
  return { ref: view };
}
