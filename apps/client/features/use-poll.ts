import { useQuery, type QueryKey } from '@tanstack/react-query';

/**
 * Keeps a controller fresh: `read` runs on mount, every `everyMs`, and on focus and reconnect; a hint that marks `queryKey`
 * stale runs it too. The screen draws from the controller's own state, so nobody reads the query's result:
 * `notifyOnChangeProps: []` keeps the fetch from drawing the screen as it starts and ends (its answer, the time, is never
 * the same twice).
 */
export function usePoll(
  queryKey: QueryKey,
  read: () => Promise<unknown>,
  everyMs: number | false,
  enabled = true,
): void {
  useQuery({
    queryKey,
    queryFn: async () => {
      await read();
      return Date.now();
    },
    notifyOnChangeProps: [],
    enabled,
    staleTime: 0,
    refetchInterval: everyMs,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}
