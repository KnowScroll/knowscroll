import type { Kysely } from 'kysely';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { produceScrollQueue, type ProduceScrollJob } from '@knowscroll/backend/modules/content';
import {
  makeEnqueueScrollProduction,
  makeResendOpenTakes,
  makeRunScrollProduction,
  produceScrollUseCase,
} from '@knowscroll/backend/modules/content/nest-providers';
import type { ProductionReasoningHarness, WithProductionScope } from '@knowscroll/backend/reasoning';
import { makeProductionHasRoom } from '@knowscroll/backend/reasoning/nest-providers';
import { storyArmOf } from './story-arm.js';

/**
 * The `content.produce-scroll` consumer (D-037). It is registered only on a worker that makes stories (`WorkerConfig.makesStories`), so one
 * that makes none leaves the jobs queued for one that does, instead of ending them for nothing. The delivery runs the same use case as the
 * operator's `content produce-scroll` and logs only the recipe key, the outcome code and counts.
 */
export function scrollProductionConsumers(deps: {
  readonly config: WorkerConfig;
  readonly db: Kysely<Database>;
  readonly harness: ProductionReasoningHarness;
  readonly withScope: WithProductionScope;
  readonly logEvent: LogEvent;
}): readonly JobConsumer<unknown>[] {
  const { config, logEvent } = deps;
  const authority = { scopeId: 'scroll-supply', generation: config.scrollProductionGeneration } as const;
  const story = config.makesStories
    ? storyArmOf({
        db: deps.db,
        withScope: deps.withScope,
        reasoning: config.reasoning,
        stills: config.storyStills,
        source: `worker:${process.pid}`,
        logEvent,
      })
    : undefined;
  if (story === undefined) return [];
  const run = makeRunScrollProduction(
    produceScrollUseCase({
      db: deps.db,
      authority,
      withScope: deps.withScope,
      harness: deps.harness,
      story,
    }),
  );
  const deliver = async (job: ProduceScrollJob, delivery: Parameters<typeof run>[1]): Promise<void> => {
    const startedAt = performance.now();
    const outcome = await run(job, delivery);
    const durationMs = Math.round(performance.now() - startedAt);
    if (outcome.kind === 'skipped') {
      logEvent('content.scroll_production_finished', {
        context: job.recipe,
        outcome: 'skipped',
        reasonCode: outcome.reason,
        durationMs,
      });
      return;
    }
    const { result } = outcome;
    logEvent('content.scroll_production_finished', {
      context: job.recipe,
      outcome: result.outcome,
      ...(result.codes?.[0] === undefined ? {} : { reasonCode: result.codes[0] }),
      count: result.attempts?.reduce((total, receipt) => total + (receipt.attempts?.length ?? 0), 0) ?? 0,
      durationMs,
    });
  };
  return [jobConsumer(produceScrollQueue, deliver)];
}

/** What sends the stories that stopped on their way again, on a worker that makes stories and as long as the day's budget has room. */
export function resendOpenTakesOf(deps: {
  readonly config: WorkerConfig;
  readonly db: Kysely<Database>;
  readonly boss: Parameters<typeof makeEnqueueScrollProduction>[0];
  readonly withScope: WithProductionScope;
}): (() => Promise<number>) | undefined {
  const { db, config } = deps;
  const { story, caps } = config.reasoning;
  if (!config.makesStories || story === undefined) return undefined;
  const generation = config.scrollProductionGeneration;
  return makeResendOpenTakes({
    db,
    generation,
    hasRoom: makeProductionHasRoom({
      db,
      withScope: deps.withScope,
      authority: { scopeId: 'scroll-supply', generation },
      caps: { global: caps.global, role: story.cap, scope: caps.productionScope },
    }),
    enqueue: makeEnqueueScrollProduction(deps.boss),
  });
}
