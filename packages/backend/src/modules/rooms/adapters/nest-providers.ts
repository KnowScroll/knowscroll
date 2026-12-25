import type { Kysely } from 'kysely';
import { createHash, randomBytes } from 'node:crypto';
import type { ApiConfig, RoomReelSettings, WorkerConfig } from '../../../infrastructure/config/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { uuidv7, stableUuid } from '../../../infrastructure/ids/index.js';
import { makeEnqueueInTransaction, type EnqueueJob } from '../../../infrastructure/jobs/index.js';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import { requestHash, type CanonicalJson } from '../../../infrastructure/receipts/index.js';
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
  READ_LIBRARY_REELS,
  READ_REEL_FOR_SCROLL,
  READ_SHAREABLE_CONTENT,
  RESOLVE_SNIPPET_ANCHOR,
  VALIDATE_SNIPPET_ANCHOR,
  type Catalogue,
  type CheckAssetAudience,
  type ReadContentSequence,
  type ReadLibraryPassages,
  type ReadLibraryReels,
  type ReadReelForScroll,
  type ReadShareableContent,
  type ReelOrders,
  type ResolveSnippetAnchor,
  type ValidateSnippetAnchor,
} from '../../content/public.js';
import { READ_VISITED_ASSETS, type ReadVisitedAssets } from '../../experience/public.js';
import { READ_GEOGRAPHY_SCENE_INPUT, type ReadGeographySceneInput } from '../../geography/public.js';
import {
  CHECK_PERSONAL_OWNER_ACTIVE,
  FENCE_ACCOUNT_PAIR,
  FENCE_OWN_ACCOUNT,
  FENCE_PERSONAL_RECORDING,
  type CheckPersonalOwnerActive,
  type FenceAccountPair,
  type FenceOwnAccount,
  type FencePersonalRecording,
  type WithPersonalScope,
} from '../../identity/public.js';
import { NOTICES, READ_NOTICE_SUBJECTS, type Notices } from '../../notices/public.js';
import {
  READ_BLOCKED_AMONG,
  READ_BLOCKERS_AMONG,
  READ_FRIEND_ACCOUNTS,
  READ_PUBLIC_PEOPLE,
  REQUEST_FRIENDSHIP_IF_ALLOWED,
  type ReadBlockedAmong,
  type ReadBlockersAmong,
  type ReadFriendAccounts,
  type ReadPublicPeople,
  type RequestFriendshipIfAllowed,
} from '../../social/public.js';
import { makeReadGround, type ReadGround } from '../application/residents/answer-ground.js';
import { makeDebateVotes } from '../application/debates.js';
import { makeFeed } from '../application/feed-reads.js';
import { makePostCommands } from '../application/post-commands.js';
import { makeCastDue, type CastDuePorts } from '../application/residents/cast-due.js';
import { makeCastPass, type CastPassPorts } from '../application/residents/cast-pass.js';
import { makeSceneDue, type SceneDuePorts } from '../application/residents/scene-due.js';
import { makeScenePass, type ScenePassPorts } from '../application/residents/scene-pass.js';
import { makeCheckRoomsRecordingRun } from '../application/check-recording-run.js';
import { makeContribute, type ContributePorts } from '../application/residents/contribute.js';
import { makeChannels } from '../application/channels.js';
import { makeDiscussionCommands } from '../application/discussion-commands.js';
import { makeDiscussionReads } from '../application/discussion-reads.js';
import { makeInhabitantCommands } from '../application/residents/inhabitant-commands.js';
import { makeMemberCommands } from '../application/member-commands.js';
import { makeMembersRead } from '../application/members-read.js';
import type { ResidentSettings, RoomPorts } from '../application/ports.js';
import { ALLOWANCE_DEFAULTS } from '../domain/residents/allowance.js';
import { makePrivateRooms } from '../application/private-rooms.js';
import {
  makePurgeRoom,
  makeSweepDeletedRooms,
  type PurgeRoom,
  type SweepDeletedRooms,
} from '../application/purge-room.js';
import { makeRoomLinks } from '../application/room-links.js';
import { makeRoomCommands } from '../application/room-commands.js';
import { makeRoomReads } from '../application/room-reads.js';
import { PRIVATE_ROOM_DEFAULTS } from '../domain/kinds.js';
import { REEL_CAPS_DEFAULTS } from '../domain/reels.js';
import { INVITE_LINK_DAYS_DEFAULT } from '../domain/room-links.js';
import { makeSkyUseCases } from '../application/sky.js';
import { makeStationReads } from '../application/stations.js';
import { makeSummarise, type SummarisePorts } from '../application/summarise.js';
import { makeWatch } from '../application/watch.js';
import { makeQuestions } from '../application/questions.js';
import { makeReelFeed, type ReelFeed } from '../application/reel-feed.js';
import type { LibraryReels, ReelEngine } from '../application/reel-ports.js';
import { makeReels } from '../application/reels.js';
import {
  castDueQueue,
  castPassQueue,
  contributeQueue,
  purgeRoomQueue,
  scenePassQueue,
  summariseQueue,
} from '../events.js';
import {
  CONTRIBUTE_AS_INHABITANT,
  DECIDE_CAST,
  DECIDE_SCENE,
  ENGINE_LIFECYCLE,
  ENGINE_ROOMS,
  HOLD_CAST,
  PURGE_ROOM,
  READ_ENGINE_STANDING,
  READ_REPORTABLE_ROOM_MESSAGE,
  READ_ROOM_MEMBERS_AMONG,
  READ_ROOM_MEMBERSHIP,
  ROOM_USE_CASES,
  RUN_CAST_PASS,
  RUN_REEL_FEED,
  RUN_SCENE_PASS,
  SUMMARISE,
  SWEEP_DELETED_ROOMS,
  WRITE_ENGINE_ROOM,
  type ContributeAsInhabitant,
  type DecideCast,
  type DecideScene,
  type HoldCast,
  type RoomUseCases,
  type RunCastPass,
  type RunReelFeed,
  type RunScenePass,
  type Summarise,
} from '../public.js';
import { makeWriteEngineRoom, type WriteEngineRoom } from '../application/room-writer.js';
import { engineRooms } from './engine-admit.js';
import type { EngineLifecycle } from '../application/engine-rooms.js';
import { engineLifecycle } from './engine-lifecycle.js';
import { aiStore } from './postgres-ai.js';
import { enqueueReelFeed } from './reel-feed-enqueue.js';
import { enqueueSceneDue } from './scene-due-enqueue.js';
import { castStore } from './postgres-cast.js';
import { channelStore } from './postgres-channels.js';
import { holdCast } from './typing-holds.js';
import { positionStore } from './postgres-positions.js';
import { presenceStore } from './postgres-presence.js';
import { readRoomMembersAmong, readRoomMembership } from './membership-reads.js';
import { readNoticeSubjects } from './notice-subjects.js';
import { readEngineStanding } from './engine-standing.js';
import { discussionStore } from './postgres-discussions.js';
import { roomStore } from './postgres-rooms.js';
import { linkStore } from './postgres-links.js';
import { purgeRoomStore, sweepDeletedRoomsStore } from './postgres-purge.js';
import { feedReadStore } from './postgres-feed.js';
import { postStore } from './postgres-posts.js';
import { reelFeedStore, reelStore } from './postgres-reels.js';
import { watchStore } from './postgres-watch.js';
import { questionStore } from './postgres-questions.js';
import { debateStore, skyStore } from './postgres-sky.js';
import { summaryStore } from './postgres-summaries.js';
import { readReportableRoomMessage } from './report-reads.js';
import { gateSnippetAnchors } from './snippet-audience.js';

/** What every room use case needs from the rest of the system, chosen by the composition root. */
export interface RoomsDeps {
  /** The topic catalogue (D-419): a room's topic meaning and label. */
  readonly catalogue: Catalogue;
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  /** Only the API serves the command that joins by a link, which fences the person who made it with the caller. */
  readonly fencePair?: FenceAccountPair;
  /** Only the API's join by a link asks for it: Social's "request friendship if allowed". */
  readonly requestFriendship?: RequestFriendshipIfAllowed;
  /** Where a join by a link records a friend request that failed after the join; the default records nowhere. */
  readonly logEvent?: LogEvent;
  /** Only the API's recording-aware commands ask; the worker's jobs never do. */
  readonly fenceRecording?: FencePersonalRecording;
  readonly readPeople: ReadPublicPeople;
  readonly readFriends: ReadFriendAccounts;
  /** Which of some accounts the caller has blocked: their words are collapsed for the caller, never for anyone else. */
  readonly readBlocked: ReadBlockedAmong;
  /**
   * Which of some accounts blocked the sender, to leave a notice out for them; only the API's send reads it, and the answer is
   * never shown to anyone.
   */
  readonly readBlockers?: ReadBlockersAmong;
  /** Leaves in-app notices and counts unread mentions; only the API's send and room list use it. */
  readonly notices?: Notices;
  readonly readContent: ReadShareableContent;
  /** The library Reels under a topic, for Watch together; only the API serves the commands that read them (v3 R-10). */
  readonly readReels?: ReadLibraryReels;
  readonly readSequence: ReadContentSequence;
  readonly readVisited: ReadVisitedAssets;
  readonly validateSnippet: ValidateSnippetAnchor;
  readonly resolveSnippet: ResolveSnippetAnchor;
  /** The caller's own map, for stations; the worker never reads stations. */
  readonly readGeography?: ReadGeographySceneInput;
  /** Which Scrolls the caller may open: one made for a thread is not a room's to quote (D-049). */
  readonly checkAudience: CheckAssetAudience;
  /**
   * The API enqueues the ask job and the resident checks at send time; the worker enqueues the model call of an allowed
   * turn, a later look and the Skeptic's reply.
   */
  readonly enqueue?: EnqueueJob;
  /** Residents may speak unprompted in this world (`KS_REASONING_ROOM_ENABLED`, D-162). Off queues nothing. */
  readonly residentsEnabled?: boolean;
  /**
   * What the residents of a room may spend and when a scene may begin (`KS_ROOMS_RESIDENT_TURNS_*`, `KS_ROOMS_SCENE_*`). The API
   * reads only the allowance, for the room's limits; a process that leaves it out gets the design's defaults, which the settings default to.
   */
  readonly residentSettings?: ResidentSettings;
  /** The most stars a room earns on one UTC day (`KS_ROOMS_STARS_PER_DAY`, D-174): a process's configuration always names it, so none can fall back to another number. */
  readonly starsPerDay: number;
  /**
   * What a private room allows (`KS_ROOMS_PRIVATE_MAX_MEMBERS`, `KS_ROOMS_PRIVATE_PER_MAKER`). Only the API's commands read it; a
   * process that leaves it out gets the design's defaults, which are what the settings default to.
   */
  readonly privateRooms?: { readonly maxMembers: number; readonly perMaker: number };
  /** How many days an invite link works (`KS_ROOMS_INVITE_LINK_DAYS`); the same default as the setting. */
  readonly inviteLinkDays?: number;
  /**
   * Whether a Reel can be made of a library Scroll, for a card and for an ask ("Make it a Reel", #966). Only the API serves them; a process
   * that leaves it out reports no Scroll a Reel can be made of.
   */
  readonly readReelForScroll?: ReadReelForScroll;
  /** What "Make it a Reel" allows (`KS_ROOMS_REEL_*`). A process that leaves it out gets the design's limits with the Reel maker off. */
  readonly reel?: RoomReelSettings;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

const MINUTE_MS = 60_000;

/** The design's starting values of the residents' settings (`KS_ROOMS_RESIDENT_TURNS_*`, `KS_ROOMS_SCENE_*`). */
const RESIDENT_SETTINGS_DEFAULTS: ResidentSettings = {
  allowance: ALLOWANCE_DEFAULTS,
  scene: { quietMs: 5 * MINUTE_MS, everyMs: 15 * MINUTE_MS },
};

/** The settings a worker or the API holds, as the use cases read them. */
export function residentSettingsOf(config: {
  readonly roomResidentAllowance: ResidentSettings['allowance'];
  readonly roomScene?: { readonly quietMinutes: number; readonly everyMinutes: number };
}): ResidentSettings {
  return {
    allowance: config.roomResidentAllowance,
    scene:
      config.roomScene === undefined
        ? RESIDENT_SETTINGS_DEFAULTS.scene
        : { quietMs: config.roomScene.quietMinutes * MINUTE_MS, everyMs: config.roomScene.everyMinutes * MINUTE_MS },
  };
}

/** The ports of the room use cases over PostgreSQL and the neighbouring modules' public reads. */
export function roomPorts(deps: RoomsDeps): RoomPorts {
  return {
    catalogue: deps.catalogue,
    withScope: deps.withScope,
    fenceOwn: deps.fenceOwn,
    fencePair: deps.fencePair ?? (() => Promise.resolve({ kind: 'unavailable' as const })),
    fenceRecording: deps.fenceRecording ?? (() => Promise.resolve({ kind: 'unavailable' as const })),
    rooms: roomStore,
    links: linkStore,
    discussions: discussionStore,
    presence: presenceStore,
    ai: aiStore,
    cast: castStore,
    positions: positionStore,
    channels: channelStore,
    summaries: summaryStore,
    sky: skyStore,
    debates: debateStore,
    watches: watchStore,
    feed: feedReadStore,
    posts: postStore,
    questions: questionStore,
    reels: reelStore,
    people: {
      async byAccounts(scope, accountIds) {
        const people = await deps.readPeople(scope, { accountIds });
        return new Map(people.map((entry) => [entry.accountId, entry.person]));
      },
      async accountOf(scope, personId) {
        const [found] = await deps.readPeople(scope, { personIds: [personId] });
        return found?.accountId;
      },
      async hasProfile(scope, accountId) {
        return (await deps.readPeople(scope, { accountIds: [accountId] })).length > 0;
      },
      async byHandles(scope, handles) {
        const people = await deps.readPeople(scope, { handles });
        return people.map((entry) => ({ accountId: entry.accountId, handle: entry.person.handle }));
      },
    },
    blocked: (scope, accountId, candidates) => deps.readBlocked(scope, accountId, candidates),
    blockers: (scope, accountId, candidates) => {
      if (deps.readBlockers === undefined) throw new Error('ROOMS_BLOCKERS_NOT_CONFIGURED');
      return deps.readBlockers(scope, accountId, candidates);
    },
    notices: {
      record: (scope, notices, now) => {
        if (deps.notices === undefined) throw new Error('ROOMS_NOTICES_NOT_CONFIGURED');
        return deps.notices.record(scope, notices, now);
      },
      unreadMentions: (scope, accountId, roomIds) => {
        if (deps.notices === undefined) throw new Error('ROOMS_NOTICES_NOT_CONFIGURED');
        return deps.notices.unreadMentions(scope, accountId, roomIds);
      },
    },
    friends: {
      async byPerson(scope, accountId, personId) {
        const [found] = await deps.readFriends(scope, accountId, { personId });
        return found?.accountId;
      },
    },
    readContent: deps.readContent,
    readReels: deps.readReels ?? (() => Promise.resolve([])),
    readReelForScroll:
      deps.readReelForScroll ??
      (() => Promise.resolve({ recipeKey: null, releasedReel: null, reason: 'no_recipe' as const })),
    reelSettings: deps.reel ?? { enabled: false, ...REEL_CAPS_DEFAULTS },
    readSequence: deps.readSequence,
    readVisited: deps.readVisited,
    ...gateSnippetAnchors(deps.checkAudience, deps.validateSnippet, deps.resolveSnippet),
    readGeography: deps.readGeography ?? (() => Promise.resolve({ kind: 'refused' as const })),
    newId: deps.newId ?? uuidv7,
    idFor: stableUuid,
    hash: (operation, input) => requestHash(operation, input as CanonicalJson),
    now: deps.now ?? (() => new Date()),
    enqueueContribution: async (scope, requestId) => {
      if (deps.enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
      await deps.enqueue(
        scope,
        contributeQueue,
        { v: 1, universeId: scope.authority.universeId, privacyEpoch: scope.authority.privacyEpoch, requestId },
        { jobId: stableUuid(`rooms-contribute:${requestId}`), duplicate: 'ignore' },
      );
    },
    residentsEnabled: deps.residentsEnabled ?? false,
    residentSettings: deps.residentSettings ?? RESIDENT_SETTINGS_DEFAULTS,
    starsPerDay: deps.starsPerDay,
    privateRooms: deps.privateRooms ?? PRIVATE_ROOM_DEFAULTS,
    inviteLinkDays: deps.inviteLinkDays ?? INVITE_LINK_DAYS_DEFAULT,
    linkSecrets: {
      mint: () => `ksri_${randomBytes(32).toString('base64url')}`,
      digest: (secret) => createHash('sha256').update(secret).digest('hex'),
    },
    logEvent: deps.logEvent ?? (() => undefined),
    requestFriendship: (scope, pair, now) => {
      if (deps.requestFriendship === undefined) throw new Error('ROOMS_FRIENDSHIP_NOT_CONFIGURED');
      return deps.requestFriendship(scope, pair, now);
    },
    enqueuePurgeRoom: async (scope, job) => {
      if (deps.enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
      await deps.enqueue(scope, purgeRoomQueue, job, {
        // One job for one room: a room is deleted once, and a redelivery of the command cannot queue a second.
        jobId: stableUuid(`rooms-purge:${job.roomId}`),
        duplicate: 'ignore',
      });
    },
    enqueueCastDue: async (scope, job, startAfter) => {
      if (deps.enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
      await deps.enqueue(scope, castDueQueue, job, {
        // One job per message, trigger and look: a redelivery of the send or of a look cannot queue a second.
        jobId: stableUuid(`rooms-cast-due:${job.causeMessageId}:${job.trigger}:${String(job.round)}`),
        duplicate: 'ignore',
        startAfter,
      });
    },
    enqueueSceneDue: (scope, job) => enqueueSceneDue(deps.enqueue, scope, job),
    enqueueScenePass: async (scope, job, startAfter) => {
      if (deps.enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
      await deps.enqueue(scope, scenePassQueue, job, {
        jobId: stableUuid(`rooms-scene-pass:${job.turnId}:${String(job.line)}:${String(job.round)}`),
        duplicate: 'ignore',
        ...(startAfter === undefined ? {} : { startAfter }),
      });
    },
    enqueueSummary: async (scope, job) => {
      if (deps.enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
      await deps.enqueue(scope, summariseQueue, job, {
        // One job per summary: a redelivery of the presence beat cannot queue a second call for the window.
        jobId: stableUuid(`rooms-summarise:${job.summaryId}`),
        duplicate: 'ignore',
      });
    },
    enqueueReelFeed: (scope, now) => enqueueReelFeed(deps.enqueue, scope, now),
    enqueueCastPass: async (scope, job, startAfter) => {
      if (deps.enqueue === undefined) throw new Error('ROOMS_ENQUEUE_NOT_CONFIGURED');
      await deps.enqueue(scope, castPassQueue, job, {
        jobId: stableUuid(`rooms-cast-pass:${job.turnId}:${String(job.round)}`),
        duplicate: 'ignore',
        ...(startAfter === undefined ? {} : { startAfter }),
      });
    },
  };
}

/** Explicit backend use cases; only composition roots choose the database and neighbouring-module adapters. */
export function roomUseCases(deps: RoomsDeps): RoomUseCases {
  const ports = roomPorts(deps);
  return {
    ...makeRoomReads(ports),
    ...makeChannels(ports),
    ...makeMembersRead(ports),
    ...makeRoomCommands(ports),
    ...makePrivateRooms(ports),
    ...makeRoomLinks(ports),
    ...makeMemberCommands(ports),
    ...makeDiscussionCommands(ports),
    ...makeDiscussionReads(ports),
    ...makeInhabitantCommands(ports),
    ...makeStationReads(ports),
    ...makeSkyUseCases(ports),
    ...makeWatch(ports),
    ...makeQuestions(ports),
    ...makeDebateVotes(ports),
    ...makeFeed(ports),
    ...makePostCommands(ports),
    ...makeReels(ports),
  };
}

/**
 * The worker's consumer of `rooms.contribute`, with the recording-aware harness, the owner check and the configured model. The
 * asker's own recording generation governs the run (D-270); a resident's turn of its own runs in the room's scope instead.
 */
export function contributeAsInhabitant(
  deps: RoomsDeps & {
    readonly harness: RecordingReasoningHarness;
    readonly ownerActive: CheckPersonalOwnerActive;
    readonly model: string;
    /** The library passages an answer may rest on (D-301). */
    readonly readGround: ReadGround;
  },
): ContributeAsInhabitant {
  const ports: ContributePorts = {
    ...roomPorts(deps),
    ownerActive: deps.ownerActive,
    model: deps.model,
    readGround: deps.readGround,
  };
  return makeContribute(ports, deps.harness);
}

/** The worker's check of whether a resident answers a message: the pure router, no model call. */
export function decideCast(deps: RoomsDeps & { readonly ownerActive: CheckPersonalOwnerActive }): DecideCast {
  const ports: CastDuePorts = { ...roomPorts(deps), ownerActive: deps.ownerActive };
  return makeCastDue(ports);
}

/** The worker's model call of an allowed unprompted turn, under the room scope. */
export function runCastPass(
  deps: RoomsDeps & {
    readonly harness: ProductionReasoningHarness;
    readonly withRoomScope: WithProductionScope;
    readonly ownerActive: CheckPersonalOwnerActive;
    readonly model: string;
    readonly generation: number;
    /** The library passages an answer may rest on (D-301). */
    readonly readGround: ReadGround;
  },
): RunCastPass {
  const ports: CastPassPorts = {
    ...roomPorts(deps),
    ownerActive: deps.ownerActive,
    model: deps.model,
    generation: deps.generation,
    readGround: deps.readGround,
  };
  return makeCastPass(ports, deps.harness, deps.withRoomScope);
}

/** The worker's look at whether a scene or a welcome begins in a room where someone is: the pure rules, no model call. */
export function decideScene(deps: RoomsDeps & { readonly ownerActive: CheckPersonalOwnerActive }): DecideScene {
  const ports: SceneDuePorts = { ...roomPorts(deps), ownerActive: deps.ownerActive };
  return makeSceneDue(ports);
}

/** The worker's planning call and lines of one scene or welcome, under the room scope. */
export function runScenePass(
  deps: RoomsDeps & {
    readonly harness: ProductionReasoningHarness;
    readonly withRoomScope: WithProductionScope;
    readonly ownerActive: CheckPersonalOwnerActive;
    readonly model: string;
    readonly generation: number;
    /** The library passages a line may rest on (D-301). */
    readonly readGround: ReadGround;
  },
): RunScenePass {
  const ports: ScenePassPorts = {
    ...roomPorts(deps),
    ownerActive: deps.ownerActive,
    model: deps.model,
    generation: deps.generation,
    readGround: deps.readGround,
  };
  return makeScenePass(ports, deps.harness, deps.withRoomScope);
}

/** The worker's model call that writes one window's "while you were away", under the room scope. */
export function runSummarise(
  deps: RoomsDeps & {
    readonly harness: ProductionReasoningHarness;
    readonly withRoomScope: WithProductionScope;
    readonly ownerActive: CheckPersonalOwnerActive;
    readonly model: string;
    readonly generation: number;
  },
): Summarise {
  const ports: SummarisePorts = {
    ...roomPorts(deps),
    ownerActive: deps.ownerActive,
    model: deps.model,
    generation: deps.generation,
  };
  return makeSummarise(ports, deps.harness, deps.withRoomScope);
}

/**
 * The worker's consumer of `rooms.purge-room`: it deletes a deleted room's rows over the database alone, in small batches, as a system
 * actor with no personal scope (the rows are the room's, no person's). `logEvent` and `batchSize` are for the worker and for tests.
 */
export function roomPurger(deps: {
  readonly db: Kysely<Database>;
  readonly logEvent?: LogEvent;
  readonly batchSize?: number;
}): PurgeRoom {
  return makePurgeRoom({
    store: purgeRoomStore(deps.db),
    logEvent: deps.logEvent ?? (() => undefined),
    ...(deps.batchSize === undefined ? {} : { batchSize: deps.batchSize }),
  });
}

/** The scheduled sweep that hands every deleted room that still holds rows to a purge job, written through the database's own transaction. */
export function deletedRoomsSweeper(deps: {
  readonly db: Kysely<Database>;
  readonly boss: Parameters<typeof makeEnqueueInTransaction>[0];
  readonly logEvent?: LogEvent;
}): SweepDeletedRooms {
  return makeSweepDeletedRooms({
    store: sweepDeletedRoomsStore({ db: deps.db, enqueueInTransaction: makeEnqueueInTransaction(deps.boss) }),
    logEvent: deps.logEvent ?? (() => undefined),
  });
}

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

export { engineRooms } from './engine-admit.js';
export { engineLifecycle } from './engine-lifecycle.js';
export { engineOperator, type EngineOperatorOutcome } from './engine-operator.js';
export { makeWriteEngineRoom } from '../application/room-writer.js';
export { writeRoomCast, type WriteCastOutcome } from './write-cast.js';
export { makeReadGround, type GroundAsk, type ReadGround } from '../application/residents/answer-ground.js';
export { holdCast } from './typing-holds.js';
export { reelFeedStore } from './postgres-reels.js';
export { readNoticeSubjects } from './notice-subjects.js';
export { readEngineStanding } from './engine-standing.js';
export { composeFeedHeartbeat, roomsFeedProviders } from './feed-providers.js';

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
 * The Reel queue's feed over a database and an engine (`ReelEngine`, Content's order port): the same turn in the worker's job and in a
 * test. It orders nothing unless the queue holds a request, and at most one order in a turn.
 */
export function composeReelFeed(deps: {
  readonly db: Kysely<Database>;
  readonly engine: ReelEngine;
  /** Content's library ordering (#1063, D-517); left out, a turn orders nothing for the library. */
  readonly library?: LibraryReels | null;
  readonly logEvent?: LogEvent;
  readonly now?: () => Date;
}): ReelFeed {
  return makeReelFeed({
    store: reelFeedStore(deps.db),
    engine: deps.engine,
    library: deps.library ?? null,
    now: deps.now ?? (() => new Date()),
    logEvent: deps.logEvent ?? (() => undefined),
  });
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

/** The API's room use cases, and the room read the report use cases ask for. */
export function roomsProviders(tokens: {
  readonly withPersonalScope: symbol;
  readonly enqueueJob: symbol;
  readonly database: symbol;
  /** The API's configuration, for `roomResidentsEnabled`. */
  readonly apiConfig: symbol;
  readonly logEvent: symbol;
}) {
  return [
    { provide: READ_REPORTABLE_ROOM_MESSAGE, useValue: readReportableRoomMessage },
    // Notices ask Rooms whether a mention may still be shown: only Rooms reads its messages and members.
    { provide: READ_NOTICE_SUBJECTS, useValue: readNoticeSubjects },
    {
      provide: HOLD_CAST,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): HoldCast => holdCast(db),
    },
    {
      provide: READ_ROOM_MEMBERSHIP,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => readRoomMembership(db),
    },
    {
      provide: READ_ROOM_MEMBERS_AMONG,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => readRoomMembersAmong(db),
    },
    {
      provide: ROOM_USE_CASES,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_BLOCKED_AMONG,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        READ_GEOGRAPHY_SCENE_INPUT,
        CHECK_ASSET_AUDIENCE,
        tokens.enqueueJob,
        tokens.apiConfig,
        FENCE_PERSONAL_RECORDING,
        READ_LIBRARY_REELS,
        CATALOGUE,
        READ_BLOCKERS_AMONG,
        NOTICES,
        FENCE_ACCOUNT_PAIR,
        REQUEST_FRIENDSHIP_IF_ALLOWED,
        tokens.logEvent,
        READ_REEL_FOR_SCROLL,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readBlocked: ReadBlockedAmong,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        readGeography: ReadGeographySceneInput,
        checkAudience: CheckAssetAudience,
        enqueue: EnqueueJob,
        config: ApiConfig,
        fenceRecording: FencePersonalRecording,
        readReels: ReadLibraryReels,
        catalogue: Catalogue,
        readBlockers: ReadBlockersAmong,
        notices: Notices,
        fencePair: FenceAccountPair,
        requestFriendship: RequestFriendshipIfAllowed,
        logEvent: LogEvent,
        readReelForScroll: ReadReelForScroll,
      ) =>
        roomUseCases({
          catalogue,
          withScope,
          fenceOwn,
          fencePair,
          requestFriendship,
          logEvent,
          fenceRecording,
          readPeople,
          readFriends,
          readBlocked,
          readBlockers,
          notices,
          readContent,
          readReels,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          readGeography,
          checkAudience,
          enqueue,
          residentsEnabled: config.roomResidentsEnabled,
          residentSettings: residentSettingsOf(config),
          starsPerDay: config.roomStarsPerDay,
          privateRooms: config.privateRooms,
          inviteLinkDays: config.roomInviteLinkDays,
          readReelForScroll,
          reel: config.roomReel,
        }),
    },
    {
      // What the matchmaker does to an engine room when a person answers an invitation, inside that person's own scope.
      provide: ENGINE_ROOMS,
      inject: [tokens.enqueueJob, tokens.apiConfig, NOTICES, READ_BLOCKERS_AMONG],
      useFactory: (enqueue: EnqueueJob, config: ApiConfig, notices: Notices, readBlockers: ReadBlockersAmong) =>
        engineRooms({ enqueue, residentsEnabled: config.roomResidentsEnabled, notices, readBlockers }),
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
export { roomsOldScrollRemoval } from './old-scroll-removal.js';
