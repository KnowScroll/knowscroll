import {
  geographyProviders,
  cartographerWorkerProviders,
  quietSweepProviders,
} from '@knowscroll/backend/modules/geography/nest-providers';
import {
  RUN_CARTOGRAPHER,
  PUBLISH_GEOGRAPHY_DELTA,
  SETTLE_QUIET,
  SWEEP_QUIET,
  BACKFILL_GROUPS,
  backfillGroupsQueue,
  cartographyQueue,
  publishDeltaQueue,
  settleQuietQueue,
  sweepQuietQueue,
  type RunCartographer,
  type PublishGeographyDelta,
  type SettleQuiet,
  type SweepQuiet,
  type BackfillGroups,
} from '@knowscroll/backend/modules/geography';
import type { Provider, FactoryProvider } from '@nestjs/common';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { ENQUEUE_JOB, DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE, WORKER_CONFIG, PG_BOSS } from '../tokens.js';

export const geographyWiring: Provider[] = [
  ...geographyProviders({ withPersonalScope: WITH_PERSONAL_SCOPE, enqueueJob: ENQUEUE_JOB }),
];

export const cartographyWiring: Provider[] = [
  ...cartographerWorkerProviders({ workerConfig: WORKER_CONFIG }),
  ...quietSweepProviders({ database: DATABASE, boss: PG_BOSS, workerConfig: WORKER_CONFIG }),
];

export const geographyConsumers: FactoryProvider = {
  provide: Symbol('worker.geographyConsumers'),
  inject: [RUN_CARTOGRAPHER, PUBLISH_GEOGRAPHY_DELTA, SETTLE_QUIET, SWEEP_QUIET, BACKFILL_GROUPS, LOG_EVENT],
  useFactory: (
    runCartographer: RunCartographer,
    publishDelta: PublishGeographyDelta,
    settleQuiet: SettleQuiet,
    sweepQuiet: SweepQuiet,
    backfillGroups: BackfillGroups,
    logEvent: LogEvent,
  ): readonly JobConsumer<unknown>[] => [
    jobConsumer(cartographyQueue, async (payload, delivery) => {
      await runCartographer(payload, delivery.signal);
    }),
    jobConsumer(publishDeltaQueue, async (payload) => {
      await publishDelta(payload);
    }),
    // Every 15 minutes: universes with a place due to go quiet are handed to a settle (D-104).
    jobConsumer(sweepQuietQueue, async () => {
      const { handedOver } = await sweepQuiet();
      if (handedOver > 0) logEvent('geography.quiet_swept', { count: handedOver });
    }),
    // Rules only, no model: a place whose newest support is over 30 days old goes quiet (D-104).
    jobConsumer(settleQuietQueue, async (payload) => {
      const { outcome, changed } = await settleQuiet(payload);
      logEvent('geography.quiet_settled', { outcome, count: changed });
    }),
    // Stars that formed before groups existed are grouped at once, by code alone, when the operator asks (#871).
    jobConsumer(backfillGroupsQueue, async (payload) => {
      const { grouped } = await backfillGroups(payload);
      logEvent('geography.groups_backfilled', { count: grouped });
    }),
  ],
};
