import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  coverOutcomesPruneProviders,
  experienceBufferSourceProviders,
  experienceEvidenceReadProviders,
} from '@knowscroll/backend/modules/experience/nest-providers';
import {
  PRUNE_COVER_OUTCOMES,
  pruneCoverOutcomesQueue,
  type PruneCoverOutcomes,
} from '@knowscroll/backend/modules/experience';
import { DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE } from '../tokens.js';

export const experienceReadWiring: Provider[] = [
  ...experienceEvidenceReadProviders(),
  ...experienceBufferSourceProviders(),
];

export const coverOutcomeWiring: Provider[] = [
  // Cover outcomes past their 30-day life are physically deleted on a schedule, in bounded batches (#748).
  ...coverOutcomesPruneProviders({ database: DATABASE, withPersonalScope: WITH_PERSONAL_SCOPE }),
];

export const experienceConsumers: FactoryProvider = {
  provide: Symbol('worker.experienceConsumers'),
  inject: [PRUNE_COVER_OUTCOMES, LOG_EVENT],
  useFactory: (pruneCoverOutcomes: PruneCoverOutcomes, logEvent: LogEvent): readonly JobConsumer<unknown>[] => [
    // Every thirty minutes: cover outcomes past their 30-day life are deleted, a bounded batch per universe.
    jobConsumer(pruneCoverOutcomesQueue, async () => {
      const { deleted, failed } = await pruneCoverOutcomes();
      if (deleted > 0 || failed > 0)
        logEvent('experience.cover_outcomes_pruned', {
          outcome: failed > 0 ? 'partial' : 'complete',
          count: deleted,
        });
    }),
  ],
};
