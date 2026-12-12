import { describe, expect, it, vi } from 'vitest';
import type { ReelFollowOutcome, ReelOrderOutcome } from '../../content/public.js';
import { REEL_MAKING_PATIENCE_MS, REEL_QUEUE_PATIENCE_MS } from '../domain/reels.js';
import { makeReelFeed } from './reel-feed.js';
import type { LiveReel, ReelEngine, ReelFeedStore, Settled } from './reel-ports.js';

const T0 = new Date('2026-12-12T10:00:00Z');
const reelOf = { assetId: '00000000-0000-4000-8000-000000000001', assetRevision: 1 };
const settled: Settled = { requests: 1, cards: 1 };

/** A queue that holds what the test sets and records what the feed changed. */
function world(live: readonly LiveReel[]) {
  const calls: string[] = [];
  const store: ReelFeedStore = {
    live: () => Promise.resolve(live),
    markMaking: (recipeKey, attemptId) => {
      calls.push(`making:${recipeKey}:${attemptId}`);
      return Promise.resolve(1);
    },
    settleReady: (recipeKey, reel) => {
      calls.push(`ready:${recipeKey}:${reel.assetId}`);
      return Promise.resolve(settled);
    },
    settleFailed: (recipeKey, state, code) => {
      calls.push(`${state}:${recipeKey}:${code}`);
      return Promise.resolve(settled);
    },
  };
  return { store, calls };
}

function engineOf(options: {
  order?: (recipeKey: string) => ReelOrderOutcome;
  follow?: (attemptId: string) => ReelFollowOutcome;
}) {
  const order = vi.fn((recipeKey: string) => Promise.resolve(options.order?.(recipeKey) ?? { kind: 'busy' as const }));
  const follow = vi.fn((attemptId: string) =>
    Promise.resolve(options.follow?.(attemptId) ?? { kind: 'running' as const }),
  );
  const engine: ReelEngine = { order, follow };
  return { engine, order, follow };
}

const queued = (recipeKey: string, minutesAgo = 1): LiveReel => ({
  recipeKey,
  state: 'queued',
  attemptId: null,
  since: new Date(T0.getTime() - minutesAgo * 60_000),
});
const making = (recipeKey: string, attemptId: string, minutesAgo = 5): LiveReel => ({
  recipeKey,
  state: 'making',
  attemptId,
  since: new Date(T0.getTime() - minutesAgo * 60_000),
});

const feed = (store: ReelFeedStore, engine: ReelEngine) =>
  makeReelFeed({ store, engine, now: () => T0, logEvent: vi.fn() });

describe('the Reel queue feed', () => {
  it('places one order for the oldest queued recipe and moves it to making', async () => {
    const { store, calls } = world([queued('a', 30), queued('b', 5)]);
    const { engine, order } = engineOf({ order: () => ({ kind: 'placed', attemptId: 'attempt-1' }) });
    await feed(store, engine)();
    expect(order).toHaveBeenCalledTimes(1);
    expect(order).toHaveBeenCalledWith('a');
    expect(calls).toEqual(['making:a:attempt-1']);
  });

  it('leaves everything queued while the engine is busy, and does not try the next recipe', async () => {
    const { store, calls } = world([queued('a', 30), queued('b', 5)]);
    const { engine, order } = engineOf({ order: () => ({ kind: 'busy' }) });
    await feed(store, engine)();
    expect(order).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });

  it('leaves a request queued when the engine is down or the order was held', async () => {
    for (const outcome of [{ kind: 'engine_down' }, { kind: 'held', code: 'attempt_conflict' }] as const) {
      const { store, calls } = world([queued('a')]);
      await feed(store, engineOf({ order: () => outcome }).engine)();
      expect(calls).toEqual([]);
    }
  });

  it('joins an attempt another order already holds', async () => {
    const { store, calls } = world([queued('a')]);
    await feed(store, engineOf({ order: () => ({ kind: 'in_progress', attemptId: 'attempt-9' }) }).engine)();
    expect(calls).toEqual(['making:a:attempt-9']);
  });

  it('posts a Reel the library already holds, to every asking room, with nothing ordered', async () => {
    const { store, calls } = world([queued('a')]);
    await feed(
      store,
      engineOf({ order: () => ({ kind: 'already_published', reel: { assetId: reelOf.assetId, revision: 1 } }) }).engine,
    )();
    expect(calls).toEqual([`ready:a:${reelOf.assetId}`]);
  });

  it('ends a request the engine’s own rules refuse, as refused, without counting it', async () => {
    for (const code of ['too_few_facts', 'twin_missing', 'recipe_unknown']) {
      const { store, calls } = world([queued('a')]);
      await feed(store, engineOf({ order: () => ({ kind: 'refused', code }) }).engine)();
      expect(calls).toEqual([`refused:a:${code}`]);
    }
  });

  it('follows what the engine holds before it orders, and does not order while the job runs', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine, order, follow } = engineOf({ follow: () => ({ kind: 'running' }) });
    await feed(store, engine)();
    expect(follow).toHaveBeenCalledWith('attempt-1');
    expect(order).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('posts the Reel when the job is done and orders the next recipe in the same run', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine, order } = engineOf({
      follow: () => ({ kind: 'published', assetId: reelOf.assetId, revision: 1 }),
      order: () => ({ kind: 'placed', attemptId: 'attempt-2' }),
    });
    await feed(store, engine)();
    expect(calls).toEqual([`ready:a:${reelOf.assetId}`, 'making:b:attempt-2']);
    expect(order).toHaveBeenCalledWith('b');
  });

  it('posts a failure card when the job failed, counts nothing and lets the next recipe go', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine } = engineOf({
      follow: () => ({ kind: 'failed', code: 'job_failed' }),
      order: () => ({ kind: 'placed', attemptId: 'attempt-2' }),
    });
    await feed(store, engine)();
    expect(calls).toEqual(['failed:a:job_failed', 'making:b:attempt-2']);
  });

  it('waits, and orders nothing, when the engine could not say how a job stands', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine, order } = engineOf({ follow: () => ({ kind: 'waiting', code: 'engine_unreachable' }) });
    await feed(store, engine)();
    expect(order).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('gives up on a request that waited longer than the world will, with a failure card', async () => {
    const { store, calls } = world([
      queued('a', REEL_QUEUE_PATIENCE_MS / 60_000 + 1),
      making('b', 'attempt-1', REEL_MAKING_PATIENCE_MS / 60_000 + 1),
      queued('c', 2),
    ]);
    const { engine, follow, order } = engineOf({ order: () => ({ kind: 'busy' }) });
    await feed(store, engine)();
    expect(calls).toEqual(['failed:a:timed_out', 'failed:b:timed_out']);
    expect(follow).not.toHaveBeenCalled();
    expect(order).toHaveBeenCalledWith('c');
  });

  it('does nothing at all when nothing is live', async () => {
    const { store, calls } = world([]);
    const { engine, order, follow } = engineOf({});
    await feed(store, engine)();
    expect(calls).toEqual([]);
    expect(order).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
  });
});
