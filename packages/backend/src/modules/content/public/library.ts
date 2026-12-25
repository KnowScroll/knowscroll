import type { PersonalScopeTx } from '../../identity/public.js';
import type { FacetScrollsRead } from '../domain/library/facet-scrolls.js';
import type { CatalogueSnapshot } from '../domain/catalogue/snapshot.js';

/**
 * One admitted library Scroll's prose, for what a room's residents say (v3 R-5): the current revision of a Scroll that anyone may
 * be served (not held by the review gate, not made for a thread), with the text of its prose blocks. A block is a
 * paragraph of a v1 document, or one stop's paragraph and line blocks joined by a space for a v2 document, and its
 * `blockId` is the block's own ID (a v2 stop's ID). Shared public content: no person, no scope.
 */
export interface LibraryPassageSource {
  readonly assetId: string;
  readonly assetRevision: number;
  readonly title: string;
  readonly summary: string;
  readonly blocks: readonly { readonly blockId: string; readonly text: string }[];
}
/**
 * The library Scrolls under a topic: a system covers every planet of it, a planet is its own. At most `limit` (1 to 100), by
 * asset ID. With `only` the read is for that one exact revision (found only while it is still a served library Scroll
 * under the topic), so a check of one Scroll never depends on how many others the topic has.
 */
export type ReadLibraryPassages = (
  topic: { readonly kind: 'system' | 'planet'; readonly id: string },
  limit: number,
  only?: { readonly assetId: string; readonly assetRevision: number },
) => Promise<readonly LibraryPassageSource[]>;
export const READ_LIBRARY_PASSAGES = Symbol('content.readLibraryPassages');
/** One library Reel a room may watch together (v3 R-10): the current revision of an admitted Reel, as it is stored. */
export interface LibraryReel {
  readonly assetId: string;
  readonly assetRevision: number;
  readonly title: string;
  /** The Reel's length from its stored document, for the session's end. */
  readonly durationMs: number;
}
/**
 * The library Reels under a topic: the current revision of each admitted, non-fixture Reel that is not under review and whose
 * primary topic is the topic (a system covers every planet of it, a planet is its own), by title, at most `limit` (1 to 50). With
 * `only` the read is for that one Reel, found only while it is still a served library Reel under the topic, so a check of one
 * Reel never depends on how many others the topic has. Shared public content read inside the caller's transaction: no person, no
 * evidence, nothing recorded.
 */
export type ReadLibraryReels = (
  scope: PersonalScopeTx,
  topic: { readonly kind: 'system' | 'planet'; readonly id: string },
  limit: number,
  only?: { readonly assetId: string },
) => Promise<readonly LibraryReel[]>;
export const READ_LIBRARY_REELS = Symbol('content.readLibraryReels');
/**
 * One admitted library asset a room's resident may post about (v3 R-8, D-248): a Reel or a Scroll that is the current revision of
 * its asset, that anyone may be served (not held by the review gate, not made for a thread), with the title and summary its
 * authors wrote. Shared public content: no person, no scope. Nothing here says who watched or read it.
 */
export interface LibraryFindSource {
  readonly assetId: string;
  readonly assetRevision: number;
  readonly kind: 'reel' | 'scroll';
  readonly title: string;
  readonly summary: string;
}
/**
 * The admitted library assets under a topic, newest first: a system covers every planet of it, a planet is its own. At most `limit`
 * (1 to 100). With `only` the read is for that one exact revision, found only while it is still a served asset under the topic, so the
 * check that a post's asset still stands never depends on how many others the topic has. With `format` it finds only Reels or only Scrolls; a Reel then also needs a Reel document of positive
 * length that is not a fixture, the rule the library's own Reel read keeps, so every Reel it names can be opened (#697).
 */
export type ReadLibraryFinds = (
  topic: { readonly kind: 'system' | 'planet'; readonly id: string },
  limit: number,
  only?: { readonly assetId: string; readonly assetRevision: number },
  format?: 'reel' | 'scroll',
) => Promise<readonly LibraryFindSource[]>;
export const READ_LIBRARY_FINDS = Symbol('content.readLibraryFinds');
export type { FacetScrollsRead, ReadFacetScroll } from '../domain/library/facet-scrolls.js';
/**
 * The released Scrolls mapped to one facet of a topic, split by the explanation units a reader read (#977, D-491): the Scrolls of
 * those units, each with the asset a client opens and its title, in the order of `readUnits`, and whether any other released Scroll
 * of the facet exists. A Scroll is released when its asset is admitted and its current revision has active coverage binding the facet
 * (never one held for review or withdrawn), and a binding counts only while `catalogue` still accepts the meaning it pinned.
 *
 * It never names an unread Scroll and never counts one: `hasUnread` is the only trace of them. The caller says what was read; this
 * read knows nothing of any person. Shared public content read inside the caller's transaction: nothing is written or recorded.
 */
export type ReadReleasedFacetScrolls = (
  scope: PersonalScopeTx,
  query: {
    readonly catalogue: CatalogueSnapshot;
    readonly topicId: string;
    readonly facetId: string;
    readonly readUnits: readonly string[];
  },
) => Promise<FacetScrollsRead>;
export const READ_RELEASED_FACET_SCROLLS = Symbol('content.readReleasedFacetScrolls');
