import { describe, expect, it } from 'vitest';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { produceScrollJob } from '@knowscroll/backend/modules/content';
import { scrollProductionConsumers } from './production-jobs.js';

/** A worker configuration with the production grant on or off: the only part of it these consumers read before they are asked to work. */
const configWith = (productionEnabled: boolean, world: object) =>
  ({
    reasoning: { productionEnabled, ...world },
    storyStills: { chromePath: '/nowhere', fontDir: '/nowhere', noSandbox: false },
    scrollProductionGeneration: 1,
  }) as unknown as WorkerConfig;

/** The settings of a world that makes stories: a key that opens nothing, and a budget. */
const cap = { requestsPerDay: 1, tokensPerDay: 1 };
const storyWorld = {
  provider: 'minimax',
  minimax: { apiKey: 'sk-cp-', model: 'MiniMax-M3.1-Flash', requestTimeoutMs: 1_000, quotaFloorPercent: 0 },
  maxRequestBytes: 1_000,
  caps: { global: cap, productionScope: cap, roleDefault: cap },
  story: { cap, stream: { idleTimeoutMs: 1_000, ceilingMs: 1_000 } },
};

function consumers(productionEnabled: boolean, world: object = {}) {
  const logged: { readonly name: string; readonly fields: unknown }[] = [];
  const logEvent = ((name: string, fields: unknown) => void logged.push({ name, fields })) as unknown as LogEvent;
  const built = scrollProductionConsumers({
    config: configWith(productionEnabled, world),
    db: {} as never,
    harness: {} as never,
    withScope: {} as never,
    logEvent,
  });
  return { built, logged };
}

describe('the Scroll production consumers of the worker', () => {
  it('are registered only where the worker holds the production grant, so a worker without it leaves the jobs queued for one that does', () => {
    expect(consumers(false).built).toEqual([]);
  });

  it('are the one queue that makes Scrolls, with the grant', () => {
    expect(consumers(true).built.map((consumer) => consumer.queue.name)).toEqual(['content.produce-scroll']);
  });
});

describe('making a story on the production consumers (D-526)', () => {
  const delivery = { jobId: 'ci-job', retryCount: 0, signal: new AbortController().signal };

  it('ends the job as skipped, before any run or question, in a world that gives stories no budget', async () => {
    const { built, logged } = consumers(true);
    const library = built.find((consumer) => consumer.queue.name === 'content.produce-scroll')!;
    // The database is unreachable in this fixture: a delivery that went on to produce would throw here instead of ending.
    await library.handle(produceScrollJob('exoplanet-kinds'), delivery);
    expect(logged.map((entry) => [entry.name, entry.fields])).toEqual([
      [
        'content.scroll_production_finished',
        expect.objectContaining({ outcome: 'skipped', reasonCode: 'writer_unavailable' }) as unknown,
      ],
    ]);
  });

  it('goes on to make the Scroll in a world that does give stories a budget', async () => {
    const { built, logged } = consumers(true, storyWorld);
    await expect(built[0]!.handle(produceScrollJob('exoplanet-kinds'), delivery)).rejects.toThrow();
    expect(logged).toEqual([]);
  });
});
