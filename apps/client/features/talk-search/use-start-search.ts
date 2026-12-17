import { useRouter } from 'expo-router';
import { createTalkSearch, type AccountScope } from '@knowscroll/client-core';
import { newCommandId } from '../../platform/command-id';
import { useColumnSearch } from './column-search';

/** The search page: for all of Talk, or for one chat or thread. What is typed there is never in the address. */
export const searchHref = (within?: string): string =>
  within === undefined ? '/conversations/search' : `/conversations/search?in=${within}`;

export const newSearch = (scope: AccountScope, within: string | undefined) =>
  createTalkSearch({ scope, newId: newCommandId, within });

/** Starts a search: in Talk's column where this page has it, and otherwise on a page of its own. */
export function useStartSearch(scope: AccountScope, hasColumn: boolean): (within?: string) => void {
  const router = useRouter();
  const { open } = useColumnSearch(scope);
  return (within) => (hasColumn ? open(newSearch(scope, within)) : router.push(searchHref(within)));
}
