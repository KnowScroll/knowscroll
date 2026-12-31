import type { Kysely } from 'kysely';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { readerOn } from '../../../infrastructure/postgres/personal-scope.js';
import type { AccessPeople } from '../application/ports.js';
import { makeGrantAdmin, type GrantAdmin } from '../application/grant-admin.js';
import { makeReadAccess, type ReadAccess } from '../application/read-access.js';
import { makeAccessReport } from '../application/report.js';
import { makeSaveAccess } from '../application/save-access.js';
import { standings } from '../application/sights.js';
import { ACCESS_PEOPLE, READ_ACCESS, READ_STANDING, SAVE_ACCESS, type ReadStanding } from '../public.js';
import { makeInAccessTransaction } from './postgres-access.js';
import { readAccessState } from './postgres-state.js';

/** The answer for one account, read from the tables now. */
export function standingReaderFor(db: Kysely<Database>): ReadStanding {
  return async (accountId, on) => standings(await readAccessState(readerOn(db, on), accountId))(accountId);
}

/** Looking at a save and making it, for the panel and for the command on the server. */
export function saveAccessFor(db: Kysely<Database>, logEvent: LogEvent) {
  return makeSaveAccess({ inTransaction: makeInAccessTransaction(db), logEvent, now: () => new Date() });
}

export function readAccessFor(db: Kysely<Database>, people: AccessPeople): ReadAccess {
  return makeReadAccess({ inTransaction: makeInAccessTransaction(db), people });
}

/** The two commands on the server. */
export function grantAdminFor(db: Kysely<Database>, logEvent: LogEvent): GrantAdmin {
  return makeGrantAdmin(saveAccessFor(db, logEvent));
}

export function accessReportFor(db: Kysely<Database>) {
  return makeAccessReport({ inTransaction: makeInAccessTransaction(db), now: () => new Date() });
}

/** Nest wiring of feature control for the API. The composition root binds `ACCESS_PEOPLE`. */
export function accessProviders(tokens: { readonly database: symbol; readonly logEvent: symbol }) {
  return [
    { provide: READ_STANDING, inject: [tokens.database], useFactory: standingReaderFor },
    { provide: SAVE_ACCESS, inject: [tokens.database, tokens.logEvent], useFactory: saveAccessFor },
    { provide: READ_ACCESS, inject: [tokens.database, ACCESS_PEOPLE], useFactory: readAccessFor },
  ];
}
