import { useEffect, useEffectEvent } from 'react';

/**
 * Stands inside an overlay's modal and says when that has been taken away, which on the web is after the modal gave the
 * focus back to what opened it. So a sheet that follows this one finds the focus in its place and can return it too.
 */
export function Departure({
  leaving,
  onGone,
}: {
  readonly leaving: boolean;
  readonly onGone: (() => void) | undefined;
}) {
  const gone = useEffectEvent(() => {
    if (leaving) onGone?.();
  });
  useEffect(() => () => gone(), []);
  return null;
}
