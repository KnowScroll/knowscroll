import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { apiProblem, type AccountScope } from '@knowscroll/client-core';
import type { AccessEdit, AccessPreview, GroupPeople } from '@knowscroll/contracts';

/** The reads of the panel. They live here and not in client-core, which every person's browser loads. */

const PEOPLE_PER_PAGE = 20;
const CHANGES_PER_PAGE = 20;

/** What is saved, as the panel read it. A save makes all of it old. */
export const savedKey = (scope: AccountScope) => scope.queryKey('operator', 'access', 'saved');
export const listsKey = (scope: AccountScope) => [...savedKey(scope), 'lists'];

export const overviewQuery = (scope: AccountScope) =>
  queryOptions({
    queryKey: [...savedKey(scope), 'overview'],
    queryFn: ({ signal }) => scope.api.operator.access.overview(undefined, { signal }),
    staleTime: 0,
  });

export const peopleQuery = (scope: AccountScope, groupId: string, words: string) =>
  infiniteQueryOptions({
    queryKey: [...listsKey(scope), 'people', groupId, words],
    queryFn: ({ pageParam, signal }) =>
      scope.api.operator.access.people({ groupId, words, after: pageParam, limit: PEOPLE_PER_PAGE }, { signal }),
    initialPageParam: null as GroupPeople['next'],
    getNextPageParam: (page) => page.next,
    staleTime: 0,
  });

export const historyQuery = (scope: AccountScope) =>
  infiniteQueryOptions({
    queryKey: [...listsKey(scope), 'history'],
    queryFn: ({ pageParam, signal }) =>
      scope.api.operator.access.history({ before: pageParam, limit: CHANGES_PER_PAGE }, { signal }),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.next,
    staleTime: 0,
  });

/** Somebody else saved first. */
export type StaleAnswer = Extract<AccessPreview, { status: 'stale' }>;

/**
 * What a save would do now, asked again for every change of the wish and never kept. While the new numbers are on their way the
 * last ones of the same round stay, so the bar does not jump. A round ends when the admin saves or cancels.
 * When somebody else saved first, `onStale` hears what, and lays the wish over it.
 */
export function previewQuery(
  scope: AccountScope,
  round: string,
  seenRevision: number,
  edit: AccessEdit | undefined,
  onStale: (answer: StaleAnswer) => Promise<void>,
) {
  const roundKey = scope.queryKey('operator', 'access', 'preview', round);
  return queryOptions({
    queryKey: [...roundKey, seenRevision, edit === undefined ? '' : JSON.stringify(edit)],
    queryFn: async ({ signal }) => {
      const answer = await scope.api.operator.access.preview({ seenRevision, edit: edit! }, { signal });
      if (answer.status === 'stale') await onStale(answer);
      return answer;
    },
    enabled: edit !== undefined,
    staleTime: 0,
    gcTime: 0,
    placeholderData: (last, query) => (query?.queryKey[roundKey.length - 1] === round ? last : undefined),
  });
}

/** The server's answer to everybody who is not an admin. */
export const isNotAdmin = (error: unknown): boolean => apiProblem(error)?.code === 'NOT_FOUND';
