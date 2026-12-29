/** Version of the reading facts of a Scroll: a paragraph is the unit of reading (D-526). 2 to 4 were those of its formats of the past. */
export const PARAGRAPH_FACTS_VERSION = 5;

/**
 * How one reading unit comes to count as read: visible, while the article was active, for at least this long. A paragraph's reading time
 * scales with its words.
 */
export interface SeenRule {
  readonly kind: 'visible';
  readonly minVisibleMs: number;
}

/**
 * What the evidence module needs to qualify a reading of one revision, derived by content at admission: the weight of each reading unit in
 * words (so a run of tiny ones never dominates coverage, blueprint §8), how each comes to count as read, and the reading estimate.
 *
 * Plain data on purpose: it crosses the module boundary through `public.ts` and is stored beside
 * the revision as `content.asset_revisions.reading_facts`. It is a derived view with one owner
 * (content); nothing edits it independently of the document.
 */
export interface ReadingFacts {
  /** 5: a Scroll, whose units are its paragraphs. 2: a Reel. 3 and 4 are left with Scrolls in a format of the past, as 2 is (D-536). */
  readonly v: 2 | 3 | 4 | typeof PARAGRAPH_FACTS_VERSION;
  /** Present only for an admitted Reel; no Scroll weighting is used. */
  readonly reelDurationMs?: number;
  /** What the weights and the estimate were counted by. */
  readonly measuresVersion: string;
  readonly totalWeight: number;
  readonly estimatedReadingMs: number;
  readonly blocks: readonly {
    readonly id: string;
    readonly weight: number;
    /** `story-paragraph`, the unit of a Scroll. */
    readonly type: string;
    readonly seen?: SeenRule;
  }[];
  readonly nested: readonly { readonly id: string; readonly owner: string; readonly type: string }[];
}
