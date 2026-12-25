import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { AccountScope } from '@knowscroll/client-core';

/** The unsent text under `key`, kept in the account scope's storage so leaving and coming back keeps it. */
export function useKeptDraft(scope: AccountScope, key: string) {
  const [draft, setDraft] = useState(() => scope.storage.get(key) ?? '');
  const keepDraft = (text: string) => {
    setDraft(text);
    if (text === '') scope.storage.remove(key);
    else scope.storage.set(key, text);
  };
  const readAgain = useCallback(() => setDraft(scope.storage.get(key) ?? ''), [scope, key]);
  return { kept: [draft, keepDraft] as const, readAgain };
}

/**
 * The unsent text of one chat or thread of Talk. A search can open a chat a second time over itself, so a page that is in
 * front again reads what was written on the other one.
 */
export function useDraft(scope: AccountScope, key: string) {
  const { kept, readAgain } = useKeptDraft(scope, key);
  useFocusEffect(readAgain);
  return kept;
}
