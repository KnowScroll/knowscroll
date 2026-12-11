/** A phone's GL context comes back with a new surface (`expo-gl`), so there is nothing to watch for (`use-context-return.web.ts` is the web's). */
export function useContextReturn(_lost: boolean, _retry: () => void): void {
  // Nothing to watch.
}
