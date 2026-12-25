import {
  REFRESH_MATCHMAKER_INPUTS,
  RUN_FORCE_ROOM,
  RUN_NIGHTLY,
  RUN_SETTLE,
  RUN_WRITE_ROOM,
  SWEEP_MATCHMAKER_INPUTS,
  forceRoomQueue,
  matchQueue,
  refreshInputsQueue,
  settleQueue,
  sweepInputsQueue,
  writeRoomQueue,
  type ForceRoom,
  type Nightly,
  type RefreshInputs,
  type Settle,
  type SweepInputs,
  type WriteRoom,
} from '@knowscroll/backend/modules/matchmaker';
import {
  matchmakerLifecycleProviders,
  matchmakerWorkerProviders,
} from '@knowscroll/backend/modules/matchmaker/nest-providers';
import type { Provider, FactoryProvider } from '@nestjs/common';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE, WORKER_CONFIG, PG_BOSS } from '../tokens.js';

export const matchingWiring: Provider[] = [
  ...matchmakerWorkerProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    database: DATABASE,
    boss: PG_BOSS,
    workerConfig: WORKER_CONFIG,
  }),
];

export const matchmakerLifecycleWiring: Provider[] = [
  ...matchmakerLifecycleProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    database: DATABASE,
    boss: PG_BOSS,
    workerConfig: WORKER_CONFIG,
  }),
];

export const matchmakerConsumers: FactoryProvider = {
  provide: Symbol('worker.matchmakerConsumers'),
  inject: [
    REFRESH_MATCHMAKER_INPUTS,
    SWEEP_MATCHMAKER_INPUTS,
    RUN_NIGHTLY,
    RUN_WRITE_ROOM,
    RUN_SETTLE,
    RUN_FORCE_ROOM,
    LOG_EVENT,
    WORKER_CONFIG,
  ],
  useFactory: (
    refreshMatchmakerInputs: RefreshInputs,
    sweepMatchmakerInputs: SweepInputs,
    runNightly: Nightly,
    writeRoom: WriteRoom,
    settle: Settle,
    forceRoom: ForceRoom,
    logEvent: LogEvent,
    config: WorkerConfig,
  ): readonly JobConsumer<unknown>[] => [
    // Every 30 minutes: opted-in people whose inputs are due are handed to a refresh (v6 5.3). Rules only, no model.
    jobConsumer(sweepInputsQueue, async () => {
      const { handedOver } = await sweepMatchmakerInputs();
      if (handedOver > 0) logEvent('matchmaker.inputs_swept', { count: handedOver });
    }),
    // One person's inputs, copied from their own map inside their own scope while their reading is recorded.
    jobConsumer(refreshInputsQueue, async (payload) => {
      logEvent('matchmaker.inputs_refreshed', { outcome: await refreshMatchmakerInputs(payload) });
    }),
    // Nightly: strangers who read the same thing are grouped, and a room is queued to be written for each of the first groups (v6 5.3).
    jobConsumer(matchQueue, async () => {
      const { considered, dropped, proposed, queued } = await runNightly();
      logEvent('matchmaker.match_ran', { count: proposed, eligible: considered, refused: dropped });
      if (queued > 0) logEvent('matchmaker.rooms_queued', { count: queued });
    }),
    // Every 15 minutes, and after an answer: open, lapse, top up, rest and delete engine rooms. Rules only, no model.
    jobConsumer(settleQueue, async () => {
      const result = await settle();
      for (const [outcome, count] of [
        ['opened', result.opened],
        ['lapsed', result.lapsed],
        ['topped_up', result.toppedUp],
        ['rested', result.rested],
        ['deleted', result.deleted],
      ] as const)
        if (count > 0) logEvent('matchmaker.rooms_settled', { outcome, count });
    }),
    // Writing a room is a model call under the rooms scope, so it is registered only where the worker holds the rooms grant.
    ...(config.reasoning.roomEnabled
      ? [
          jobConsumer(writeRoomQueue, async (payload, delivery) => {
            const outcome = await writeRoom(payload, delivery.signal);
            logEvent('matchmaker.room_written', { outcome: outcome.kind });
          }),
          jobConsumer(forceRoomQueue, async (payload) => {
            const { outcome } = await forceRoom(payload);
            // How many accounts were named, never which: they are people's accounts.
            logEvent('matchmaker.room_forced', { outcome, count: payload.accountIds.length });
          }),
        ]
      : []),
  ],
};
