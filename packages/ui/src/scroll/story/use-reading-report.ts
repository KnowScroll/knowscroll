import { useEffect } from 'react';
import type { UnitReadingObserver } from '../reading/types';
import { useArticleActivity } from '../reading/use-activity';
import { monotonicNow } from '../reading/visibility';

/**
 * Tells the reading record which paragraph is read, and from when to when: the paragraph that `paragraphAt` names, and no other. On the
 * cover none is read. The record itself stops the time while the page is hidden or something lies over it.
 */
export function useReadingReport(
  observer: UnitReadingObserver | undefined,
  paused: boolean,
  paragraphId: string | undefined,
): void {
  useArticleActivity(observer, paused);
  useEffect(() => {
    if (observer === undefined || paragraphId === undefined) return undefined;
    const tell = (visibleFraction: 0 | 1) =>
      observer.onBlockVisibility({ blockId: paragraphId, visibleFraction, at: monotonicNow() });
    tell(1);
    return () => tell(0);
  }, [observer, paragraphId]);
}
