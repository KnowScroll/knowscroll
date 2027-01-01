import { randomUUID } from 'node:crypto';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { READ_OWN_STANDING, type AccessPeople, type ReadStanding } from '@knowscroll/backend/modules/access';
import {
  accessReportFor,
  announceNothing,
  grantAdminFor,
  ownStandingReader,
  readAccessFor,
  saveAccessFor,
  standingReaderFor,
} from '@knowscroll/backend/modules/access/nest-providers';
import { gatedReelProviders } from '@knowscroll/backend/modules/content/nest-providers';
import type { AccessChange, AccessPerson, FeatureName } from '@knowscroll/contracts';
import type { Kysely, KyselyPlugin } from 'kysely';
import { seedPerson } from './fixtures.js';

/** What a person may use, read from the tables, for the providers a test builds, with the reads that leave Reels out for somebody without them. */
export function standingValues(
  db: Kysely<Database>,
  readStanding: ReadStanding = standingReaderFor(db),
): [symbol, unknown][] {
  const readOwnStanding = ownStandingReader(readStanding);
  return [
    [READ_OWN_STANDING, readOwnStanding],
    ...gatedReelProviders().map((read): [symbol, unknown] => [read.provide, read.useFactory(readOwnStanding)]),
  ];
}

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
  const access = saveAccessFor(db, silent, announceNothing);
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

/** An admin leaves these features to these people, and to nobody else but themselves. */
export async function giveOnlyTo(
  db: Kysely<Database>,
  features: readonly FeatureName[],
  people: readonly { readonly accountId: string }[],
): Promise<void> {
  const access = accessCases(db);
  const { accountId: admin } = await seedPerson(db);
  await access.grantAdmin(admin);
  const groupId = randomUUID();
  const saved = await access.change(
    admin,
    { thing: 'group', groupId, to: groupId.slice(0, 8) },
    ...people.map(({ accountId }) => ({ thing: 'member' as const, groupId, accountId, to: true })),
    ...features.flatMap((feature) => [
      { thing: 'feature_group' as const, feature, groupId, to: true },
      { thing: 'feature_everybody' as const, feature, to: false },
    ]),
  );
  if (saved.status !== 'saved') throw new Error(`the features were not given: ${JSON.stringify(saved)}`);
}

/** The same features, for everybody again. */
export async function giveToEverybody(db: Kysely<Database>, features: readonly FeatureName[]): Promise<void> {
  const access = accessCases(db);
  const { accountId: admin } = await seedPerson(db);
  await access.grantAdmin(admin);
  const saved = await access.change(
    admin,
    ...features.map((feature) => ({ thing: 'feature_everybody' as const, feature, to: true })),
  );
  if (saved.status !== 'saved') throw new Error(`the features were not given back: ${JSON.stringify(saved)}`);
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

/** The same database, with a count of the questions about feature control that are asked through it. */
export function countingAccessReads(db: Kysely<Database>) {
  const asked = { count: 0 };
  const counting: KyselyPlugin = {
    transformQuery({ node }) {
      if (JSON.stringify(node).includes('access.')) asked.count += 1;
      return node;
    },
    transformResult: ({ result }) => Promise.resolve(result),
  };
  return { db: db.withPlugin(counting), asked };
}
