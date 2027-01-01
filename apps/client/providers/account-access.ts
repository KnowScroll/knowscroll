import { useQuery } from '@tanstack/react-query';
import type { AccountScope } from '@knowscroll/client-core';

/** Whether this person is an admin of feature control. `unanswered`: the server could not be asked, which never counts as yes. */
export type AdminAnswer = 'unknown' | 'admin' | 'not_admin' | 'unanswered';

/**
 * What `GET /v1/account/access` says about the panel (#1132, D-522). This is the one place in the app that reads that route.
 * The hint socket's `scope_resync` marks it stale, so a person who becomes an admin sees the door without a reload.
 */
export function useAdminAnswer(scope: AccountScope): { readonly answer: AdminAnswer; readonly askAgain: () => void } {
  const access = useQuery({
    queryKey: scope.queryKey('account', 'access'),
    queryFn: ({ signal }) => scope.api.account.access(undefined, { signal }),
  });
  const answer = access.isError
    ? 'unanswered'
    : access.data === undefined
      ? 'unknown'
      : access.data.admin
        ? 'admin'
        : 'not_admin';
  return { answer, askAgain: () => void access.refetch() };
}
