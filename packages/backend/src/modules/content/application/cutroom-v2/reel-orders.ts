import { makeFollow, type FollowResult } from './follow.js';
import { makeOrder, type OrderResult } from './order.js';
import type { CutroomV2Ports } from './ports.js';

/**
 * What an order for a Reel came to, as a closed set another module may act on. It is the operator's `cutroom2 order` answer without
 * request bytes, job IDs or engine words: one job at a time in the world, one Reel per twin revision, and nothing is sent unless every
 * check passed.
 */
export type ReelOrderOutcome =
  /** cutroom-v2 has a job for the order, or may have (the answer never came). Follow the attempt. */
  | { readonly kind: 'placed'; readonly attemptId: string }
  /** The recipe already has an attempt under way (another order, an operator's). Follow it. */
  | { readonly kind: 'in_progress'; readonly attemptId: string }
  /** The twin's Reel is already in the library. `reel` is absent only when the ledger no longer names it. */
  | {
      readonly kind: 'already_published';
      readonly reel: { readonly assetId: string; readonly revision: number } | undefined;
    }
  /** Another request of the world is dispatched or running: nothing was sent, ask again later. */
  | { readonly kind: 'busy' }
  /** The engine does not answer its health check: nothing was sent, ask again later. */
  | { readonly kind: 'engine_down' }
  /** The world's own rules refuse the Scroll for good (`too_few_facts`, `twin_missing`, `recipe_unknown`, `world`) or cutroom-v2 turned the request away. */
  | { readonly kind: 'refused'; readonly code: string }
  /** Something outside the record was not ready (two orders at once). Nothing was sent; ask again later. */
  | { readonly kind: 'held'; readonly code: string };

/** How an attempt stands after one look. A finished and approved job has been copied and published by the same look. */
export type ReelFollowOutcome =
  | { readonly kind: 'running' }
  | { readonly kind: 'published'; readonly assetId: string; readonly revision: number }
  /** Nothing will be published for this attempt: the job failed, the cut was not approved, or the file did not pass. */
  | { readonly kind: 'failed'; readonly code: string }
  /** Not decided yet (the engine could not be reached, the answer never came): look again later. */
  | { readonly kind: 'waiting'; readonly code: string };

/** The refusals of an order that are about the Scroll and so do not pass when asked again. */
const FINAL_REFUSALS: readonly string[] = [
  'too_few_facts',
  'twin_missing',
  'recipe_unknown',
  'world',
  'order_is_fixture',
];
/** The refusals that say only "not now": nothing was sent. */
const NOT_NOW: readonly string[] = ['attempt_conflict'];

function outcomeOfOrder(
  result: OrderResult,
  published: ReelOrderOutcome & { kind: 'already_published' },
): ReelOrderOutcome {
  switch (result.kind) {
    case 'accepted':
    case 'unknown':
      return { kind: 'placed', attemptId: result.attempt.attemptId };
    case 'held':
      return { kind: 'held', code: result.code };
    case 'refused':
      if (result.code === 'engine_busy') return { kind: 'busy' };
      if (result.code === 'engine_down') return { kind: 'engine_down' };
      if (result.code === 'in_progress' && result.attempt !== undefined)
        return { kind: 'in_progress', attemptId: result.attempt.attemptId };
      if (result.code === 'already_published') return published;
      if (NOT_NOW.includes(result.code) || result.code === 'in_progress') return { kind: 'held', code: result.code };
      return { kind: 'refused', code: FINAL_REFUSALS.includes(result.code) ? result.code : `engine_${result.code}` };
  }
}

function outcomeOfFollow(result: FollowResult): ReelFollowOutcome {
  switch (result.kind) {
    case 'running':
      return { kind: 'running' };
    case 'published':
      return { kind: 'published', assetId: result.assetId, revision: result.revision };
    case 'closed':
      return { kind: 'failed', code: result.code };
    case 'held':
    case 'unknown':
      return { kind: 'waiting', code: result.code };
    case 'idle':
      // An attempt cutroom-v2 turned away or an operator wrote off ends the request; one not sent yet only waits.
      return result.attempt.state === 'refused' || result.attempt.state === 'written_off'
        ? { kind: 'failed', code: result.attempt.state }
        : { kind: 'waiting', code: 'not_sent' };
    case 'refused':
      return { kind: 'waiting', code: result.code };
  }
}

/**
 * The order and follow of the operator, as a port another module may call (Rooms' Reel queue, #966). It reuses `makeOrder` and `makeFollow`
 * unchanged: the same checks, the same ledger, the same one-job-at-a-time rule, the same copy, check and publication. What it adds is
 * only the closed answer; no request bytes, job id or result text leave this function. Each call is safe to repeat, and none keeps a
 * transaction or a lock open across the engine or a file copy.
 */
export function makeReelOrders(ports: CutroomV2Ports) {
  const order = makeOrder(ports);
  const follow = makeFollow(ports);
  return {
    /** Orders the Reel of a library recipe from its twin Scroll's current facts. Spends at most one job, only when it answers `placed`. */
    async order(recipeKey: string): Promise<ReelOrderOutcome> {
      const result = await order({ recipeKey });
      const asset =
        result.kind === 'refused' && result.code === 'already_published'
          ? (await ports.ledger.latestOfRecipe(recipeKey))?.asset
          : undefined;
      return outcomeOfOrder(result, {
        kind: 'already_published',
        reel: asset === null || asset === undefined ? undefined : { assetId: asset.assetId, revision: asset.revision },
      });
    },
    /** Looks at one attempt and takes it as far as it will go: when its job is done and approved, copies and publishes the Reel. */
    async follow(attemptId: string): Promise<ReelFollowOutcome> {
      return outcomeOfFollow(await follow({ attemptId }));
    },
  };
}

export type ReelOrders = ReturnType<typeof makeReelOrders>;
