import type { Kysely } from 'kysely';
import type { PgBoss } from 'pg-boss';
import type { WorkerConfig } from '../../../infrastructure/config/index.js';
import { makeEnqueueInTransaction } from '../../../infrastructure/jobs/index.js';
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
import { READ_ENGINE_STANDING, type ReadEngineStanding } from '../../rooms/public.js';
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
import { makeMatch } from '../application/match.js';
import { makeOptInUseCases } from '../application/opt-in.js';
import type { MatchPorts, MatchRules, OptInPorts, RefreshPorts, SweepPorts } from '../application/ports.js';
import { makeRefreshInputs, makeSweepInputs } from '../application/refresh-inputs.js';
import { MATCHMAKER_OPT_IN, REFRESH_MATCHMAKER_INPUTS, RUN_MATCH, SWEEP_MATCHMAKER_INPUTS } from '../public.js';
import { matchmakerStore, poolStore } from './postgres-store.js';
import { sweepInputsStore } from './sweep-store.js';

/** What the opt-in use cases need from the rest of the system, chosen by the composition root. */
export interface OptInDeps {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly readPeople: ReadPublicPeople;
  readonly now?: () => Date;
}

export function optInUseCases(deps: OptInDeps) {
  const ports: OptInPorts = {
    withScope: deps.withScope,
    fenceOwn: deps.fenceOwn,
    readPeople: deps.readPeople,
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
  readonly catalogue: Catalogue;
  readonly rules: () => MatchRules;
  readonly now?: () => Date;
}

export function nightlyMatch(deps: MatchDeps) {
  const { db, now, ...rest } = deps;
  const ports: MatchPorts = { ...rest, store: matchmakerStore, pool: poolStore(db), now: now ?? (() => new Date()) };
  return makeMatch(ports);
}

/** The API's opt-in use cases. */
export function matchmakerApiProviders(tokens: { readonly withPersonalScope: symbol }) {
  return [
    {
      provide: MATCHMAKER_OPT_IN,
      inject: [tokens.withPersonalScope, FENCE_OWN_ACCOUNT, READ_PUBLIC_PEOPLE],
      useFactory: (withScope: WithPersonalScope, fenceOwn: FenceOwnAccount, readPeople: ReadPublicPeople) =>
        optInUseCases({ withScope, fenceOwn, readPeople }),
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
      inject: [tokens.withPersonalScope, FENCE_OWN_ACCOUNT, FENCE_PERSONAL_RECORDING, READ_GEOGRAPHY_SCENE_INPUT],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        fenceRecording: FencePersonalRecording,
        readGeography: ReadGeographySceneInput,
      ) => refreshInputs({ withScope, fenceOwn, fenceRecording, readGeography }),
    },
    {
      provide: SWEEP_MATCHMAKER_INPUTS,
      inject: [tokens.database, tokens.boss],
      useFactory: (db: Kysely<Database>, boss: PgBoss) => sweepInputs({ db, boss }),
    },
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
          catalogue,
          rules: () => config.matchmaker,
        }),
    },
  ];
}
