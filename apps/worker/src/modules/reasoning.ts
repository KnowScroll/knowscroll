import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import {
  PURGE_EXPIRED_REQUESTS,
  SWEEP_DISPATCHED_ATTEMPTS,
  purgeExpiredRequestsQueue,
  sweepDispatchedAttemptsQueue,
  type PurgeExpiredRequests,
  type SweepDispatchedAttempts,
} from '@knowscroll/backend/reasoning';
import { reasoningPurgeProviders, reasoningSweepProviders } from '@knowscroll/backend/reasoning/nest-providers';
import { DATABASE, LOG_EVENT, WORKER_CONFIG } from '../tokens.js';

export const reasoningWiring: Provider[] = [
  ...reasoningPurgeProviders({ database: DATABASE, logEvent: LOG_EVENT }),
  ...reasoningSweepProviders({ database: DATABASE, logEvent: LOG_EVENT, workerConfig: WORKER_CONFIG }),
];

export const reasoningConsumers: FactoryProvider = {
  provide: Symbol('worker.reasoningConsumers'),
  inject: [PURGE_EXPIRED_REQUESTS, SWEEP_DISPATCHED_ATTEMPTS],
  useFactory: (
    purgeExpiredRequests: PurgeExpiredRequests,
    sweepDispatchedAttempts: SweepDispatchedAttempts,
  ): readonly JobConsumer<unknown>[] => [
    // Every 15 minutes: protected request bytes past their retention (logs `reasoning.requests_purged`).
    jobConsumer(purgeExpiredRequestsQueue, async () => {
      await purgeExpiredRequests();
    }),
    // Every 5 minutes: attempts a crash left `dispatched` become `unknown` (logs `reasoning.dispatched_swept`), and
    // personal runs left admitted and idle for hours are closed (logs `reasoning.idle_runs_closed`).
    jobConsumer(sweepDispatchedAttemptsQueue, async () => {
      await sweepDispatchedAttempts();
    }),
  ],
};
