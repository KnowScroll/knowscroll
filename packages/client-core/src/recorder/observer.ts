/**
 * What a Scroll renderer reports while a person reads (blueprint §18 "Shared interaction recorder").
 * It has the same shape as `ScrollReadingObserver` in `packages/ui/src/scroll/reading/observer.ts`, because client-core never
 * imports `ui`. The client app hands the recorder's observer to the reader, and there TypeScript checks that the two agree.
 *
 * Times are monotonic milliseconds (`performance.now()`): a client's wall clock never decides what
 * was seen. Events are summaries (a visibility change of at least a tenth, a crossing of 0, 0.5 or 1,
 * a mount or unmount), never raw pointer or scroll frames.
 */
export interface ReadingObserver {
  /**
   * The visible fraction (0..1), relative to min(block height, reading viewport height), changed by at least
   * 0.1, crossed 0, 0.5 or 1, or the block mounted or unmounted.
   */
  onBlockVisibility(event: { readonly blockId: string; readonly visibleFraction: number; readonly at: number }): void;
  /** The article became active or inactive (app backgrounded, tab hidden, an overlay opened or closed). */
  onActivity(event: { readonly active: boolean; readonly at: number }): void;
}
