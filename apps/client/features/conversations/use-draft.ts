import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { AccountScope } from '@knowscroll/client-core';

/**
 * The unsent text of one chat or thread, kept in the account scope's storage so leaving and coming back keeps it. A search can
 * open a chat a second time over itself, so a page that is in front again reads what was written on the other one.
 */
export function useDraft(scope: AccountScope, key: string) {
  const [draft, setDraft] = useState(() => scope.storage.get(key) ?? '');
  useFocusEffect(useCallback(() => setDraft(scope.storage.get(key) ?? ''), [scope, key]));
  const keepDraft = (text: string) => {
    setDraft(text);
    if (text === '') scope.storage.remove(key);
    else scope.storage.set(key, text);
  };
  return [draft, keepDraft] as const;
}
