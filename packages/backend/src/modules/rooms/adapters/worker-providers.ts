import type { Kysely } from 'kysely';
import type { WorkerConfig } from '../../../infrastructure/config/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { makeEnqueueInTransaction, type EnqueueJob } from '../../../infrastructure/jobs/index.js';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import {
  CHECK_ROOMS_RECORDING_RUN,
  RECORDING_REASONING_HARNESS,
  ROOM_REASONING_HARNESS,
  WITH_ROOM_SCOPE,
  type CheckPersonalRecordingRun,
  type ProductionReasoningHarness,
  type RecordingReasoningHarness,
  type WithProductionScope,
} from '../../../reasoning/public.js';
import {
  CATALOGUE,
  CHECK_ASSET_AUDIENCE,
  READ_CONTENT_SEQUENCE,
  READ_LIBRARY_PASSAGES,
  ORDER_REEL_FOR_RECIPE,
  READ_SHAREABLE_CONTENT,
  RESOLVE_SNIPPET_ANCHOR,
  VALIDATE_SNIPPET_ANCHOR,
  type Catalogue,
  type CheckAssetAudience,
  type ReadContentSequence,
  type ReadLibraryPassages,
  type ReadShareableContent,
  type ReelOrders,
  type ResolveSnippetAnchor,
  type ValidateSnippetAnchor,
} from '../../content/public.js';
import { READ_VISITED_ASSETS, type ReadVisitedAssets } from '../../experience/public.js';
import {
  CHECK_PERSONAL_OWNER_ACTIVE,
  FENCE_OWN_ACCOUNT,
  type CheckPersonalOwnerActive,
  type FenceOwnAccount,
  type WithPersonalScope,
} from '../../identity/public.js';
import { NOTICES, type Notices } from '../../notices/public.js';
import {
  READ_BLOCKED_AMONG,
  READ_BLOCKERS_AMONG,
  READ_FRIEND_ACCOUNTS,
  READ_PUBLIC_PEOPLE,
  type ReadBlockedAmong,
  type ReadBlockersAmong,
  type ReadFriendAccounts,
  type ReadPublicPeople,
} from '../../social/public.js';
import { makeReadGround } from '../application/residents/answer-ground.js';
import { makeCheckRoomsRecordingRun } from '../application/check-recording-run.js';
import type { PurgeRoom, SweepDeletedRooms } from '../application/purge-room.js';
import {
  CONTRIBUTE_AS_INHABITANT,
  DECIDE_CAST,
  DECIDE_SCENE,
  ENGINE_LIFECYCLE,
  ENGINE_ROOMS,
  PURGE_ROOM,
  READ_ENGINE_STANDING,
  RUN_CAST_PASS,
  RUN_REEL_FEED,
  RUN_SCENE_PASS,
  SUMMARISE,
  SWEEP_DELETED_ROOMS,
  WRITE_ENGINE_ROOM,
  type RunReelFeed,
} from '../public.js';
import { makeWriteEngineRoom, type WriteEngineRoom } from '../application/room-writer.js';
import { engineRooms } from './engine-admit.js';
import type { EngineLifecycle } from '../application/engine-rooms.js';
import { engineLifecycle } from './engine-lifecycle.js';
import { aiStore } from './postgres-ai.js';
import { readEngineStanding } from './engine-standing.js';
import {
  residentSettingsOf,
  contributeAsInhabitant,
  decideCast,
  runCastPass,
  decideScene,
  runScenePass,
  runSummarise,
  roomPurger,
  deletedRoomsSweeper,
  composeReelFeed,
} from './port-wiring.js';

/** Nest wiring of the room purge and its sweep for the worker's composition root. */
export function roomsPurgeProviders(tokens: {
  readonly database: symbol;
  readonly boss: symbol;
  readonly logEvent: symbol;
}) {
  return [
    {
      provide: PURGE_ROOM,
      inject: [tokens.database, tokens.logEvent],
      useFactory: (db: Kysely<Database>, logEvent: LogEvent): PurgeRoom => roomPurger({ db, logEvent }),
    },
    {
      provide: SWEEP_DELETED_ROOMS,
      inject: [tokens.database, tokens.boss, tokens.logEvent],
      useFactory: (
        db: Kysely<Database>,
        boss: Parameters<typeof makeEnqueueInTransaction>[0],
        logEvent: LogEvent,
      ): SweepDeletedRooms => deletedRoomsSweeper({ db, boss, logEvent }),
    },
  ];
}

/**
 * What the matchmaker may ask of Rooms: a person's standing among the engine rooms. The worker binds it for the nightly match; it
 * reads only the asking person's own membership rows.
 */
export function engineStandingProviders() {
  return [{ provide: READ_ENGINE_STANDING, useValue: readEngineStanding }];
}

/**
 * What the worker may do to an engine room's life and to its writing (v6 5.3): store a room that is being formed, delete it, rest it,
 * and the room writer, a model call under the nonpersonal `rooms` scope. The writer is bound only where the worker holds the rooms
 * grant, so a world that leaves residents off never writes a room.
 */
export function engineLifecycleProviders(tokens: {
  readonly database: symbol;
  readonly boss: symbol;
  readonly workerConfig: symbol;
  readonly enqueueJob: symbol;
}) {
  return [
    {
      // The settle opens a room two people answered at once, inside one of their own scopes.
      provide: ENGINE_ROOMS,
      inject: [tokens.enqueueJob, tokens.workerConfig, NOTICES, READ_BLOCKERS_AMONG],
      useFactory: (enqueue: EnqueueJob, config: WorkerConfig, notices: Notices, readBlockers: ReadBlockersAmong) =>
        engineRooms({ enqueue, residentsEnabled: config.reasoning.roomEnabled, notices, readBlockers }),
    },
    {
      provide: ENGINE_LIFECYCLE,
      inject: [tokens.database, tokens.boss],
      useFactory: (db: Kysely<Database>, boss: Parameters<typeof makeEnqueueInTransaction>[0]): EngineLifecycle =>
        engineLifecycle({ db, enqueueInTransaction: makeEnqueueInTransaction(boss) }),
    },
    {
      provide: WRITE_ENGINE_ROOM,
      inject: [ROOM_REASONING_HARNESS, WITH_ROOM_SCOPE, tokens.workerConfig],
      useFactory: (
        harness: ProductionReasoningHarness,
        withRoomScope: WithProductionScope,
        config: WorkerConfig,
      ): WriteEngineRoom =>
        makeWriteEngineRoom({ harness, withRoomScope, generation: config.reasoning.roomGeneration }),
    },
  ];
}

/**
 * The worker's consumer of `rooms.reel-feed` (#966): the Reel queue over the database and Content's order port. `null` where the worker holds
 * no cutroom-v2 settings (the port is `null` there), so a world without the engine is never asked to serve the job and nothing in it can order.
 */
export function roomsReelFeedProviders(tokens: { readonly database: symbol; readonly logEvent: symbol }) {
  return [
    {
      provide: RUN_REEL_FEED,
      inject: [tokens.database, ORDER_REEL_FOR_RECIPE, tokens.logEvent],
      useFactory: (db: Kysely<Database>, orders: ReelOrders | null, logEvent: LogEvent): RunReelFeed | null =>
        orders === null
          ? null
          : composeReelFeed({
              db,
              engine: orders,
              library: { orderNext: (limits) => orders.orderNextLibraryReel(limits) },
              logEvent,
            }),
    },
  ];
}

/**
 * The owner check the recording-aware harness runs for Rooms' personal runs (D-270): the ask an AI inhabitant answers must
 * still be queued for the person. Installed wherever the recording harness is (the worker), because the harness cannot be built
 * without it.
 */
export function roomsRecordingOwnerProviders() {
  return [
    {
      provide: CHECK_ROOMS_RECORDING_RUN,
      inject: [],
      useFactory: (): CheckPersonalRecordingRun => makeCheckRoomsRecordingRun({ ai: aiStore }),
    },
  ];
}

/** The worker's inhabitant consumer. The harness refuses every call while no model provider is configured. */
export function roomsWorkerProviders(tokens: {
  readonly withPersonalScope: symbol;
  readonly workerConfig: symbol;
  readonly enqueueJob: symbol;
}) {
  return [
    {
      provide: DECIDE_CAST,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        CHECK_ASSET_AUDIENCE,
        READ_BLOCKED_AMONG,
        CHECK_PERSONAL_OWNER_ACTIVE,
        tokens.enqueueJob,
        tokens.workerConfig,
        CATALOGUE,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        checkAudience: CheckAssetAudience,
        readBlocked: ReadBlockedAmong,
        ownerActive: CheckPersonalOwnerActive,
        enqueue: EnqueueJob,
        config: WorkerConfig,
        catalogue: Catalogue,
      ) =>
        decideCast({
          catalogue,
          withScope,
          fenceOwn,
          readPeople,
          readFriends,
          readContent,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          checkAudience,
          readBlocked,
          ownerActive,
          enqueue,
          residentsEnabled: config.reasoning.roomEnabled,
          residentSettings: residentSettingsOf(config),
          starsPerDay: config.roomStarsPerDay,
        }),
    },
    {
      provide: RUN_CAST_PASS,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        CHECK_ASSET_AUDIENCE,
        READ_BLOCKED_AMONG,
        ROOM_REASONING_HARNESS,
        WITH_ROOM_SCOPE,
        CHECK_PERSONAL_OWNER_ACTIVE,
        tokens.enqueueJob,
        tokens.workerConfig,
        READ_LIBRARY_PASSAGES,
        CATALOGUE,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        checkAudience: CheckAssetAudience,
        readBlocked: ReadBlockedAmong,
        harness: ProductionReasoningHarness,
        withRoomScope: WithProductionScope,
        ownerActive: CheckPersonalOwnerActive,
        enqueue: EnqueueJob,
        config: WorkerConfig,
        readPassages: ReadLibraryPassages,
        catalogue: Catalogue,
      ) =>
        runCastPass({
          catalogue,
          withScope,
          fenceOwn,
          readPeople,
          readFriends,
          readContent,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          checkAudience,
          readBlocked,
          harness,
          withRoomScope,
          ownerActive,
          enqueue,
          residentsEnabled: config.reasoning.roomEnabled,
          residentSettings: residentSettingsOf(config),
          starsPerDay: config.roomStarsPerDay,
          generation: config.reasoning.roomGeneration,
          model: config.reasoning.minimax?.model ?? 'unconfigured',
          readGround: makeReadGround(readPassages),
        }),
    },
    {
      provide: DECIDE_SCENE,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        CHECK_ASSET_AUDIENCE,
        READ_BLOCKED_AMONG,
        CHECK_PERSONAL_OWNER_ACTIVE,
        tokens.enqueueJob,
        tokens.workerConfig,
        CATALOGUE,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        checkAudience: CheckAssetAudience,
        readBlocked: ReadBlockedAmong,
        ownerActive: CheckPersonalOwnerActive,
        enqueue: EnqueueJob,
        config: WorkerConfig,
        catalogue: Catalogue,
      ) =>
        decideScene({
          catalogue,
          withScope,
          fenceOwn,
          readPeople,
          readFriends,
          readContent,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          checkAudience,
          readBlocked,
          ownerActive,
          enqueue,
          residentsEnabled: config.reasoning.roomEnabled,
          residentSettings: residentSettingsOf(config),
          starsPerDay: config.roomStarsPerDay,
        }),
    },
    {
      provide: RUN_SCENE_PASS,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        CHECK_ASSET_AUDIENCE,
        READ_BLOCKED_AMONG,
        ROOM_REASONING_HARNESS,
        WITH_ROOM_SCOPE,
        CHECK_PERSONAL_OWNER_ACTIVE,
        tokens.enqueueJob,
        tokens.workerConfig,
        READ_LIBRARY_PASSAGES,
        CATALOGUE,
        NOTICES,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        checkAudience: CheckAssetAudience,
        readBlocked: ReadBlockedAmong,
        harness: ProductionReasoningHarness,
        withRoomScope: WithProductionScope,
        ownerActive: CheckPersonalOwnerActive,
        enqueue: EnqueueJob,
        config: WorkerConfig,
        readPassages: ReadLibraryPassages,
        catalogue: Catalogue,
        notices: Notices,
      ) =>
        runScenePass({
          catalogue,
          withScope,
          fenceOwn,
          readPeople,
          readFriends,
          readContent,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          checkAudience,
          readBlocked,
          notices,
          harness,
          withRoomScope,
          ownerActive,
          enqueue,
          residentsEnabled: config.reasoning.roomEnabled,
          residentSettings: residentSettingsOf(config),
          starsPerDay: config.roomStarsPerDay,
          generation: config.reasoning.roomGeneration,
          model: config.reasoning.minimax?.model ?? 'unconfigured',
          readGround: makeReadGround(readPassages),
        }),
    },
    {
      provide: SUMMARISE,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        CHECK_ASSET_AUDIENCE,
        READ_BLOCKED_AMONG,
        ROOM_REASONING_HARNESS,
        WITH_ROOM_SCOPE,
        CHECK_PERSONAL_OWNER_ACTIVE,
        tokens.enqueueJob,
        tokens.workerConfig,
        CATALOGUE,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        checkAudience: CheckAssetAudience,
        readBlocked: ReadBlockedAmong,
        harness: ProductionReasoningHarness,
        withRoomScope: WithProductionScope,
        ownerActive: CheckPersonalOwnerActive,
        enqueue: EnqueueJob,
        config: WorkerConfig,
        catalogue: Catalogue,
      ) =>
        runSummarise({
          catalogue,
          withScope,
          fenceOwn,
          readPeople,
          readFriends,
          readContent,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          checkAudience,
          readBlocked,
          harness,
          withRoomScope,
          ownerActive,
          enqueue,
          residentsEnabled: config.reasoning.roomEnabled,
          starsPerDay: config.roomStarsPerDay,
          generation: config.reasoning.roomGeneration,
          model: config.reasoning.minimax?.model ?? 'unconfigured',
        }),
    },
    {
      provide: CONTRIBUTE_AS_INHABITANT,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        CHECK_ASSET_AUDIENCE,
        READ_BLOCKED_AMONG,
        RECORDING_REASONING_HARNESS,
        CHECK_PERSONAL_OWNER_ACTIVE,
        tokens.workerConfig,
        READ_LIBRARY_PASSAGES,
        CATALOGUE,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        checkAudience: CheckAssetAudience,
        readBlocked: ReadBlockedAmong,
        harness: RecordingReasoningHarness,
        ownerActive: CheckPersonalOwnerActive,
        config: WorkerConfig,
        readPassages: ReadLibraryPassages,
        catalogue: Catalogue,
      ) =>
        contributeAsInhabitant({
          catalogue,
          withScope,
          fenceOwn,
          readPeople,
          readFriends,
          readContent,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          checkAudience,
          readBlocked,
          harness,
          ownerActive,
          starsPerDay: config.roomStarsPerDay,
          model: config.reasoning.minimax?.model ?? 'unconfigured',
          readGround: makeReadGround(readPassages),
        }),
    },
  ];
}
