import { useEffect } from 'react';
import { monotonicNow } from '../reading/monotonic-now';
import type { ScrollReadingObserver } from '../reading/observer';
import { useReaderActivity } from '../reading/use-activity';

/**
 * Tells the reading record which paragraph is read, and from when to when: the paragraph that `paragraphAt` names, and no other. On the
 * cover none is read. The record itself stops the time while the page is hidden or something lies over it.
 */
export function useReadingReport(
  observer: ScrollReadingObserver | undefined,
  paused: boolean,
  paragraphId: string | undefined,
): void {
  useReaderActivity(observer, paused);
  useEffect(() => {
    if (observer === undefined || paragraphId === undefined) return undefined;
    const tell = (visibleFraction: 0 | 1) =>
      observer.onBlockVisibility({ blockId: paragraphId, visibleFraction, at: monotonicNow() });
    tell(1);
    return () => tell(0);
  }, [observer, paragraphId]);
}
