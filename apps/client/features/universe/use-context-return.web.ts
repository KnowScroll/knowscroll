import { useEffect, useRef } from 'react';
import { contextReturn, type WatchedPage } from './space/context-return';

const PAGE: WatchedPage = {
  visible: () => document.visibilityState === 'visible',
  onVisible: (listener) => {
    const onChange = () => {
      if (document.visibilityState === 'visible') listener();
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  },
};

/**
 * While `lost` (the browser took the 3D drawing away and the lists stand in), calls `retry` once when the context is
 * restored or the page comes back in front: the caller then mounts a fresh stage. See `space/context-return.ts`.
 */
export function useContextReturn(lost: boolean, retry: () => void): void {
  const latest = useRef(retry);
  useEffect(() => {
    latest.current = retry;
  });
  // No canvas that lost its context outlives the Universe screen.
  useEffect(() => () => contextReturn.release(), []);
  useEffect(() => {
    if (!lost) return;
    return contextReturn.watch(PAGE, () => latest.current());
  }, [lost]);
}
