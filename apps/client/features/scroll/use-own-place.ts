import { useCallback, useState, type RefObject } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import type { ReaderHandle } from '@knowscroll/ui';
import { readResume, writeResume } from '../encounter/encounter-history';
import type { OpenedScroll } from './scroll-session';

/**
 * The place a person reached in a Scroll on its own address. It is written on this device while they read, so that the Scroll opens there
 * again, and it is what Save keeps. The cover is no such place: seeing it writes nothing, and a place from earlier reading stays.
 */
export function useOwnPlace(scope: AccountScope, scroll: OpenedScroll, reader: RefObject<ReaderHandle | null>) {
  const { assetId, assetRevision } = scroll;
  const remember = useCallback(
    (blockId: string) => {
      const value = { assetId, revision: assetRevision, blockId, offsetWithinBlock: 0 };
      writeResume(scope, assetId, assetRevision, { kind: 'scroll', value });
      return { kind: 'scroll' as const, blockId, offsetWithinBlock: 0 };
    },
    [scope, assetId, assetRevision],
  );
  const [resume] = useState(() => readResume(scope, assetId, assetRevision));
  return {
    /** Where reading stopped before this visit. */
    resumed: resume?.kind === 'scroll' ? resume.value.blockId : undefined,
    stopChanged: useCallback(
      (stopId: string | undefined) => {
        if (stopId !== undefined) remember(stopId);
      },
      [remember],
    ),
    /** The place to keep now, or `undefined` on the cover. */
    capture: useCallback(() => {
      const place = reader.current?.capture();
      return place?.kind === 'paragraph' ? remember(place.stopId) : undefined;
    }, [reader, remember]),
  };
}
