import { randomUUID } from 'node:crypto';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { AccessPeople } from '@knowscroll/backend/modules/access';
import {
  accessReportFor,
  grantAdminFor,
  readAccessFor,
  saveAccessFor,
  standingReaderFor,
} from '@knowscroll/backend/modules/access/nest-providers';
import type { AccessChange, AccessPerson } from '@knowscroll/contracts';
import type { Kysely } from 'kysely';

const silent = () => undefined;

/** People of a test: the first letters of the account stand for a handle. */
const people: AccessPeople = {
  describe: (_admin, accountIds) => Promise.resolve(new Map(accountIds.map((id) => [id, personOf(id)]))),
  find: (_admin, who) => Promise.resolve(who === '' ? undefined : personOf(who)),
};
export const personOf = (accountId: string): AccessPerson => ({
  accountId,
  profile: { name: `Person ${accountId.slice(0, 8)}`, handle: accountId.slice(0, 8) },
  maskedAddress: null,
});

/** Feature control over a test database, with the shortest way to say who saves what. */
export function accessCases(db: Kysely<Database>) {
  const access = saveAccessFor(db, silent);
  const revision = async () =>
    (await db.selectFrom('access.head').select('revision').executeTakeFirstOrThrow()).revision;
  return {
    ...access,
    revision,
    read: readAccessFor(db, people),
    report: accessReportFor(db),
    standing: (accountId: string) => standingReaderFor(db)(accountId, { pool: true }),
    grantAdmin: (accountId: string) => grantAdminFor(db, silent)(accountId, 'cli:test'),
    /** An admin saves what they see now. */
    change: async (accountId: string, ...changes: AccessChange[]) =>
      access.save({ kind: 'admin', accountId, seenRevision: await revision() }, { kind: 'changes', changes }),
    putBack: async (accountId: string, saved: number) =>
      access.save({ kind: 'admin', accountId, seenRevision: await revision() }, { kind: 'put_back', revision: saved }),
  };
}

/** Fills every store of feature control that names this account: an admin who makes a group and joins it. */
export async function seedAccess(db: Kysely<Database>, accountId: string): Promise<void> {
  const access = accessCases(db);
  await access.grantAdmin(accountId);
  const groupId = randomUUID();
  const saved = await access.change(
    accountId,
    { thing: 'group', groupId, to: groupId.slice(0, 8) },
    { thing: 'member', groupId, accountId, to: true },
  );
  if (saved.status !== 'saved') throw new Error(`feature control was not seeded: ${saved.status}`);
}
