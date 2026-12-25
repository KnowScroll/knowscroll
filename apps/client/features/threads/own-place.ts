import { useCallback, useState } from 'react';
import type { AccountScope } from '@knowscroll/client-core';

export const selectedKey = (threadId: string) => `thread.selected.${threadId}`;

/**
 * The part this person opened last in the thread, kept in the account scope's storage on this device. It is never sent, so
 * no one else can learn it. The branch map (X04) begins from it.
 */
export function useOwnPlace(scope: AccountScope, threadId: string) {
  const [selected, setSelected] = useState(() => scope.storage.get(selectedKey(threadId)));
  // Stable, so a screen can hand it on without every render looking like a change.
  const select = useCallback(
    (assetId: string) => {
      setSelected(assetId);
      scope.storage.set(selectedKey(threadId), assetId);
    },
    [scope, threadId],
  );
  return { selected, select };
}
