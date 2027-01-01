import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  TALK_QUERY_KEY,
  matchInvitesKey,
  matchmakerKey,
  readMatchInvites,
  readMatchmakerOptIn,
  type AccountScope,
} from '@knowscroll/client-core';
import { useReadScope } from '../access/shown';

/** How often Talk asks again for waiting invitations, in case no hint arrived: a room is written overnight, not by the minute. */
const INVITES_POLL_MS = 60_000;

/**
 * The person's own opt-in to matching (V6_P01): whether it is on, whether they are told, and whether they have a profile to turn it on
 * with. It is read from the server and never guessed: until it arrives, or when it cannot be read, nothing about matching is offered.
 */
export function useMatchingOptIn(signedIn: AccountScope | undefined) {
  return useStoredOptIn(useReadScope('read:matching', signedIn));
}

/** The same for somebody who may not have Rooms now: a yes stays stored then. */
export function useStoredOptIn(scope: AccountScope | undefined) {
  const key = useMemo(
    () =>
      scope === undefined ? ([TALK_QUERY_KEY, 'signed-out', 'matchmaker', 'opt-in'] as const) : matchmakerKey(scope),
    [scope],
  );
  const query = useQuery({
    queryKey: key,
    enabled: scope !== undefined,
    queryFn: () => {
      if (scope === undefined) throw new Error('no scope');
      return readMatchmakerOptIn(scope);
    },
  });
  return { optIn: query.data, loading: query.isPending && scope !== undefined, failed: query.isError };
}

/** The invitations to engine rooms that wait for the person, under Talk's key so a focus and a reconnect read them again. */
export function useMatchInvites(signedIn: AccountScope | undefined) {
  const scope = useReadScope('read:matching', signedIn);
  const key = useMemo(
    () =>
      scope === undefined ? ([TALK_QUERY_KEY, 'signed-out', 'matchmaker', 'invites'] as const) : matchInvitesKey(scope),
    [scope],
  );
  const query = useQuery({
    queryKey: key,
    enabled: scope !== undefined,
    queryFn: () => {
      if (scope === undefined) throw new Error('no scope');
      return readMatchInvites(scope);
    },
    staleTime: 0,
    refetchInterval: INVITES_POLL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  return { items: query.data ?? [], failed: query.isError };
}
