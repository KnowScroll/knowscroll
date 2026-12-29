import { describe, expect, it } from 'vitest';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { checkLibrarySupportJob, produceScrollJob } from '@knowscroll/backend/modules/content';
import { scrollProductionConsumers } from './production-jobs.js';

/** A worker configuration with the production grant on or off: the only part of it these consumers read before they are asked to work. */
const configWith = (productionEnabled: boolean, madeToOrderEnabled: boolean, world: object) =>
  ({
    reasoning: { productionEnabled, ...world },
    storyStills: { chromePath: '/nowhere', fontDir: '/nowhere', noSandbox: false },
    scrollProductionGeneration: 1,
    madeToOrderEnabled,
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

function consumers(productionEnabled: boolean, madeToOrderEnabled = true, world: object = {}) {
  const logged: { readonly name: string; readonly fields: unknown }[] = [];
  const logEvent = ((name: string, fields: unknown) => void logged.push({ name, fields })) as unknown as LogEvent;
  const built = scrollProductionConsumers({
    config: configWith(productionEnabled, madeToOrderEnabled, world),
    db: {} as never,
    boss: {} as never,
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

  it('with the grant: the two production queues and the two of the library support check (D-415)', () => {
    expect(consumers(true).built.map((consumer) => consumer.queue.name)).toEqual([
      'content.produce-scroll',
      'content.produce-answer',
      'content.check-library-support',
      'content.sweep-library-support',
    ]);
  });

  it('drop a check job for another checker version, logging a code and the revision only, and touching nothing', async () => {
    const { built, logged } = consumers(true);
    const check = built.find((consumer) => consumer.queue.name === 'content.check-library-support')!;
    const job = {
      ...checkLibrarySupportJob('8a7d48fe-0397-4e00-91a8-b4700630880f', 4),
      checkerVersion: 'library-support-check.v0',
    };
    await check.handle(job, { jobId: 'ci-job', retryCount: 0, signal: new AbortController().signal });
    expect(logged).toEqual([
      {
        name: 'content.library_support_checked',
        fields: expect.objectContaining({ outcome: 'skipped', reasonCode: 'checker_version', revision: 4 }) as unknown,
      },
    ]);
    expect(JSON.stringify(logged)).not.toContain('8a7d48fe');
  });
});

describe('the production consumers and the made-to-order switch (D-436)', () => {
  const delivery = { jobId: 'ci-job', retryCount: 0, signal: new AbortController().signal };
  const orderKey = `order-${'a'.repeat(32)}`;

  it('end every job of the answer queue, and every order of the library queue, as skipped without producing anything', async () => {
    const { built, logged } = consumers(true, false);
    const answer = built.find((consumer) => consumer.queue.name === 'content.produce-answer')!;
    const library = built.find((consumer) => consumer.queue.name === 'content.produce-scroll')!;
    // The database is unreachable in this fixture: a delivery that went on to produce would throw here instead of ending.
    await answer.handle(produceScrollJob(orderKey), delivery);
    await answer.handle(produceScrollJob('exoplanet-kinds'), delivery);
    await library.handle(produceScrollJob(orderKey), delivery);
    expect(logged.map((entry) => [entry.name, entry.fields])).toEqual(
      [orderKey, 'exoplanet-kinds', orderKey].map((context) => [
        'content.scroll_production_finished',
        expect.objectContaining({ context, outcome: 'skipped', reasonCode: 'made_to_order_off' }) as unknown,
      ]),
    );
  });

  it('still lets a library recipe on the library queue go on to produce while the switch is off', async () => {
    const { built, logged } = consumers(true, false, storyWorld);
    const library = built.find((consumer) => consumer.queue.name === 'content.produce-scroll')!;
    await expect(library.handle(produceScrollJob('exoplanet-kinds'), delivery)).rejects.toThrow();
    expect(logged).toEqual([]);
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
});
