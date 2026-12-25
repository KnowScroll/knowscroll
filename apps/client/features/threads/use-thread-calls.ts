import { useQuery } from '@tanstack/react-query';
import { useCallback, useState, useSyncExternalStore } from 'react';
import {
  TALK_QUERY_KEY,
  awayKey,
  callKey,
  createThreadCalls,
  type AccountScope,
  type ThreadCallsController,
  type ThreadCallsState,
} from '@knowscroll/client-core';
import type { ContentThreadRef, ThreadCall } from '@knowscroll/contracts';
import { newCommandId } from '../../platform/command-id';
import { RESULT_UNREAD } from '../result-unread';

/** How often an open thread asks for its calls again, in case a live hint was lost. */
const POLL_MS = 20_000;

/**
 * A set of calls this device keeps for one thread, in the account scope's storage. Never sent: only a part and an exact
 * revision, never a pick.
 */
function useKept(
  scope: AccountScope,
  name: string,
  keyOf: (call: ThreadCall) => string,
): [ReadonlySet<string>, (call: ThreadCall, kept: boolean) => void] {
  const [kept, setKept] = useState<ReadonlySet<string>>(() => {
    try {
      const stored: unknown = JSON.parse(scope.storage.get(name) ?? '[]');
      return new Set(Array.isArray(stored) ? stored.filter((entry): entry is string => typeof entry === 'string') : []);
    } catch {
      return new Set();
    }
  });
  const keep = useCallback(
    (call: ThreadCall, wanted: boolean) =>
      setKept((before) => {
        const key = keyOf(call);
        if (before.has(key) === wanted) return before;
        const next = new Set(before);
        if (wanted) next.add(key);
        else next.delete(key);
        scope.storage.set(name, JSON.stringify([...next]));
        return next;
      }),
    [keyOf, name, scope],
  );
  return [kept, keep];
}

/**
 * One open thread's calls (D-155). The first read, every live hint (they refetch Talk's queries), a focus, a reconnect
 * and a slow poll read them again, so a lost hint only delays an update. Only a series thread has calls: for any other
 * the controller is idle and reads nothing. What was opened is this device's own memory, in the account scope's storage.
 */
export function useThreadCalls(
  scope: AccountScope,
  thread: ContentThreadRef,
  series: boolean,
): {
  readonly controller: ThreadCallsController;
  readonly state: ThreadCallsState;
  /** The reveals this person saw on this device. */
  readonly seen: ReadonlySet<string>;
  readonly markSeen: (call: ThreadCall) => void;
  /** The calls they put away here (D-512). */
  readonly away: ReadonlySet<string>;
  readonly setAway: (call: ThreadCall, away: boolean) => void;
} {
  const [controller] = useState(() => createThreadCalls({ scope, thread, newId: newCommandId }));
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const [seen, setSeen] = useKept(scope, `thread.calls.seen.${thread.threadId}`, callKey);
  const [away, setAway] = useKept(scope, `thread.calls.away.${thread.threadId}`, awayKey);
  useQuery({
    queryKey: scope.queryKey(TALK_QUERY_KEY, 'thread-calls', thread.threadId),
    queryFn: async () => {
      await controller.load();
      return Date.now();
    },
    notifyOnChangeProps: RESULT_UNREAD,
    enabled: series,
    staleTime: 0,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  const markSeen = useCallback((call: ThreadCall) => setSeen(call, true), [setSeen]);
  return { controller, state, seen, markSeen, away, setAway };
}
