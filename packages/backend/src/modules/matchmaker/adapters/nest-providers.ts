import type { Kysely } from 'kysely';
import type { PgBoss } from 'pg-boss';
import type { ApiConfig, WorkerConfig } from '../../../infrastructure/config/index.js';
import { stableUuid, uuidv7 } from '../../../infrastructure/ids/index.js';
import { makeEnqueueInTransaction, type EnqueueJob } from '../../../infrastructure/jobs/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { CATALOGUE, type Catalogue } from '../../content/public.js';
import { READ_GEOGRAPHY_SCENE_INPUT, type ReadGeographySceneInput } from '../../geography/public.js';
import {
  FENCE_OWN_ACCOUNT,
  FENCE_PERSONAL_RECORDING,
  type FenceOwnAccount,
  type FencePersonalRecording,
  type WithPersonalScope,
} from '../../identity/public.js';
import { NOTICES, type Notices } from '../../notices/public.js';
import {
  ENGINE_LIFECYCLE,
  ENGINE_ROOMS,
  READ_ENGINE_STANDING,
  WRITE_ENGINE_ROOM,
  type EngineLifecycle,
  type EngineRooms,
  type ReadEngineStanding,
  type WriteEngineRoom,
} from '../../rooms/public.js';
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
import { READ_OWN_STANDING, READ_STANDINGS, type ReadOwnStanding, type ReadStandings } from '../../access/public.js';
import { makeForceRoom } from '../application/force.js';
import { makeInviteOne } from '../application/invite.js';
import { makeInviteUseCases } from '../application/invites.js';
import { makeMatch, type Match } from '../application/match.js';
import { makeNightly } from '../application/nightly.js';
import { makeSettle } from '../application/settle.js';
import { makeWriteRoom } from '../application/write-room.js';
import { makeOptInUseCases } from '../application/opt-in.js';
import type {
  InvitePorts,
  LifecycleRules,
  MatchPorts,
  MatchRules,
  OptInPorts,
  ReadHasRooms,
  RefreshPorts,
  SweepPorts,
  VisitPorts,
} from '../application/ports.js';
import { makeRefreshInputs, makeSweepInputs } from '../application/refresh-inputs.js';
import {
  MATCHMAKER_INVITES,
  MATCHMAKER_OPT_IN,
  REFRESH_MATCHMAKER_INPUTS,
  READ_HAS_ROOMS,
  RUN_FORCE_ROOM,
  RUN_MATCH,
  RUN_NIGHTLY,
  RUN_SETTLE,
  RUN_WRITE_ROOM,
  SWEEP_MATCHMAKER_INPUTS,
  settleQueue,
} from '../public.js';
import { inviteStore } from './invite-store.js';
import { queueForcedRoom, queueWriteRooms } from './queue-store.js';
import { matchmakerStore, poolStore } from './postgres-store.js';
import { sweepInputsStore } from './sweep-store.js';
export { sendOperatorJobs } from './queue-store.js';

/** What the opt-in use cases need from the rest of the system, chosen by the composition root. */
export interface OptInDeps {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly readPeople: ReadPublicPeople;
  readonly readOwnStanding: ReadOwnStanding;
  readonly now?: () => Date;
}

export function optInUseCases(deps: OptInDeps) {
  const ports: OptInPorts = {
    withScope: deps.withScope,
    fenceOwn: deps.fenceOwn,
    readPeople: deps.readPeople,
    hasRooms: async (scope) => (await deps.readOwnStanding(scope)).features.rooms === 'on',
    store: matchmakerStore,
    now: deps.now ?? (() => new Date()),
  };
  return makeOptInUseCases(ports);
}

/** What a refresh of one universe's inputs needs. */
export interface RefreshDeps {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly fenceRecording: FencePersonalRecording;
  readonly readGeography: ReadGeographySceneInput;
  readonly readEngineStanding: ReadEngineStanding;
  readonly now?: () => Date;
}

export function refreshInputs(deps: RefreshDeps) {
  const ports: RefreshPorts = { ...deps, store: matchmakerStore, now: deps.now ?? (() => new Date()) };
  return makeRefreshInputs(ports);
}

/** The scheduled sweep of due inputs. It reads no map: only opt-in rows and the universe's recording state. */
export function sweepInputs(deps: { readonly db: Kysely<Database>; readonly boss: PgBoss; readonly now?: () => Date }) {
  const ports: SweepPorts = {
    now: deps.now ?? (() => new Date()),
    store: sweepInputsStore({ db: deps.db, enqueueInTransaction: makeEnqueueInTransaction(deps.boss) }),
  };
  return makeSweepInputs(ports);
}

/** What the nightly match needs. */
export interface MatchDeps {
  readonly db: Kysely<Database>;
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly fenceRecording: FencePersonalRecording;
  readonly readPeople: ReadPublicPeople;
  readonly readFriends: ReadFriendAccounts;
  readonly readBlocked: ReadBlockedAmong;
  readonly readBlockers: ReadBlockersAmong;
  readonly readEngineStanding: ReadEngineStanding;
  readonly readHasRooms: ReadHasRooms;
  readonly catalogue: Catalogue;
  readonly rules: () => MatchRules;
  /** The most people one pass reads; `POOL_LIMIT` unless a test says less. */
  readonly poolLimit?: number;
  readonly now?: () => Date;
}

/** Who has Rooms, from feature control. */
export const hasRoomsReader =
  (readStandings: ReadStandings): ReadHasRooms =>
  async () => {
    const standingOf = await readStandings();
    return (accountId) => standingOf(accountId).features.rooms === 'on';
  };

export function nightlyMatch(deps: MatchDeps) {
  const { db, now, ...rest } = deps;
  const ports: MatchPorts = { ...rest, store: matchmakerStore, pool: poolStore(db), now: now ?? (() => new Date()) };
  return makeMatch(ports);
}

/** The settings a worker holds, as the lifecycle reads them. */
export const lifecycleRulesOf = (
  config: Pick<WorkerConfig, 'matchmaker' | 'roomRestingDeleteDays'>,
): LifecycleRules => ({
  ...config.matchmaker,
  restingDeleteDays: config.roomRestingDeleteDays,
});

/** What the lifecycle of a room needs from the rest of the system in the worker: the same visits the match makes, and Rooms' own lifecycle. */
export interface LifecycleDeps {
  readonly db: Kysely<Database>;
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly fenceRecording: FencePersonalRecording;
  readonly readPeople: ReadPublicPeople;
  readonly readFriends: ReadFriendAccounts;
  readonly readBlocked: ReadBlockedAmong;
  readonly readBlockers: ReadBlockersAmong;
  readonly readEngineStanding: ReadEngineStanding;
  readonly readHasRooms: ReadHasRooms;
  readonly notices: Notices;
  readonly lifecycle: EngineLifecycle;
  readonly rules: () => LifecycleRules;
  readonly now?: () => Date;
}

const visitPortsOf = (deps: LifecycleDeps): VisitPorts => ({
  withScope: deps.withScope,
  fenceOwn: deps.fenceOwn,
  fenceRecording: deps.fenceRecording,
  readPeople: deps.readPeople,
  readFriends: deps.readFriends,
  readBlocked: deps.readBlocked,
  readBlockers: deps.readBlockers,
  readEngineStanding: deps.readEngineStanding,
  readHasRooms: deps.readHasRooms,
  store: matchmakerStore,
});

/** Asks one person into a room, in their own scope, as the system actor `purpose`. */
export function inviter(deps: LifecycleDeps, purpose: string) {
  const ports: InvitePorts = {
    ...visitPortsOf(deps),
    invites: inviteStore(deps.db),
    notices: deps.notices,
    rules: deps.rules,
    idFor: stableUuid,
    now: deps.now ?? (() => new Date()),
  };
  return makeInviteOne(ports, purpose);
}

/** The worker's `matchmaker.write-room`: one model call for the room, the room stored as forming, and its invitations. */
export function writeRoom(
  deps: LifecycleDeps & { readonly catalogue: Catalogue; readonly writeRoom: WriteEngineRoom },
) {
  return makeWriteRoom(
    {
      ...visitPortsOf(deps),
      catalogue: deps.catalogue,
      invites: inviteStore(deps.db),
      notices: deps.notices,
      lifecycle: deps.lifecycle,
      writeRoom: deps.writeRoom,
      rules: deps.rules,
      idFor: stableUuid,
      now: deps.now ?? (() => new Date()),
    },
    inviter(deps, 'matchmaker.write-room'),
  );
}

/** The worker's `matchmaker.settle`: open, lapse, rest, delete and top up. */
export function settle(deps: LifecycleDeps & { readonly rooms: EngineRooms }) {
  return makeSettle({
    ...visitPortsOf(deps),
    pool: poolStore(deps.db),
    invites: inviteStore(deps.db),
    rooms: deps.rooms,
    lifecycle: deps.lifecycle,
    inviter: inviter(deps, 'matchmaker.settle'),
    rules: deps.rules,
    now: deps.now ?? (() => new Date()),
  });
}

/** The scheduled `matchmaker.match`: the nightly match, then one room queued for each of the first groups. `writing`: this world has a room writer. */
export function nightly(deps: {
  readonly db: Kysely<Database>;
  readonly boss: PgBoss;
  readonly match: Match;
  readonly writing: boolean;
  readonly rules: () => LifecycleRules;
  readonly now?: () => Date;
}) {
  return makeNightly({
    match: deps.match,
    queue: queueWriteRooms({ db: deps.db, enqueueInTransaction: makeEnqueueInTransaction(deps.boss) }),
    writing: deps.writing,
    rules: deps.rules,
    idFor: stableUuid,
    now: deps.now ?? (() => new Date()),
  });
}

/** The worker's `matchmaker.force-room`. */
export function forceRoom(deps: {
  readonly db: Kysely<Database>;
  readonly boss: PgBoss;
  readonly match: Match;
  readonly writing: boolean;
}) {
  return makeForceRoom({
    match: deps.match,
    queue: queueForcedRoom({ db: deps.db, enqueueInTransaction: makeEnqueueInTransaction(deps.boss) }),
    writing: deps.writing,
    newId: uuidv7,
  });
}

/** What the API's invitation use cases need. */
export interface InviteDeps {
  readonly db: Kysely<Database>;
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly readPeople: ReadPublicPeople;
  readonly readBlocked: ReadBlockedAmong;
  readonly readBlockers: ReadBlockersAmong;
  readonly readEngineStanding: ReadEngineStanding;
  readonly rooms: EngineRooms;
  readonly catalogue: Catalogue;
  readonly enqueue: EnqueueJob;
  readonly openAt: number;
  /** `KS_MATCHMAKER_MAX_ENGINE_ROOMS`. */
  readonly maxEngineRooms: number;
  /** `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS`. */
  readonly declineCooldownDays: number;
  readonly now?: () => Date;
}

/** The person's invitations and their answers. After a yes a settle is queued a few seconds later, in the same transaction. */
export function inviteUseCases(deps: InviteDeps) {
  return makeInviteUseCases({
    withScope: deps.withScope,
    fenceOwn: deps.fenceOwn,
    readPeople: deps.readPeople,
    readBlocked: deps.readBlocked,
    readBlockers: deps.readBlockers,
    readEngineStanding: deps.readEngineStanding,
    store: matchmakerStore,
    invites: inviteStore(deps.db),
    rooms: deps.rooms,
    catalogue: deps.catalogue,
    openAt: () => deps.openAt,
    maxEngineRooms: () => deps.maxEngineRooms,
    declineCooldownDays: () => deps.declineCooldownDays,
    settleSoon: (scope, roomId, now) =>
      deps.enqueue(
        scope,
        settleQueue,
        { v: 1 },
        {
          // One settle for each room and minute, a few seconds on: two people who answer together are opened by it.
          jobId: stableUuid(`matchmaker.settle:${roomId}:${String(Math.floor(now.getTime() / 60_000))}`),
          duplicate: 'ignore',
          startAfter: new Date(now.getTime() + 10_000),
        },
      ),
    now: deps.now ?? (() => new Date()),
  });
}

/** The API's opt-in and invitation use cases. */
export function matchmakerApiProviders(tokens: {
  readonly withPersonalScope: symbol;
  readonly database: symbol;
  readonly enqueueJob: symbol;
  readonly apiConfig: symbol;
}) {
  return [
    {
      provide: MATCHMAKER_OPT_IN,
      inject: [tokens.withPersonalScope, FENCE_OWN_ACCOUNT, READ_PUBLIC_PEOPLE, READ_OWN_STANDING],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readOwnStanding: ReadOwnStanding,
      ) => optInUseCases({ withScope, fenceOwn, readPeople, readOwnStanding }),
    },
    {
      provide: MATCHMAKER_INVITES,
      inject: [
        tokens.database,
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_BLOCKED_AMONG,
        READ_BLOCKERS_AMONG,
        READ_ENGINE_STANDING,
        ENGINE_ROOMS,
        CATALOGUE,
        tokens.enqueueJob,
        tokens.apiConfig,
      ],
      useFactory: (
        db: Kysely<Database>,
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readBlocked: ReadBlockedAmong,
        readBlockers: ReadBlockersAmong,
        readEngineStanding: ReadEngineStanding,
        rooms: EngineRooms,
        catalogue: Catalogue,
        enqueue: EnqueueJob,
        config: ApiConfig,
      ) =>
        inviteUseCases({
          db,
          withScope,
          fenceOwn,
          readPeople,
          readBlocked,
          readBlockers,
          readEngineStanding,
          rooms,
          catalogue,
          enqueue,
          openAt: config.matchmakerOpenAt,
          maxEngineRooms: config.matchmakerMaxEngineRooms,
          declineCooldownDays: config.matchmakerDeclineCooldownDays,
        }),
    },
  ];
}

/**
 * The worker's matchmaker: the refresh of one universe's inputs, the sweep that finds the ones due, and the nightly match. Needs the
 * geography, social and rooms reads bound by their own providers, the catalogue, and the worker's `matchmaker` settings.
 */
export function matchmakerWorkerProviders(tokens: {
  readonly withPersonalScope: symbol;
  readonly database: symbol;
  readonly boss: symbol;
  readonly workerConfig: symbol;
}) {
  return [
    {
      provide: REFRESH_MATCHMAKER_INPUTS,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        FENCE_PERSONAL_RECORDING,
        READ_GEOGRAPHY_SCENE_INPUT,
        READ_ENGINE_STANDING,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        fenceRecording: FencePersonalRecording,
        readGeography: ReadGeographySceneInput,
        readEngineStanding: ReadEngineStanding,
      ) => refreshInputs({ withScope, fenceOwn, fenceRecording, readGeography, readEngineStanding }),
    },
    {
      provide: SWEEP_MATCHMAKER_INPUTS,
      inject: [tokens.database, tokens.boss],
      useFactory: (db: Kysely<Database>, boss: PgBoss) => sweepInputs({ db, boss }),
    },
    { provide: READ_HAS_ROOMS, inject: [READ_STANDINGS], useFactory: hasRoomsReader },
    {
      provide: RUN_MATCH,
      inject: [
        tokens.database,
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        FENCE_PERSONAL_RECORDING,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_BLOCKED_AMONG,
        READ_BLOCKERS_AMONG,
        READ_ENGINE_STANDING,
        READ_HAS_ROOMS,
        CATALOGUE,
        tokens.workerConfig,
      ],
      useFactory: (
        db: Kysely<Database>,
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        fenceRecording: FencePersonalRecording,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readBlocked: ReadBlockedAmong,
        readBlockers: ReadBlockersAmong,
        readEngineStanding: ReadEngineStanding,
        readHasRooms: ReadHasRooms,
        catalogue: Catalogue,
        config: WorkerConfig,
      ) =>
        nightlyMatch({
          db,
          withScope,
          fenceOwn,
          fenceRecording,
          readPeople,
          readFriends,
          readBlocked,
          readBlockers,
          readEngineStanding,
          readHasRooms,
          catalogue,
          rules: () => config.matchmaker,
        }),
    },
  ];
}

/**
 * The worker's engine room lifecycle (v6 5.3): the nightly pass that queues rooms to be written, the writer of one room (only where
 * the worker holds the rooms grant), the settle that opens, lapses, tops up, rests and deletes, and the operator's forced room. They
 * need Rooms' lifecycle and writer, bound by `engineLifecycleProviders`, Social's reads, the notices recorder and the catalogue.
 */
export function matchmakerLifecycleProviders(tokens: {
  readonly withPersonalScope: symbol;
  readonly database: symbol;
  readonly boss: symbol;
  readonly workerConfig: symbol;
}) {
  const inject = [
    tokens.database,
    tokens.withPersonalScope,
    FENCE_OWN_ACCOUNT,
    FENCE_PERSONAL_RECORDING,
    READ_PUBLIC_PEOPLE,
    READ_FRIEND_ACCOUNTS,
    READ_BLOCKED_AMONG,
    READ_BLOCKERS_AMONG,
    READ_ENGINE_STANDING,
    READ_HAS_ROOMS,
    NOTICES,
    ENGINE_LIFECYCLE,
    tokens.workerConfig,
  ];
  type Injected = [
    Kysely<Database>,
    WithPersonalScope,
    FenceOwnAccount,
    FencePersonalRecording,
    ReadPublicPeople,
    ReadFriendAccounts,
    ReadBlockedAmong,
    ReadBlockersAmong,
    ReadEngineStanding,
    ReadHasRooms,
    Notices,
    EngineLifecycle,
    WorkerConfig,
  ];
  const depsOf = (
    ...[
      db,
      withScope,
      fenceOwn,
      fenceRecording,
      readPeople,
      readFriends,
      readBlocked,
      readBlockers,
      readEngineStanding,
      readHasRooms,
      notices,
      lifecycle,
      config,
    ]: Injected
  ): LifecycleDeps => ({
    db,
    withScope,
    fenceOwn,
    fenceRecording,
    readPeople,
    readFriends,
    readBlocked,
    readBlockers,
    readEngineStanding,
    readHasRooms,
    notices,
    lifecycle,
    rules: () => lifecycleRulesOf(config),
  });
  return [
    {
      provide: RUN_NIGHTLY,
      inject: [...inject.slice(0, 1), tokens.boss, RUN_MATCH, tokens.workerConfig],
      useFactory: (db: Kysely<Database>, boss: PgBoss, match: Match, config: WorkerConfig) =>
        nightly({ db, boss, match, writing: config.reasoning.roomEnabled, rules: () => lifecycleRulesOf(config) }),
    },
    {
      provide: RUN_WRITE_ROOM,
      inject: [...inject, CATALOGUE, WRITE_ENGINE_ROOM],
      useFactory: (...args: [...Injected, Catalogue, WriteEngineRoom]) => {
        const [catalogue, write] = args.slice(13) as [Catalogue, WriteEngineRoom];
        return writeRoom({ ...depsOf(...(args.slice(0, 13) as Injected)), catalogue, writeRoom: write });
      },
    },
    {
      provide: RUN_SETTLE,
      inject: [...inject, ENGINE_ROOMS],
      useFactory: (...args: [...Injected, EngineRooms]) =>
        settle({ ...depsOf(...(args.slice(0, 13) as Injected)), rooms: args[13] }),
    },
    {
      provide: RUN_FORCE_ROOM,
      inject: [tokens.database, tokens.boss, RUN_MATCH, tokens.workerConfig],
      useFactory: (db: Kysely<Database>, boss: PgBoss, match: Match, config: WorkerConfig) =>
        forceRoom({ db, boss, match, writing: config.reasoning.roomEnabled }),
    },
  ];
}
