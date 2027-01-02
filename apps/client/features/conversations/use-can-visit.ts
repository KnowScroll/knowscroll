import { useQuery } from '@tanstack/react-query';
import type { AccountScope } from '@knowscroll/client-core';
import { useShows } from '../access/shown';

/**
 * Whether this friend lets the reader visit their universe. It asks the same read a visit makes, which records nothing
 * and tells the friend nothing, and keeps only its yes or no. Until the server has said yes, it is no.
 */
export function useCanVisit(scope: AccountScope, personId: string | undefined): boolean {
  const mayAsk = useShows()('button:visit') && personId !== undefined;
  const query = useQuery({
    // Not under Talk's key: a new message must not ask this again.
    queryKey: scope.queryKey('can-visit', personId ?? 'nobody'),
    enabled: mayAsk,
    queryFn: async () => {
      if (personId === undefined) return false;
      const answer = await scope.api.sharing.visit({
        version: 'sharing.v1',
        target: { kind: 'person', personId },
        capabilities: { presentations: ['list.v1'] },
      });
      return answer.status === 'available';
    },
    staleTime: 60_000,
    retry: false,
  });
  return mayAsk && query.data === true;
}
