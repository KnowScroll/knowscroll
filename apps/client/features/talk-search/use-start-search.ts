import { useRouter } from 'expo-router';
import { createTalkSearch, type AccountScope } from '@knowscroll/client-core';
import { newCommandId } from '../../platform/command-id';
import { useListBeside } from '../conversations/list-beside';
import { useColumnSearch } from './column-search';

/** The search page: for all of Talk, or for one chat or thread. What is typed there is never in the address. */
export const searchHref = (within?: string): string =>
  within === undefined ? '/conversations/search' : `/conversations/search?in=${within}`;

export const newSearch = (scope: AccountScope, within: string | undefined) =>
  createTalkSearch({ scope, newId: newCommandId, within });

/**
 * Starts a search: in Talk's column where this page has room for it, and otherwise on a page of its own. A column that was put
 * away comes back, because the results stand in it.
 */
export function useStartSearch(scope: AccountScope, hasColumn: boolean): (within?: string) => void {
  const router = useRouter();
  const { open } = useColumnSearch(scope);
  const { show } = useListBeside();
  return (within) => {
    if (hasColumn) {
      open(newSearch(scope, within));
      show();
    } else router.push(searchHref(within));
  };
}
