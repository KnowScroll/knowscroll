/** The monotonic clock the observer's `at` fields use. */
export function monotonicNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
