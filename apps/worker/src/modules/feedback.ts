import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import { PURGE_REPORTS, purgeReportsQueue, type PurgeReports } from '@knowscroll/backend/modules/feedback';
import { feedbackPurgeProviders } from '@knowscroll/backend/modules/feedback/nest-providers';
import { DATABASE, LOG_EVENT } from '../tokens.js';

export const feedbackWiring: Provider[] = [...feedbackPurgeProviders({ database: DATABASE, logEvent: LOG_EVENT })];

export const feedbackConsumers: FactoryProvider = {
  provide: Symbol('worker.feedbackConsumers'),
  inject: [PURGE_REPORTS],
  useFactory: (purgeReports: PurgeReports): readonly JobConsumer<unknown>[] => [
    // Once a day: reports about deleted accounts whose 90 days are over (logs `feedback.reports_purged`, D-055).
    jobConsumer(purgeReportsQueue, async () => {
      await purgeReports();
    }),
  ],
};
