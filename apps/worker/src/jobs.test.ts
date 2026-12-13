import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { releaseQueues } from '@knowscroll/backend/job-queues';
import { COMPOSE_ENCOUNTER, type ComposeEncounter, type ComposerSnapshot } from '@knowscroll/backend/modules/composer';
import {
  RUN_FEED_HEARTBEAT,
  RUN_REEL_FEED,
  feedHeartbeatQueue,
  reelFeedQueue,
} from '@knowscroll/backend/modules/rooms';
import { CATALOGUE, ORDER_REEL_FOR_RECIPE } from '@knowscroll/backend/modules/content';
import { RUN_WATCHDOG, watchdogQueue } from '@knowscroll/backend/modules/operator';
import { jobWiring } from './jobs.js';
import { DATABASE, WORKER_CONFIG } from './tokens.js';

/** A labelled CI fixture: a vertical move with nothing to offer, which still names the policy it was made under. */
const SNAPSHOT: ComposerSnapshot = {
  universeId: 'ci-universe',
  privacyEpoch: 1,
  evaluatedAt: '2026-10-31T12:00:00.000Z',
  seed: 'ci-seed',
  mode: 'vertical',
  intent: { language: 'en', topicIds: [], text: '' },
  candidates: [],
  explorationPool: [],
  watermarks: { catalog: 'c', continuity: 'none', taxonomy: 't', context: 'x' },
};

describe('the worker ranks buffers under the policy its own configuration sets (KS_COMPOSER_POLICY, D-190)', () => {
  const providers = jobWiring.filter(
    (provider) => typeof provider === 'object' && 'provide' in provider && provider.provide === COMPOSE_ENCOUNTER,
  );

  it('builds the compose provider from the worker configuration token, not from a fixed policy', () => {
    expect(providers).toHaveLength(1);
    const provider = providers[0]!;
    // A fixed `composerProviders()` would give a `useValue`; the configured one is a factory over the worker's token.
    expect('useValue' in provider).toBe(false);
    expect(provider).toMatchObject({ inject: [WORKER_CONFIG] });
  });

  it('makes a decision under v0 by default and under v1, v2 or v3 only when the configuration says so', () => {
    const provider = providers[0]!;
    if (!('useFactory' in provider)) throw new Error('CI expected a factory provider');
    const composeUnder = (composerPolicy: 'v0' | 'v1' | 'v2' | 'v3') =>
      (provider.useFactory as (config: { composerPolicy: 'v0' | 'v1' | 'v2' | 'v3' }) => ComposeEncounter)({
        composerPolicy,
      });
    expect(composeUnder('v0')(SNAPSHOT).policyVersion).toBe('composer-policy.v0');
    expect(composeUnder('v1')(SNAPSHOT).policyVersion).toBe('composer-policy.v1');
    expect(composeUnder('v2')(SNAPSHOT).policyVersion).toBe('composer-policy.v2');
    expect(composeUnder('v3')(SNAPSHOT).policyVersion).toBe('composer-policy.v3');
  });
});

describe('the residents’ heartbeat (rooms.feed-heartbeat, v3 R-8, D-248)', () => {
  it('is a declared release queue that looks every ten minutes, at rooms that have someone in them, with a payload of its version only', () => {
    const declared = releaseQueues.find((queue) => queue.name === feedHeartbeatQueue.name);
    expect(declared?.schedule).toEqual({ cron: '*/10 * * * *', payload: { v: 1 } });
    expect(feedHeartbeatQueue.payload.safeParse({ v: 1 }).success).toBe(true);
    // It names no person and no universe: its work is the room's own.
    expect(feedHeartbeatQueue.payload.safeParse({ v: 1, universeId: 'x' }).success).toBe(false);
    expect(feedHeartbeatQueue.payload.safeParse({ v: 1, roomId: 'x' }).success).toBe(false);
  });

  it('has its consumer built from the worker wiring', () => {
    const provided = jobWiring.filter(
      (provider) => typeof provider === 'object' && 'provide' in provider && provider.provide === RUN_FEED_HEARTBEAT,
    );
    expect(provided).toHaveLength(1);
  });
});

describe('the Reel queue feed (rooms.reel-feed, #966, D-500)', () => {
  const providerOf = (token: symbol) =>
    jobWiring.filter((provider) => typeof provider === 'object' && 'provide' in provider && provider.provide === token);

  it('is a declared release queue that looks every minute, with a payload of its version only', () => {
    const declared = releaseQueues.find((queue) => queue.name === reelFeedQueue.name);
    expect(declared?.schedule).toEqual({ cron: '* * * * *', payload: { v: 1 } });
    expect(reelFeedQueue.payload.safeParse({ v: 1 }).success).toBe(true);
    // It names no person, no room and no Scroll: the queue's rows are read when it runs.
    for (const extra of [{ universeId: 'x' }, { roomId: 'x' }, { recipeKey: 'x' }])
      expect(reelFeedQueue.payload.safeParse({ v: 1, ...extra }).success).toBe(false);
  });

  it('has its feed and its order port built from the worker wiring', () => {
    expect(providerOf(RUN_REEL_FEED)).toHaveLength(1);
    expect(providerOf(ORDER_REEL_FOR_RECIPE)).toHaveLength(1);
  });

  it('orders nothing where the worker holds no cutroom-v2 settings: the port and the feed are null there, and the token is read nowhere else', () => {
    const [orders] = providerOf(ORDER_REEL_FOR_RECIPE);
    const [feed] = providerOf(RUN_REEL_FEED);
    if (orders === undefined || !('useFactory' in orders) || feed === undefined || !('useFactory' in feed))
      throw new Error('CI expected factory providers');
    expect(orders).toMatchObject({ inject: [DATABASE, WORKER_CONFIG, expect.anything()] });
    const noEngine = { world: 'dev', cutroomV2: undefined };
    expect((orders.useFactory as (...args: unknown[]) => unknown)({}, noEngine, () => undefined)).toBeNull();
    expect((feed.useFactory as (...args: unknown[]) => unknown)({}, null, () => undefined)).toBeNull();
  });
});

describe('the hourly watchdog (operator.watchdog, #674, D-411)', () => {
  it('is a declared release queue that runs every hour, with a payload of its version only', () => {
    const declared = releaseQueues.find((queue) => queue.name === watchdogQueue.name);
    expect(declared?.schedule).toEqual({ cron: '7 * * * *', payload: { v: 1 } });
    expect(watchdogQueue.payload.safeParse({ v: 1 }).success).toBe(true);
    // It names no person and no universe: it reads code-only observations.
    expect(watchdogQueue.payload.safeParse({ v: 1, universeId: 'x' }).success).toBe(false);
  });

  it('has its consumer built from the worker wiring', () => {
    const provided = jobWiring.filter(
      (provider) => typeof provider === 'object' && 'provide' in provider && provider.provide === RUN_WATCHDOG,
    );
    expect(provided).toHaveLength(1);
  });
});

describe('the topic catalogue (D-419)', () => {
  it('is provided once to every module the worker composes, over the process database', () => {
    const providers = jobWiring.filter(
      (provider) => typeof provider === 'object' && 'provide' in provider && provider.provide === CATALOGUE,
    );
    expect(providers).toHaveLength(1);
    expect(providers[0]).toMatchObject({ inject: [DATABASE] });
  });
});
