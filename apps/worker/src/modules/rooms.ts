import {
  engineLifecycleProviders,
  engineStandingProviders,
  roomsFeedProviders,
  roomsPurgeProviders,
  roomsRecordingOwnerProviders,
  roomsReelFeedProviders,
  roomsWorkerProviders,
} from '@knowscroll/backend/modules/rooms/nest-providers';
import {
  CONTRIBUTE_AS_INHABITANT,
  DECIDE_CAST,
  DECIDE_SCENE,
  PURGE_ROOM,
  RUN_CAST_PASS,
  RUN_FEED_HEARTBEAT,
  RUN_REEL_FEED,
  RUN_SCENE_PASS,
  SUMMARISE,
  SWEEP_DELETED_ROOMS,
  castDueQueue,
  castPassQueue,
  feedHeartbeatQueue,
  purgeRoomQueue,
  reelFeedQueue,
  sceneDueQueue,
  scenePassQueue,
  summariseQueue,
  sweepDeletedRoomsQueue,
  contributeQueue,
  type ContributeAsInhabitant,
  type DecideCast,
  type DecideScene,
  type PurgeRoom,
  type RunCastPass,
  type RunFeedHeartbeat,
  type RunReelFeed,
  type RunScenePass,
  type Summarise,
  type SweepDeletedRooms,
} from '@knowscroll/backend/modules/rooms';
import type { Provider, FactoryProvider } from '@nestjs/common';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { ENQUEUE_JOB, DATABASE, LOG_EVENT, WITH_PERSONAL_SCOPE, WORKER_CONFIG, PG_BOSS } from '../tokens.js';

export const roomsRecordingOwnerWiring: Provider[] = [...roomsRecordingOwnerProviders()];

export const residentWiring: Provider[] = [
  ...roomsWorkerProviders({
    withPersonalScope: WITH_PERSONAL_SCOPE,
    workerConfig: WORKER_CONFIG,
    enqueueJob: ENQUEUE_JOB,
  }),
];

export const roomFeedAndPurgeWiring: Provider[] = [
  ...roomsFeedProviders({ database: DATABASE, workerConfig: WORKER_CONFIG }),
  // A deleted private room's rows, and the sweep that finds a deleted room nobody queued (#963). Database only: no model, no person.
  ...roomsPurgeProviders({ database: DATABASE, boss: PG_BOSS, logEvent: LOG_EVENT }),
];

export const roomReelFeedWiring: Provider[] = [
  ...roomsReelFeedProviders({ database: DATABASE, logEvent: LOG_EVENT }),
  // Matching (v6 5.3): each opted-in person's inputs are refreshed inside their own scope, and a nightly pass groups them. The pass asks
  // Rooms how many engine rooms a person is in, in that person's own scope, so it binds Rooms' standing read.
  ...engineStandingProviders(),
];

export const engineRoomWiring: Provider[] = [
  // An engine room's life (v6 5.3): the nightly pass queues a room to be written for each group, one model call writes it, invitations
  // open it at two yeses, and the settle tops it up, rests it and deletes it. Rooms' lifecycle and writer are bound here; the writer
  // is called only where the worker holds the rooms grant.
  ...engineLifecycleProviders({
    database: DATABASE,
    boss: PG_BOSS,
    workerConfig: WORKER_CONFIG,
    enqueueJob: ENQUEUE_JOB,
  }),
];

export const roomConsumers: FactoryProvider = {
  provide: Symbol('worker.roomConsumers'),
  inject: [
    CONTRIBUTE_AS_INHABITANT,
    DECIDE_CAST,
    RUN_CAST_PASS,
    DECIDE_SCENE,
    RUN_SCENE_PASS,
    SUMMARISE,
    PURGE_ROOM,
    SWEEP_DELETED_ROOMS,
    RUN_FEED_HEARTBEAT,
    RUN_REEL_FEED,
    LOG_EVENT,
    WORKER_CONFIG,
  ],
  useFactory: (
    contributeAsInhabitant: ContributeAsInhabitant,
    decideCast: DecideCast,
    runCastPass: RunCastPass,
    decideScene: DecideScene,
    runScenePass: RunScenePass,
    summarise: Summarise,
    purgeRoom: PurgeRoom,
    sweepDeletedRooms: SweepDeletedRooms,
    runFeedHeartbeat: RunFeedHeartbeat,
    runReelFeed: RunReelFeed | null,
    logEvent: LogEvent,
    config: WorkerConfig,
  ): readonly JobConsumer<unknown>[] => [
    jobConsumer(contributeQueue, async (payload, delivery) => {
      await contributeAsInhabitant(payload, delivery.signal);
    }),
    // Residents speaking on their own are registered only when this worker holds the rooms grant
    // (KS_REASONING_ROOM_ENABLED), so a world that leaves them off keeps the jobs for one that has it (D-162).
    ...(config.reasoning.roomEnabled
      ? [
          jobConsumer(castDueQueue, async (payload) => {
            await decideCast(payload);
          }),
          jobConsumer(castPassQueue, async (payload, delivery) => {
            await runCastPass(payload, delivery.signal);
          }),
          // A person has a room open: may its residents hold a scene or welcome it (v6 5.4)? And the plan and the lines of one.
          jobConsumer(sceneDueQueue, async (payload) => {
            await decideScene(payload);
          }),
          jobConsumer(scenePassQueue, async (payload, delivery) => {
            await runScenePass(payload, delivery.signal);
          }),
          jobConsumer(summariseQueue, async (payload, delivery) => {
            await summarise(payload, delivery.signal);
          }),
        ]
      : []),
    // Residents' look: finds and the room's memory, every ten minutes for a room that has someone in it, only where its own switch is on as well (v3 R-8).
    ...(config.reasoning.roomEnabled && config.reasoning.roomFeedEnabled
      ? [
          jobConsumer(feedHeartbeatQueue, async (_payload, delivery) => {
            await runFeedHeartbeat(delivery.signal, (slug, error) =>
              logEvent('rooms.feed_room_failed', { context: slug, error }),
            );
          }),
        ]
      : []),
    // The Reel queue (#966, v6 5.7): every minute, follow what cutroom-v2 holds, post the Reels made and the failures, and order the oldest
    // queued recipe when the engine holds nothing. Served wherever the worker holds the engine's settings; with the world's switch off
    // it only follows, so a job that was running when the switch was turned off still ends, is published and is posted (and none is left
    // holding the engine for the whole world), and it orders nothing. With the library switch on (#1063, D-517) a turn that ordered nothing for
    // a room gives the oldest library Scroll that has no Reel its Reel, under the library's daily cap, spend cap and takes.
    ...(runReelFeed !== null
      ? [
          jobConsumer(reelFeedQueue, async () => {
            await runReelFeed({
              mayOrder: config.roomReel.enabled,
              libraryMayOrder: config.libraryReel.enabled,
              libraryLimits: {
                dailyCap: config.libraryReel.dailyCap,
                spendCapUsd: config.libraryReel.spendCapUsd,
                takes: config.libraryReel.takes,
              },
            });
          }),
        ]
      : []),
    // A deleted private room's rows, a few hundred at a time (#963). The room is hidden already; this only removes what it held.
    jobConsumer(purgeRoomQueue, async (payload) => {
      await purgeRoom(payload);
    }),
    // Every ten minutes: a deleted room nobody queued a purge for (account deletion deletes one without a job) is handed to one.
    jobConsumer(sweepDeletedRoomsQueue, async () => {
      await sweepDeletedRooms();
    }),
  ],
};
