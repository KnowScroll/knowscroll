import { useQuery } from '@tanstack/react-query';
import { TALK_QUERY_KEY, readShareTargets, type AccountScope, type ShareTarget } from '@knowscroll/client-core';
import { newCommandId } from '../../platform/command-id';

export interface FriendsRead {
  readonly status: 'loading' | 'failed' | 'ready';
  /** The people the reader talks to first, then the rest. */
  readonly items: readonly ShareTarget[];
  readonly again: () => void;
}

/** The reader's friends, to pick one or a few from. Reading them tells nobody anything. */
export function useFriends(scope: AccountScope, enabled = true): FriendsRead {
  const query = useQuery({
    queryKey: scope.queryKey(TALK_QUERY_KEY, 'friends'),
    enabled,
    queryFn: () => readShareTargets(scope, newCommandId),
    staleTime: 30_000,
    retry: false,
  });
  return {
    status: query.data !== undefined ? 'ready' : query.isError ? 'failed' : 'loading',
    items: query.data ?? [],
    again: () => void query.refetch(),
  };
}
