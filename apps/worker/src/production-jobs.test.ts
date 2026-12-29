import { describe, expect, it } from 'vitest';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { produceScrollJob } from '@knowscroll/backend/modules/content';
import { scrollProductionConsumers } from './production-jobs.js';

const cap = { requestsPerDay: 1, tokensPerDay: 1 };
/** The only part of a worker's configuration that these consumers read before they are asked to work: a key that opens nothing, and a budget. */
const configWith = (makesStories: boolean) =>
  ({
    makesStories,
    reasoning: {
      productionEnabled: true,
      provider: 'minimax',
      minimax: { apiKey: 'sk-cp-', model: 'MiniMax-M3.1-Flash', requestTimeoutMs: 1_000, quotaFloorPercent: 0 },
      maxRequestBytes: 1_000,
      caps: { global: cap, productionScope: cap, roleDefault: cap },
      story: { cap, stream: { idleTimeoutMs: 1_000, ceilingMs: 1_000 } },
    },
    storyStills: { chromePath: '/nowhere', fontDir: '/nowhere', noSandbox: false },
    scrollProductionGeneration: 1,
  }) as unknown as WorkerConfig;

function consumers(makesStories: boolean) {
  return scrollProductionConsumers({
    config: configWith(makesStories),
    db: {} as never,
    harness: {} as never,
    withScope: {} as never,
    logEvent: (() => undefined) as unknown as LogEvent,
  });
}

describe('the Scroll production consumers of the worker (D-526)', () => {
  it('are not there where the world makes no stories, so an ordered job waits in the queue and is not ended for nothing', () => {
    expect(consumers(false)).toEqual([]);
  });

  it('are the one queue that makes Scrolls where it does, and go on to make one', async () => {
    const built = consumers(true);
    expect(built.map((consumer) => consumer.queue.name)).toEqual(['content.produce-scroll']);
    const delivery = { jobId: 'ci-job', retryCount: 0, signal: new AbortController().signal };
    // The database is unreachable in this fixture: a delivery that goes on to produce throws here.
    await expect(built[0]!.handle(produceScrollJob('exoplanet-kinds'), delivery)).rejects.toThrow();
  });
});
