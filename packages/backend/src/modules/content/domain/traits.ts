/**
 * How much an encounter asks beyond reading or watching (D-192). `plain`: nothing, every Reel. `stage`: a Scroll, whose picture changes as it
 * is read. `game` was a Scroll with questions; none is left (D-536), and the word stays because what people did with one is counted under it.
 */
export type PlayLevel = 'plain' | 'stage' | 'game';

/**
 * Public facts of a revision that ranking and the Jev prompt read. Content derives them from the stored
 * document; nothing here is personal, and nothing here is a play result.
 */
export interface EncounterTraits {
  readonly playLevel: PlayLevel;
  /** Estimated reading time in minutes, counted from the words. */
  readonly readingMinutes?: number;
  /** Parts in the Scroll's series, when it is in one. Counted by the series read, never declared. */
  readonly seriesTotal?: number;
}
