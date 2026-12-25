import {
  plannerReadProviders,
  plannerRequestProviders,
  plannerWorkerProviders,
} from '@knowscroll/backend/modules/planner/nest-providers';
import { RUN_PLANNER, plannerQueue, type RunPlanner } from '@knowscroll/backend/modules/planner';
import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import { ENQUEUE_JOB, WITH_PERSONAL_SCOPE, WORKER_CONFIG } from '../tokens.js';

export const plannerWiring: Provider[] = [
  ...plannerRequestProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB }),
  ...plannerWorkerProviders({ workerConfig: WORKER_CONFIG }),
  ...plannerReadProviders(),
];

export const plannerConsumers: FactoryProvider = {
  provide: Symbol('worker.plannerConsumers'),
  inject: [RUN_PLANNER],
  useFactory: (runPlanner: RunPlanner): readonly JobConsumer<unknown>[] => [
    jobConsumer(plannerQueue, async (payload, delivery) => {
      await runPlanner(payload, delivery.signal);
    }),
  ],
};
