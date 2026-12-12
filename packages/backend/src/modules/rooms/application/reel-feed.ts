import type { LogEvent } from '../../../infrastructure/observability/index.js';
import { isLive, runsOutOfPatience } from '../domain/reels.js';
import type { LiveReel, ReelEngine, ReelFeedStore } from './reel-ports.js';

export interface ReelFeedPorts {
  readonly store: ReelFeedStore;
  /** cutroom-v2 through Content's port. The feed is composed only where the world has one. */
  readonly engine: ReelEngine;
  readonly now: () => Date;
  readonly logEvent: LogEvent;
}

/** The worker's consumer of `rooms.reel-feed`. */
export type ReelFeed = () => Promise<void>;

/**
 * One turn of the Reel queue's feed (v6 5.7, D-500): the only thing that spends in front of cutroom-v2 for a room, and it spends at most one
 * order. In this order: (1) a request that waited longer than the world will wait ends as failed; (2) what the engine holds is followed
 * (`follow` copies and publishes a finished, approved cut exactly as the operator's does): a Reel made is posted as a card to every room that
 * asked, a job that failed or a cut that did not pass posts a failure card to each, and a job still running keeps the engine busy; (3) when
 * the engine holds nothing, the oldest queued recipe is ordered, once: `busy`, `engine_down` and `held` leave it queued and try again at the
 * next turn, a Reel the library already holds is posted, and a Scroll cutroom-v2's own rules turn away (`too_few_facts`, `twin_missing`,
 * `recipe_unknown`) ends as refused. Nothing counts for a request that failed or was refused. Every change names the state it starts from, so
 * a redelivered or overlapping turn changes nothing twice and, since the ledger of cutroom-v2 refuses a second order while one is live,
 * orders nothing twice. No model is called here and no transaction is open while the engine is.
 */
export function makeReelFeed(p: ReelFeedPorts): ReelFeed {
  return async () => {
    const now = p.now();
    const note = (outcome: string, count = 1) => p.logEvent('rooms.reel_fed', { outcome, count });
    let live: readonly LiveReel[] = await p.store.live();

    for (const request of live.filter((candidate) => runsOutOfPatience(candidate.state, candidate.since, now))) {
      const ended = await p.store.settleFailed(request.recipeKey, 'failed', 'timed_out', now);
      note('gave_up', ended.requests);
    }
    live = live.filter((request) => isLive(request.state) && !runsOutOfPatience(request.state, request.since, now));

    // Whether the engine may still hold a job after this turn's looks: a job that runs, or one whose state could not be read.
    let engineHolds = false;
    for (const request of live.filter((candidate) => candidate.state === 'making')) {
      if (request.attemptId === null) continue;
      const looked = await p.engine.follow(request.attemptId);
      if (looked.kind === 'published') {
        const done = await p.store.settleReady(
          request.recipeKey,
          { assetId: looked.assetId, assetRevision: looked.revision },
          now,
        );
        note('made', done.requests);
      } else if (looked.kind === 'failed') {
        const done = await p.store.settleFailed(request.recipeKey, 'failed', looked.code, now);
        note('failed', done.requests);
      } else {
        engineHolds = true;
        note(looked.kind === 'running' ? 'running' : 'waiting');
      }
    }
    if (engineHolds) return;

    const next = live.find((candidate) => candidate.state === 'queued');
    if (next === undefined) return;
    const ordered = await p.engine.order(next.recipeKey);
    switch (ordered.kind) {
      case 'placed':
      case 'in_progress': {
        const moved = await p.store.markMaking(next.recipeKey, ordered.attemptId, now);
        note(ordered.kind, moved);
        return;
      }
      case 'already_published': {
        if (ordered.reel === undefined) {
          const done = await p.store.settleFailed(next.recipeKey, 'failed', 'reel_not_named', now);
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
        const done = await p.store.settleFailed(next.recipeKey, 'refused', ordered.code, now);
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
