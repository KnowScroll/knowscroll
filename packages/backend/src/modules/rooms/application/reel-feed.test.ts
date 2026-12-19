import { describe, expect, it, vi } from 'vitest';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import type {
  LibraryReelLimits,
  LibraryReelOutcome,
  ReelFollowOutcome,
  ReelOpenFollow,
  ReelOrderOutcome,
} from '../../content/public.js';
import { REEL_MAKING_PATIENCE_MS, REEL_QUEUE_PATIENCE_MS } from '../domain/reels.js';
import { makeReelFeed } from './reel-feed.js';
import type { LibraryReels, LiveReel, ReelEngine, ReelFeedStore, Settled } from './reel-ports.js';

const T0 = new Date('2026-12-12T10:00:00Z');
const reelOf = { assetId: '00000000-0000-4000-8000-000000000001', assetRevision: 1 };
const settled: Settled = { requests: 1, cards: 1 };

/** A queue that holds what the test sets and records what the feed changed. */
function world(live: readonly LiveReel[], options: { readonly markMaking?: number } = {}) {
  const calls: string[] = [];
  const store: ReelFeedStore = {
    live: () => Promise.resolve(live),
    markMaking: (recipeKey, attemptId) => {
      calls.push(`making:${recipeKey}:${attemptId}`);
      return Promise.resolve(options.markMaking ?? 1);
    },
    settleReady: (recipeKey, reel) => {
      calls.push(`ready:${recipeKey}:${reel.assetId}`);
      return Promise.resolve(settled);
    },
    settleFailed: (recipeKey, state, code, engineRan) => {
      calls.push(`${state}:${recipeKey}:${code}${engineRan ? ':ran' : ''}`);
      return Promise.resolve(settled);
    },
  };
  return { store, calls };
}

function engineOf(options: {
  order?: (recipeKey: string) => ReelOrderOutcome;
  follow?: (attemptId: string) => ReelFollowOutcome;
  followOpen?: () => ReelOpenFollow;
}) {
  const order = vi.fn((recipeKey: string) => Promise.resolve(options.order?.(recipeKey) ?? { kind: 'busy' as const }));
  const follow = vi.fn((attemptId: string) =>
    Promise.resolve(options.follow?.(attemptId) ?? { kind: 'running' as const }),
  );
  const followOpen = vi.fn(() => Promise.resolve(options.followOpen?.() ?? { kind: 'none' as const }));
  const engine: ReelEngine = { order, follow, followOpen };
  return { engine, order, follow, followOpen };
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

const feed = (store: ReelFeedStore, engine: ReelEngine, logEvent: LogEvent = vi.fn()) =>
  makeReelFeed({ store, engine, now: () => T0, logEvent });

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

  it('posts a failure card when the job failed before it ran, counts nothing and lets the next recipe go', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine } = engineOf({
      follow: () => ({ kind: 'failed', code: 'refused', engineRan: false }),
      order: () => ({ kind: 'placed', attemptId: 'attempt-2' }),
    });
    await feed(store, engine)();
    expect(calls).toEqual(['failed:a:refused', 'making:b:attempt-2']);
  });

  it('tells the store when a failure came after the engine ran and finished, so the job that was paid for still counts', async () => {
    const { store, calls } = world([making('a', 'attempt-1')]);
    const { engine } = engineOf({ follow: () => ({ kind: 'failed', code: 'not_approved', engineRan: true }) });
    await feed(store, engine)();
    expect(calls).toEqual(['failed:a:not_approved:ran']);
  });

  it('refuses, for nothing, a recipe whose job closed after the engine ran earlier today', async () => {
    const { store, calls } = world([queued('a')]);
    await feed(store, engineOf({ order: () => ({ kind: 'failed_today' }) }).engine)();
    expect(calls).toEqual(['refused:a:failed_today']);
  });

  it('waits, and orders nothing, when the engine could not say how a job stands', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine, order } = engineOf({ follow: () => ({ kind: 'waiting', code: 'engine_unreachable' }) });
    await feed(store, engine)();
    expect(order).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('gives up on a request that waited in the queue longer than the world will, with a failure card', async () => {
    const { store, calls } = world([queued('a', REEL_QUEUE_PATIENCE_MS / 60_000 + 1), queued('c', 2)]);
    const { engine, order } = engineOf({ order: () => ({ kind: 'busy' }) });
    await feed(store, engine)();
    expect(calls).toEqual(['failed:a:timed_out']);
    expect(order).toHaveBeenCalledWith('c');
  });

  it('never marks a request timed out while its attempt is still open: it says so in the log and keeps following', async () => {
    const slow = making('b', 'attempt-1', REEL_MAKING_PATIENCE_MS / 60_000 + 1);
    for (const open of [{ kind: 'running' }, { kind: 'waiting', code: 'engine_unreachable' }] as const) {
      const { store, calls } = world([slow, queued('c')]);
      const logEvent = vi.fn();
      const { engine, follow, order } = engineOf({ follow: () => open });
      await feed(store, engine, logEvent)();
      expect(follow).toHaveBeenCalledWith('attempt-1');
      expect(calls).toEqual([]);
      expect(order).not.toHaveBeenCalled();
      expect(logEvent).toHaveBeenCalledWith('rooms.reel_attempt_slow', { outcome: open.kind });
    }
  });

  it('settles a request that is past its patience as usual once its attempt has closed', async () => {
    const { store, calls } = world([making('b', 'attempt-1', REEL_MAKING_PATIENCE_MS / 60_000 + 1)]);
    const logEvent = vi.fn();
    await feed(
      store,
      engineOf({ follow: () => ({ kind: 'failed', code: 'not_approved', engineRan: true }) }).engine,
      logEvent,
    )();
    expect(calls).toEqual(['failed:b:not_approved:ran']);
    expect(logEvent).not.toHaveBeenCalledWith('rooms.reel_attempt_slow', expect.anything());
  });

  it('looks first at whatever attempt the ledger holds in flight, whoever owns it, and keeps the engine for it', async () => {
    const { store, calls } = world([queued('a')]);
    const { engine, order, followOpen } = engineOf({
      followOpen: () => ({ kind: 'followed', attemptId: 'orphan-1', outcome: { kind: 'running' } }),
    });
    await feed(store, engine)();
    expect(followOpen).toHaveBeenCalledTimes(1);
    expect(order).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('lets an orphaned attempt close with no request to settle, and then orders the next recipe', async () => {
    const { store, calls } = world([queued('a')]);
    const logEvent = vi.fn();
    const { engine, order } = engineOf({
      followOpen: () => ({
        kind: 'followed',
        attemptId: 'orphan-1',
        outcome: { kind: 'published', assetId: reelOf.assetId, revision: 1 },
      }),
      order: () => ({ kind: 'placed', attemptId: 'attempt-2' }),
    });
    await feed(store, engine, logEvent)();
    expect(calls).toEqual(['making:a:attempt-2']);
    expect(order).toHaveBeenCalledWith('a');
    expect(logEvent).toHaveBeenCalledWith('rooms.reel_fed', { outcome: 'unowned_made', count: 1 });
  });

  it('settles the requests of an attempt it already followed first, from that look, without following it again', async () => {
    const { store, calls } = world([making('a', 'attempt-1')]);
    const { engine, follow } = engineOf({
      followOpen: () => ({
        kind: 'followed',
        attemptId: 'attempt-1',
        outcome: { kind: 'published', assetId: reelOf.assetId, revision: 1 },
      }),
    });
    await feed(store, engine)();
    expect(follow).not.toHaveBeenCalled();
    expect(calls).toEqual([`ready:a:${reelOf.assetId}`]);
  });

  it('follows an attempt it placed even when no request was left to move to making, and logs it', async () => {
    const { store, calls } = world([queued('a')], { markMaking: 0 });
    const logEvent = vi.fn();
    const { engine, follow } = engineOf({ order: () => ({ kind: 'placed', attemptId: 'attempt-3' }) });
    await feed(store, engine, logEvent)();
    expect(calls).toEqual(['making:a:attempt-3']);
    expect(follow).toHaveBeenCalledWith('attempt-3');
    expect(logEvent).toHaveBeenCalledWith('rooms.reel_attempt_unowned', { outcome: 'placed' });
  });

  it('only follows when the world’s switch is off: nothing is ordered, and what the engine holds still ends', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine, order, follow } = engineOf({
      follow: () => ({ kind: 'failed', code: 'not_approved', engineRan: true }),
    });
    await feed(store, engine)({ mayOrder: false });
    expect(follow).toHaveBeenCalledWith('attempt-1');
    expect(order).not.toHaveBeenCalled();
    expect(calls).toEqual(['failed:a:not_approved:ran']);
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

describe('the Reel queue feed, for a Reel of every library Scroll (#1063, D-517)', () => {
  const limits: LibraryReelLimits = { dailyCap: 60, spendCapUsd: 31.8, takes: 2 };
  const libraryOf = (answer: LibraryReelOutcome = { kind: 'ordered', recipeKey: 'lib' }) => {
    const orderNext = vi.fn((_limits: LibraryReelLimits) => Promise.resolve(answer));
    const library: LibraryReels = { orderNext };
    return { library, orderNext };
  };
  const libraryFeed = (store: ReelFeedStore, engine: ReelEngine, library: LibraryReels, logEvent: LogEvent = vi.fn()) =>
    makeReelFeed({ store, engine, library, now: () => T0, logEvent });
  const on = { mayOrder: true, libraryMayOrder: true, libraryLimits: limits } as const;

  it('orders for the library when the engine is idle and no room has asked, with the limits of the turn, and logs only the kind', async () => {
    const { store, calls } = world([]);
    const { engine, order } = engineOf({});
    const { library, orderNext } = libraryOf();
    const logEvent = vi.fn();
    await libraryFeed(store, engine, library, logEvent)(on);
    expect(orderNext).toHaveBeenCalledTimes(1);
    expect(orderNext).toHaveBeenCalledWith(limits);
    expect(order).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(logEvent).toHaveBeenCalledWith('rooms.reel_fed', { outcome: 'library_ordered', count: 1 });
    // Nothing of the order leaves the log: no recipe key, no job.
    expect(JSON.stringify(logEvent.mock.calls)).not.toContain('lib"');
  });

  it('logs every answer of the library by its kind, and a cap by which one it was', async () => {
    const answers: [LibraryReelOutcome, string][] = [
      [{ kind: 'busy' }, 'library_busy'],
      [{ kind: 'engine_down' }, 'library_engine_down'],
      [{ kind: 'held', recipeKey: 'lib' }, 'library_held'],
      [{ kind: 'in_progress', recipeKey: 'lib' }, 'library_in_progress'],
      [{ kind: 'none' }, 'library_none'],
      [{ kind: 'capped', code: 'daily' }, 'library_capped_daily'],
      [{ kind: 'capped', code: 'spend' }, 'library_capped_spend'],
      [{ kind: 'capped', code: 'failures' }, 'library_capped_failures'],
      [{ kind: 'refused', code: 'engine_unauthorized' }, 'library_refused'],
    ];
    for (const [answer, outcome] of answers) {
      const logEvent = vi.fn();
      await libraryFeed(world([]).store, engineOf({}).engine, libraryOf(answer).library, logEvent)(on);
      expect(logEvent).toHaveBeenCalledWith('rooms.reel_fed', { outcome, count: 1 });
    }
  });

  it('puts a queued room request first: it is ordered, and the library is not asked', async () => {
    const { store, calls } = world([queued('a')]);
    const { engine, order } = engineOf({ order: () => ({ kind: 'placed', attemptId: 'attempt-1' }) });
    const { library, orderNext } = libraryOf();
    await libraryFeed(store, engine, library)(on);
    expect(order).toHaveBeenCalledWith('a');
    expect(calls).toEqual(['making:a:attempt-1']);
    expect(orderNext).not.toHaveBeenCalled();
  });

  it('does not ask the library while a room request waits on a busy engine', async () => {
    const { store } = world([queued('a')]);
    const { library, orderNext } = libraryOf();
    await libraryFeed(store, engineOf({ order: () => ({ kind: 'busy' }) }).engine, library)(on);
    expect(orderNext).not.toHaveBeenCalled();
  });

  it('asks the library after a room request ended without an order, unless another room request still waits', async () => {
    const refuse = engineOf({ order: () => ({ kind: 'refused', code: 'too_few_facts' }) });
    const alone = libraryOf();
    await libraryFeed(world([queued('a')]).store, refuse.engine, alone.library)(on);
    expect(alone.orderNext).toHaveBeenCalledTimes(1);
    const crowded = libraryOf();
    await libraryFeed(world([queued('a', 30), queued('b', 5)]).store, refuse.engine, crowded.library)(on);
    expect(crowded.orderNext).not.toHaveBeenCalled();
  });

  it('orders nothing for the library while the engine holds a job', async () => {
    const { store } = world([making('a', 'attempt-1')]);
    const { engine } = engineOf({ follow: () => ({ kind: 'running' }) });
    const { library, orderNext } = libraryOf();
    await libraryFeed(store, engine, library)(on);
    expect(orderNext).not.toHaveBeenCalled();
    // The same for a job nobody asked for: the ledger's open attempt keeps the engine.
    const held = engineOf({ followOpen: () => ({ kind: 'followed', attemptId: 'x', outcome: { kind: 'running' } }) });
    const second = libraryOf();
    await libraryFeed(world([]).store, held.engine, second.library)(on);
    expect(second.orderNext).not.toHaveBeenCalled();
  });

  it('orders nothing for the library when the switch is off, whatever else the turn does', async () => {
    const { library, orderNext } = libraryOf();
    await libraryFeed(world([]).store, engineOf({}).engine, library)();
    await libraryFeed(world([]).store, engineOf({}).engine, library)({ mayOrder: true, libraryLimits: limits });
    await libraryFeed(world([]).store, engineOf({}).engine, library)({ libraryMayOrder: false, libraryLimits: limits });
    expect(orderNext).not.toHaveBeenCalled();
  });

  it('orders nothing for the library without limits or without a library port', async () => {
    const { library, orderNext } = libraryOf();
    await libraryFeed(world([]).store, engineOf({}).engine, library)({ libraryMayOrder: true });
    expect(orderNext).not.toHaveBeenCalled();
    await expect(
      feed(world([]).store, engineOf({}).engine)({ libraryMayOrder: true, libraryLimits: limits }),
    ).resolves.toBeUndefined();
  });

  it('lets the library order when the room switch is off, and still follows what the engine holds first', async () => {
    const { store, calls } = world([making('a', 'attempt-1'), queued('b')]);
    const { engine, order } = engineOf({ follow: () => ({ kind: 'failed', code: 'not_approved', engineRan: true }) });
    const { library, orderNext } = libraryOf();
    await libraryFeed(store, engine, library)({ mayOrder: false, libraryMayOrder: true, libraryLimits: limits });
    expect(calls).toEqual(['failed:a:not_approved:ran']);
    expect(order).not.toHaveBeenCalled();
    expect(orderNext).toHaveBeenCalledTimes(1);
  });
});
