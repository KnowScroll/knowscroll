import type { LogEvent } from '../../../infrastructure/observability/index.js';
import type { ReelFollowOutcome } from '../../content/public.js';
import { isLive, runsOutOfPatience } from '../domain/reels.js';
import type { LiveReel, ReelEngine, ReelFeedStore } from './reel-ports.js';

export interface ReelFeedPorts {
  readonly store: ReelFeedStore;
  /** cutroom-v2 through Content's port. The feed is composed only where the world has one. */
  readonly engine: ReelEngine;
  readonly now: () => Date;
  readonly logEvent: LogEvent;
}

/**
 * The worker's consumer of `rooms.reel-feed`. `mayOrder` is the world's switch: off, a turn only follows what the engine holds (so a job
 * that was running when the switch was turned off still ends, is imported and posted) and orders nothing.
 */
export type ReelFeed = (options?: { readonly mayOrder?: boolean }) => Promise<void>;

/**
 * One turn of the Reel queue's feed (v6 5.7, D-500): the only thing that spends in front of cutroom-v2 for a room, and it spends at most one
 * order. In this order: (1) whatever attempt the ledger holds in flight is followed, whoever owns it (a room's request, an operator's order,
 * or none: its room was deleted, its asker's account went before it was written down, the switch was turned off), so no job is ever left
 * holding the engine for the whole world with nobody looking; (2) a request that waited in the queue longer than the world will wait ends
 * as failed; (3) what the engine holds for a request is followed (`follow` copies and publishes a finished, approved cut exactly as the
 * operator's does): a Reel made is posted as a card to every room that asked, a job that failed or a cut that did not pass posts a failure
 * card to each, and a job still running keeps the engine busy, however long it has run: a request is never given up on while its attempt is
 * open, it is only logged as slow; (4) when the engine holds nothing and the world's switch is on, the oldest queued recipe is ordered, once:
 * `busy`, `engine_down` and `held` leave it queued and try again at the next turn, a Reel the library already holds is posted, and a Scroll
 * cutroom-v2's own rules turn away (`too_few_facts`, `twin_missing`, `recipe_unknown`), or a recipe that failed after the engine ran earlier
 * today (`failed_today`), ends as refused. Nothing counts for a request that failed before the engine ran or was refused. Every change names
 * the state it starts from, so a redelivered or overlapping turn changes nothing twice and, since the ledger of cutroom-v2 refuses a second
 * order while one is live, orders nothing twice. No model is called here and no transaction is open while the engine is.
 */
export function makeReelFeed(p: ReelFeedPorts): ReelFeed {
  return async (options = {}) => {
    const mayOrder = options.mayOrder !== false;
    const now = p.now();
    const note = (outcome: string, count = 1) => p.logEvent('rooms.reel_fed', { outcome, count });
    let live: readonly LiveReel[] = await p.store.live();

    // Whether the engine may still hold a job after this turn's looks: a job that runs, or one whose state could not be read.
    let engineHolds = false;
    // What this turn already saw of each attempt, so a request that owns the attempt in flight is settled from that look and not a second one.
    const looked = new Map<string, ReelFollowOutcome>();
    const open = await p.engine.followOpen();
    if (open.kind === 'followed') {
      looked.set(open.attemptId, open.outcome);
      const owned = live.some((request) => request.attemptId === open.attemptId);
      const ended = open.outcome.kind === 'published' || open.outcome.kind === 'failed';
      if (!ended) engineHolds = true;
      if (!owned) note(`unowned_${open.outcome.kind === 'published' ? 'made' : open.outcome.kind}`);
    }

    for (const request of live.filter(
      (candidate) =>
        candidate.state === 'queued' &&
        candidate.attemptId === null &&
        runsOutOfPatience(candidate.state, candidate.since, now),
    )) {
      const ended = await p.store.settleFailed(request.recipeKey, 'failed', 'timed_out', false, now);
      note('gave_up', ended.requests);
      live = live.filter((candidate) => candidate !== request);
    }
    live = live.filter((request) => isLive(request.state));

    for (const request of live.filter((candidate) => candidate.state === 'making')) {
      if (request.attemptId === null) continue;
      const seen = looked.get(request.attemptId) ?? (await p.engine.follow(request.attemptId));
      if (seen.kind === 'published') {
        const done = await p.store.settleReady(
          request.recipeKey,
          { assetId: seen.assetId, assetRevision: seen.revision },
          now,
        );
        note('made', done.requests);
      } else if (seen.kind === 'failed') {
        const done = await p.store.settleFailed(request.recipeKey, 'failed', seen.code, seen.engineRan, now);
        note('failed', done.requests);
      } else {
        engineHolds = true;
        note(seen.kind === 'running' ? 'running' : 'waiting');
        // The job is still the engine's to end: waiting for it is honest, giving up on it would let a second order be placed over it.
        if (runsOutOfPatience(request.state, request.since, now))
          p.logEvent('rooms.reel_attempt_slow', { outcome: seen.kind });
      }
    }
    if (engineHolds || !mayOrder) return;

    const next = live.find((candidate) => candidate.state === 'queued');
    if (next === undefined) return;
    const ordered = await p.engine.order(next.recipeKey);
    switch (ordered.kind) {
      case 'placed':
      case 'in_progress': {
        const moved = await p.store.markMaking(next.recipeKey, ordered.attemptId, now);
        note(ordered.kind, moved);
        if (moved === 0) {
          // The asks went (their room or account was deleted between the order and this write) but the job is the engine's now: look at it,
          // and every later turn finds it in flight.
          p.logEvent('rooms.reel_attempt_unowned', { outcome: ordered.kind });
          const after = await p.engine.follow(ordered.attemptId);
          note(`unowned_${after.kind === 'published' ? 'made' : after.kind}`);
        }
        return;
      }
      case 'already_published': {
        if (ordered.reel === undefined) {
          const done = await p.store.settleFailed(next.recipeKey, 'failed', 'reel_not_named', false, now);
          note('failed', done.requests);
          return;
        }
        const done = await p.store.settleReady(
          next.recipeKey,
          { assetId: ordered.reel.assetId, assetRevision: ordered.reel.revision },
          now,
        );
        note('made', done.requests);
        return;
      }
      case 'refused': {
        const done = await p.store.settleFailed(next.recipeKey, 'refused', ordered.code, false, now);
        note('refused', done.requests);
        return;
      }
      case 'failed_today': {
        const done = await p.store.settleFailed(next.recipeKey, 'refused', 'failed_today', false, now);
        note('refused', done.requests);
        return;
      }
      case 'busy':
      case 'engine_down':
      case 'held':
        note(ordered.kind);
        return;
    }
  };
}
