import type { Kysely } from 'kysely';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { readerOn, transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { AccessPeople } from '../application/ports.js';
import { makeGrantAdmin, type GrantAdmin } from '../application/grant-admin.js';
import { makeReadAccess, type ReadAccess } from '../application/read-access.js';
import { makeAccessReport } from '../application/report.js';
import { makeSaveAccess } from '../application/save-access.js';
import {
  standings,
  type ReadOwnStanding,
  type ReadStanding,
  type ReadStandings,
  type Standing,
} from '../application/sights.js';
import { makeStandingCache, type StandingCache } from '../application/standing-cache.js';
import {
  ACCESS_PEOPLE,
  FORGET_STANDINGS,
  READ_ACCESS,
  READ_OWN_STANDING,
  READ_STANDING,
  READ_STANDINGS,
  READ_STANDING_NOW,
  SAVE_ACCESS,
} from '../public.js';
import { announceNothing, makeInAccessTransaction, type AnnounceGained } from './postgres-access.js';
import { readAccessRevision, readAccessState } from './postgres-state.js';

/** The answer for one account, read from the tables now. */
export function standingReaderFor(db: Kysely<Database>): ReadStanding {
  return async (accountId, on) => standings(await readAccessState(readerOn(db, on), accountId))(accountId);
}

/**
 * The answer for the person whose scope it is, asked once in a transaction however many reads need it. A job acts as `system`, so it
 * finds the account of the universe first.
 */
export function ownStandingReader(readStanding: ReadStanding): ReadOwnStanding {
  const answers = new WeakMap<object, Promise<Standing>>();
  const read: ReadOwnStanding = async (scope) => {
    const { actor, universeId } = scope.authority;
    if (actor.kind === 'account') return readStanding(actor.accountId, { scope });
    const universe = await transactionOf(scope)
      .selectFrom('identity.universes')
      .select('account_id')
      .where('id', '=', universeId)
      .executeTakeFirstOrThrow();
    return readStanding(universe.account_id, { scope });
  };
  return (scope) => {
    const transaction = transactionOf(scope);
    const answer = answers.get(transaction) ?? read(scope);
    answers.set(transaction, answer);
    return answer;
  };
}

export function standingsReaderFor(db: Kysely<Database>): ReadStandings {
  return async () => standings(await readAccessState(db));
}

/** The answers one API process keeps for some seconds. */
export function standingCacheFor(db: Kysely<Database>): StandingCache {
  return makeStandingCache({
    readState: () => readAccessState(db),
    readRevision: () => readAccessRevision(db),
    readOne: standingReaderFor(db),
    now: () => performance.now(),
  });
}

/** Looking at a save and making it, for the panel and for the command on the server. */
export function saveAccessFor(db: Kysely<Database>, logEvent: LogEvent, announceGained: AnnounceGained) {
  return makeSaveAccess({
    inTransaction: makeInAccessTransaction(db, announceGained),
    logEvent,
    now: () => new Date(),
  });
}

export function readAccessFor(db: Kysely<Database>, people: AccessPeople): ReadAccess {
  return makeReadAccess({ inTransaction: makeInAccessTransaction(db, announceNothing), people });
}

/** The two commands on the server. */
export function grantAdminFor(db: Kysely<Database>, logEvent: LogEvent): GrantAdmin {
  return makeGrantAdmin(saveAccessFor(db, logEvent, announceNothing));
}

export function accessReportFor(db: Kysely<Database>) {
  return makeAccessReport({ inTransaction: makeInAccessTransaction(db, announceNothing), now: () => new Date() });
}

export { announceNothing, type AnnounceGained } from './postgres-access.js';
/** `AnnounceGained`. */
export const ANNOUNCE_GAINED = Symbol('access.announceGained');
const STANDING_CACHE = Symbol('access.standingCache');

/** Nest wiring of feature control for the API. The composition root binds `ACCESS_PEOPLE` and `ANNOUNCE_GAINED`. */
export function accessProviders(tokens: { readonly database: symbol; readonly logEvent: symbol }) {
  return [
    { provide: STANDING_CACHE, inject: [tokens.database], useFactory: standingCacheFor },
    { provide: READ_STANDING, inject: [STANDING_CACHE], useFactory: (cache: StandingCache) => cache.read },
    { provide: READ_STANDING_NOW, inject: [tokens.database], useFactory: standingReaderFor },
    { provide: READ_OWN_STANDING, inject: [READ_STANDING], useFactory: ownStandingReader },
    { provide: FORGET_STANDINGS, inject: [STANDING_CACHE], useFactory: (cache: StandingCache) => () => cache.forget() },
    { provide: SAVE_ACCESS, inject: [tokens.database, tokens.logEvent, ANNOUNCE_GAINED], useFactory: saveAccessFor },
    { provide: READ_ACCESS, inject: [tokens.database, ACCESS_PEOPLE], useFactory: readAccessFor },
  ];
}

/** The answers for the worker's jobs, read from the tables each time. */
export function accessReadProviders(tokens: { readonly database: symbol }) {
  return [
    { provide: READ_STANDING, inject: [tokens.database], useFactory: standingReaderFor },
    { provide: READ_OWN_STANDING, inject: [READ_STANDING], useFactory: ownStandingReader },
    { provide: READ_STANDINGS, inject: [tokens.database], useFactory: standingsReaderFor },
  ];
}
