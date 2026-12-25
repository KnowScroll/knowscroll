import { RECORD_GAP_SIGNALS } from '@knowscroll/backend/modules/supply';
import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  PREPARE_COMPOSER_BUFFER,
  PRUNE_COMPOSER_DECISIONS,
  prepareBufferQueue,
  pruneDecisionsQueue,
  type PrepareBuffer,
  type PruneDecisions,
} from '@knowscroll/backend/modules/composer';
import {
  composerBufferWorkerProviders,
  composerRecordingProviders,
  composerPruneProviders,
  composerRecordingOwnerProviders,
} from '@knowscroll/backend/modules/composer/nest-providers';
import { DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE, WORKER_CONFIG } from '../tokens.js';

export const composerWiring: Provider[] = [
  // The worker persists decisions and ranks; it exposes no operator read of them.
  // A buffer's decision that shows content running out records it in the same transaction, for the gap loop (#674, D-414).
  ...composerRecordingProviders({ isOperator: () => false }, WORKER_CONFIG, RECORD_GAP_SIGNALS, LOG_EVENT),
  ...composerBufferWorkerProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, workerConfig: WORKER_CONFIG }),
  // Expired decisions nothing holds are physically deleted on a schedule, in bounded batches (#674).
  ...composerPruneProviders({ database: DATABASE, withPersonalScope: WITH_PERSONAL_SCOPE }),
];

export const composerOwnerWiring: Provider[] = [
  // Jev runs on the recording-aware harness; its owner check asks Experience whether the exposure was activated (D-270).
  ...composerRecordingOwnerProviders(),
];

export const composerConsumers: FactoryProvider = {
  provide: Symbol('worker.composerConsumers'),
  inject: [PREPARE_COMPOSER_BUFFER, PRUNE_COMPOSER_DECISIONS, LOG_EVENT],
  useFactory: (
    prepareBuffer: PrepareBuffer,
    pruneDecisions: PruneDecisions,
    logEvent: LogEvent,
  ): readonly JobConsumer<unknown>[] => [
    jobConsumer(prepareBufferQueue, async (payload, delivery) => {
      const startedAt = performance.now();
      const result = await prepareBuffer(payload, { jobId: delivery.jobId, signal: delivery.signal });
      logEvent('composer.buffer_prepared', {
        outcome: result.kind,
        reasonCode: result.kind === 'skipped' ? result.reason : result.jev,
        count: result.kind === 'prepared' ? result.offers : 0,
        durationMs: Math.round(performance.now() - startedAt),
      });
    }),
    // Every thirty minutes: expired decisions that no offer or buffer holds are deleted, a bounded batch per universe.
    jobConsumer(pruneDecisionsQueue, async () => {
      const { deleted, failed } = await pruneDecisions();
      if (deleted > 0 || failed > 0)
        logEvent('composer.decisions_pruned', { outcome: failed > 0 ? 'partial' : 'complete', count: deleted });
    }),
  ],
};
