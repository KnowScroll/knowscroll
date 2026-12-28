import { useState } from 'react';
import { useAccountScopeIfPresent } from '../../providers/account-scope';

const MET = 'swipe.hint.parts';

/**
 * The hint that a Reel or a Scroll has parts beside it: it leans to the side once. What this returns goes to the frame's `onHint`, and
 * for a person who has seen it on this device there is nothing.
 */
export function usePartsHint(): (() => void) | undefined {
  const { state } = useAccountScopeIfPresent();
  const scope = state.status === 'signed_in' ? state.scope : undefined;
  const [due] = useState(() => scope !== undefined && scope.storage.get(MET) !== '1');
  if (scope === undefined || !due) return undefined;
  return () => {
    if (scope.active) scope.storage.set(MET, '1');
  };
}
