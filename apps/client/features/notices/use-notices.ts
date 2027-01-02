import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { markNoticesRead, noticesKey, readNotices, type AccountScope } from '@knowscroll/client-core';
import { newCommandId } from '../../platform/command-id';
import { useReadScope } from '../access/shown';

/** How often the notices are read again, in case a live hint was lost. */
const POLL_MS = 30_000;

/**
 * The person's newest notices under Talk's key, so a hint on their own inbox, a focus and a reconnect read them again. An
 * account without a read yet has `undefined`; a failed read keeps what was read before.
 */
export function useNotices(scope: AccountScope) {
  const reads = useReadScope('read:notices', scope) !== undefined;
  return useQuery({
    queryKey: noticesKey(scope),
    queryFn: () => readNotices(scope, newCommandId),
    enabled: reads,
    // A read is never fresh enough to skip a focus: the app's default 30 s of freshness would let a person who comes back to
    // the page soon after a read miss a mention until the next poll.
    staleTime: 0,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

/**
 * Opening any channel of a room is reading its mentions: while the room is on screen as a member, its mention notices are marked
 * read, and its badge in Talk clears at once. A failure only leaves the badge until the next read.
 */
export function useReadRoomNotices(scope: AccountScope, roomId: string, member: boolean): void {
  // The route stays mounted under a screen pushed on top of it, so focus is what says the room is on screen.
  const focused = useIsFocused();
  const reading = member && focused;
  useEffect(() => {
    if (reading) void markNoticesRead(scope, { kind: 'room', roomId }).catch(() => undefined);
  }, [scope, roomId, reading]);
}
