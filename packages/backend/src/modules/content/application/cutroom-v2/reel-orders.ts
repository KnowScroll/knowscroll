import { LIBRARY_FAILURE_STREAK } from '../../domain/cutroom-v2/spend.js';
import { makeFollow, type FollowResult } from './follow.js';
import { isOpen, makeOrder, type OrderResult } from './order.js';
import type { AttemptRecord, CutroomV2Ports } from './ports.js';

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
  | { readonly kind: 'held'; readonly code: string }
  /**
   * The recipe's last attempt ended today (UTC) after cutroom-v2 had finished its job and was never published: the job was paid for and its
   * Reel did not pass. Nothing was sent, and nothing is ordered again for this recipe until tomorrow.
   */
  | { readonly kind: 'failed_today' };

/** How an attempt stands after one look. A finished and approved job has been copied and published by the same look. */
export type ReelFollowOutcome =
  | { readonly kind: 'running' }
  | { readonly kind: 'published'; readonly assetId: string; readonly revision: number }
  /**
   * Nothing will be published for this attempt: the job failed, the cut was not approved, or the file did not pass. `engineRan` is whether
   * cutroom-v2 had finished its job when it closed (so it may have been paid for), and false for one refused, never sent or written off
   * before it ended.
   */
  | { readonly kind: 'failed'; readonly code: string; readonly engineRan: boolean }
  /** Not decided yet (the engine could not be reached, the answer never came): look again later. */
  | { readonly kind: 'waiting'; readonly code: string };

/**
 * What one look at the attempt the ledger holds in flight came to. `none` when the world has no sent attempt that may still be running.
 * Whoever ordered it (a room's queue, an operator's `cutroom2 order`), it is the one thing holding the engine.
 */
export type ReelOpenFollow =
  | { readonly kind: 'none' }
  | { readonly kind: 'followed'; readonly attemptId: string; readonly outcome: ReelFollowOutcome };

/** What the world allows of ordering a Reel for a library Scroll nobody asked for (#1063, D-517). */
export interface LibraryReelLimits {
  /** The most attempts of this world sent in one UTC day, whoever ordered them. */
  readonly dailyCap: number;
  /** The most the world's cutroom-v2 attempts may have cost in all, in US dollars. */
  readonly spendCapUsd: number;
  /** The most attempts one Scroll may have that ran the engine (or that it turned away). */
  readonly takes: number;
}

/**
 * What one turn of library ordering came to, a closed set without request bytes, job ids or engine words. `ordered` is a job placed for
 * `recipeKey`; `in_progress` is a recipe that already had an attempt under way (it was followed); `busy`, `engine_down` and `held` mean
 * nothing was sent and the next turn asks again; `refused` is a request the engine itself turned away, which ends the turn; `capped` is a limit reached; `none` is no Scroll left that needs a Reel.
 */
export type LibraryReelOutcome =
  | { readonly kind: 'ordered'; readonly recipeKey: string }
  | { readonly kind: 'in_progress'; readonly recipeKey: string }
  | { readonly kind: 'busy' }
  | { readonly kind: 'engine_down' }
  | { readonly kind: 'held'; readonly recipeKey?: string }
  /** The engine turned the request away (a bad token, a bad request): nothing more is tried this turn. `code` is for logs and never shown. */
  | { readonly kind: 'refused'; readonly code: string }
  | { readonly kind: 'capped'; readonly code: 'daily' | 'spend' | 'failures' }
  | { readonly kind: 'none' };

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
      return { kind: 'failed', code: result.code, engineRan: false };
    case 'held':
    case 'unknown':
      return { kind: 'waiting', code: result.code };
    case 'idle':
      // An attempt cutroom-v2 turned away or an operator wrote off ends the request; one not sent yet only waits.
      return result.attempt.state === 'refused' || result.attempt.state === 'written_off'
        ? { kind: 'failed', code: result.attempt.state, engineRan: false }
        : { kind: 'waiting', code: 'not_sent' };
    case 'refused':
      return { kind: 'waiting', code: result.code };
  }
}

/** Whether an attempt ended after cutroom-v2 finished its job (so the job was paid for) without a Reel to show for it. */
const closedAfterRun = (attempt: AttemptRecord): boolean =>
  attempt.jobStatus !== null && attempt.asset === null && !isOpen(attempt);

const utcDay = (instant: Date): string => instant.toISOString().slice(0, 10);

/**
 * The order and follow of the operator, as a port another module may call (Rooms' Reel queue, #966). It reuses `makeOrder` and `makeFollow`
 * unchanged: the same checks, the same ledger, the same one-job-at-a-time rule, the same copy, check and publication. What it adds is
 * the closed answer (no request bytes, job id or result text leave this function), the look at whatever is in flight, and one rule: a recipe
 * whose last attempt ended today after the engine had finished is not ordered again until the next UTC day. Each call is safe to repeat, and
 * none keeps a transaction or a lock open across the engine or a file copy.
 */
export function makeReelOrders(ports: CutroomV2Ports, now: () => Date = () => new Date()) {
  const order = makeOrder(ports);
  const follow = makeFollow(ports);
  /** Looks at one attempt and takes it as far as it will go: when its job is done and approved, copies and publishes the Reel. */
  const followAttempt = async (attemptId: string): Promise<ReelFollowOutcome> => {
    const outcome = outcomeOfFollow(await follow({ attemptId }));
    if (outcome.kind !== 'failed') return outcome;
    const attempt = await ports.ledger.readAttempt(attemptId);
    return { ...outcome, engineRan: attempt !== undefined && attempt.jobStatus !== null };
  };
  const orderOne = async (recipeKey: string): Promise<ReelOrderOutcome> => {
    const last = await ports.ledger.latestOfRecipe(recipeKey);
    if (
      last !== undefined &&
      closedAfterRun(last) &&
      last.finishedAt !== null &&
      utcDay(last.finishedAt) === utcDay(now())
    )
      return { kind: 'failed_today' };
    const result = await order({ recipeKey });
    const asset =
      result.kind === 'refused' && result.code === 'already_published'
        ? (await ports.ledger.latestOfRecipe(recipeKey))?.asset
        : undefined;
    return outcomeOfOrder(result, {
      kind: 'already_published',
      reel: asset === null || asset === undefined ? undefined : { assetId: asset.assetId, revision: asset.revision },
    });
  };
  return {
    /** Orders the Reel of a library recipe from its twin Scroll's current facts. Spends at most one job, only when it answers `placed`. */
    order: orderOne,
    /**
     * Orders the Reel of the oldest library Scroll that has none, when no room asked for one (#1063, D-517). Nothing is sent while an attempt is
     * in flight or a limit is reached. Candidates are the world's (`libraryCandidates`); each goes through the same `order` as a room's request, so
     * every check of an order applies, and a candidate it refuses for good or that failed earlier today is skipped for this turn. The first
     * other answer ends the turn. Spends at most one job, only when it answers `ordered`; every other path reads the database.
     */
    async orderNextLibraryReel(limits: LibraryReelLimits): Promise<LibraryReelOutcome> {
      if ((await ports.ledger.inFlight()) !== undefined) return { kind: 'busy' };
      if ((await ports.ledger.attemptsSentOn(utcDay(now()))) >= limits.dailyCap)
        return { kind: 'capped', code: 'daily' };
      if ((await ports.ledger.totalCostUsd()) >= limits.spendCapUsd) return { kind: 'capped', code: 'spend' };
      // D-464's brake: sent requests in a row that ran the engine or were turned away and made no Reel, all today, stop the library until the next UTC day.
      const recent = await ports.ledger.lastRan(LIBRARY_FAILURE_STREAK);
      if (
        recent.length === LIBRARY_FAILURE_STREAK &&
        recent.every((attempt) => !attempt.published && utcDay(attempt.finishedAt) === utcDay(now()))
      )
        return { kind: 'capped', code: 'failures' };
      for (const recipeKey of await ports.worldFacts.libraryCandidates(limits.takes)) {
        const answer = await orderOne(recipeKey);
        switch (answer.kind) {
          case 'refused':
            // A refusal about the Scroll is passed over. One by the engine (`engine_...`) means a request was sent and saved: end the turn, or a
            // bad token or request would send one for every Scroll and use every Scroll's takes.
            if (answer.code.startsWith('engine_')) return { kind: 'refused', code: answer.code };
            continue;
          case 'failed_today':
          case 'already_published':
            continue;
          case 'placed':
            return { kind: 'ordered', recipeKey };
          case 'in_progress':
            // Finished or sent earlier and not yet published (a held copy, a late answer): nothing else looks at it, so look now.
            // If it is still held and nothing is in flight, it must not stall the rest: go on to the next Scroll.
            if (
              (await followAttempt(answer.attemptId)).kind === 'published' ||
              (await ports.ledger.inFlight()) !== undefined
            )
              return { kind: 'in_progress', recipeKey };
            continue;
          case 'busy':
          case 'engine_down':
            return { kind: answer.kind };
          case 'held':
            return { kind: 'held', recipeKey };
        }
      }
      return { kind: 'none' };
    },
    follow: followAttempt,
    /** Looks at the one sent attempt that may still be running in this world, whoever ordered it, so that nothing is left holding the engine. */
    async followOpen(): Promise<ReelOpenFollow> {
      const open = await ports.ledger.inFlight();
      if (open === undefined) return { kind: 'none' };
      return { kind: 'followed', attemptId: open.id, outcome: await followAttempt(open.id) };
    },
  };
}

export type ReelOrders = ReturnType<typeof makeReelOrders>;
