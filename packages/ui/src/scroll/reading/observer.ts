/**
 * What the reader of a Scroll reports about reading, and nothing else (blueprint §18, shared interaction recorder). The reader says which
 * paragraph is read and when; the recorder in `client-core` (#229) implements this interface, aggregates, buffers and sends. No pointer
 * frames, scroll offsets or text ever cross it: a paragraph is named by its id.
 *
 * The shape is a contract between the reader (this package) and the recorder: do not change it without saying so in the PR that does.
 */
export interface ScrollReadingObserver {
  /** How much of a paragraph counts as being read, 0 to 1. `at` = monotonic ms (performance.now()). */
  onBlockVisibility(event: { readonly blockId: string; readonly visibleFraction: number; readonly at: number }): void;
  /** The reader became active or inactive (app backgrounded, tab hidden, an overlay opened or closed). */
  onActivity(event: { readonly active: boolean; readonly at: number }): void;
}
