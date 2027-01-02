import { useEffect, useMemo } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import type { PartArrival } from '@knowscroll/ui';
import { forgetPartLeft, partLeftFor } from './part-left';
import type { OpenedScroll } from './scroll-session';
import type { AddressMoves } from './use-address-moves';

/** Which Part an opened Scroll says it is, and that the place in the Part before is kept when a step forward has just opened it. */
export function usePartArrival(
  scope: AccountScope,
  { assetId, document }: OpenedScroll,
  { part: counted, seriesId, partLabel }: AddressMoves,
): { readonly partLabel: string | undefined; readonly arrival: PartArrival | undefined } {
  // Read once the context says which Part of which series this is, and then forgotten, so that it is said once.
  const left = useMemo(
    () =>
      counted === undefined || seriesId === undefined
        ? undefined
        : partLeftFor(scope, assetId, { part: counted, seriesId }),
    [scope, assetId, counted, seriesId],
  );
  useEffect(() => {
    if (left !== undefined) forgetPartLeft(scope, assetId);
  }, [left, scope, assetId]);
  // The count is the server's; the Scroll's own Part number stands in until the context arrives.
  const own = document.series?.part;
  return {
    partLabel: partLabel ?? (own === undefined ? undefined : `Part ${String(own)}`),
    arrival:
      counted === undefined || left === undefined
        ? undefined
        : { part: `Part ${String(counted)}`, from: `Part ${String(left)}` },
  };
}
