import type { PersonalScopeTx } from '../../identity/public.js';

/**
 * The operator's review of held library Scrolls on the app's screen (#780, D-138): the held revisions, one to read as a reader would
 * with the passages each part cites and what the checks said, and the same release and reject the CLI has. Bound by the API
 * composition root with its operator check; every call answers `not_found` to an account that is not an operator and for a
 * revision that is not held.
 */
export type {
  IsOperatorAccount,
  OperatorDecisionLog,
  OperatorRelease,
  OperatorReject,
  OperatorReview,
  OperatorReviewList,
  OperatorReviewShow,
  ReviewNotFound,
  ReviewTarget,
} from '../application/operator-review.js';
export const OPERATOR_REVIEW = Symbol('content.operatorReview');
/**
 * The operator's read-only list of cutroom-v2 Reel orders and their attempts (#913, #906). Bound by the API composition root with its
 * operator check; every call answers `not_operator` to an account that is not an operator.
 */
export type { OperatorReelOrders } from '../application/cutroom-v2/operator-orders.js';
export const OPERATOR_REEL_ORDERS = Symbol('content.operatorReelOrders');
/**
 * Whether a Reel can be made of one library Scroll, and the Reel the library already holds of it (Rooms' "Make it a Reel", #966).
 * `recipeKey` is the library recipe that wrote the Scroll, present only when a Reel can be ordered from it: the Scroll is admitted
 * and served, and its twin has the facts an order needs. `releasedReel` is the admitted, served Reel of the same explanation unit, if
 * the library has one: asking for it then costs nothing. A Scroll that no Reel can be made of has `recipeKey: null` and says why in
 * `reason`, a closed word that is for logs and tests and never shown to a person. Shared, immutable content read in the caller's
 * transaction: no person, no evidence, nothing recorded.
 */
export interface ReelForScroll {
  readonly recipeKey: string | null;
  readonly releasedReel: { readonly assetId: string; readonly revision: number } | null;
  readonly reason?: 'not_a_scroll' | 'not_served' | 'no_recipe' | 'twin_missing' | 'too_few_facts';
}
export type ReadReelForScroll = (scope: PersonalScopeTx, assetId: string, revision: number) => Promise<ReelForScroll>;
export const READ_REEL_FOR_SCROLL = Symbol('content.readReelForScroll');
/**
 * The Scroll that explains the same thing as a Reel, or `undefined`. Not behind the gate of the Reel reads on purpose: it is for the
 * person who has no Reels and opens the link of one (feature control, D-522).
 */
export type FindScrollOfReel = (scope: PersonalScopeTx, reelId: string) => Promise<string | undefined>;
export const FIND_SCROLL_OF_REEL = Symbol('content.findScrollOfReel');
/**
 * The order and the follow of a Reel from cutroom-v2 as one closed port (Rooms' Reel queue, #966): exactly the operator's `cutroom2 order`
 * and `follow` (one job at a time in the world, `engine_busy`, `already_published`, `too_few_facts`, `twin_missing`, `recipe_unknown`,
 * `engine_down`; the copy, the checks and the publication), sharing the operator's ledger, plus `followOpen` (looks at whatever attempt the
 * ledger holds in flight, whoever ordered it) and one rule of its own: a recipe whose last attempt ended today after the engine finished
 * is not ordered again until the next UTC day (`failed_today`), and `orderNextLibraryReel` (#1063, D-517), which orders the Reel of the oldest
 * library Scroll that has none under a daily cap, a spend cap and a number of takes. Bound only by the worker, and only where
 * cutroom-v2 is configured: its token never reaches the API. A worker without cutroom-v2 binds `null`.
 */
export type {
  LibraryReelLimits,
  LibraryReelOutcome,
  ReelFollowOutcome,
  ReelOpenFollow,
  ReelOrderOutcome,
  ReelOrders,
} from '../application/cutroom-v2/reel-orders.js';
export const ORDER_REEL_FOR_RECIPE = Symbol('content.orderReelForRecipe');
