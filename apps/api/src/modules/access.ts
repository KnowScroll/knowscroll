import type { Provider } from '@nestjs/common';
import type { AccessPerson } from '@knowscroll/contracts';
import { ACCESS_PEOPLE, type AccessPeople } from '@knowscroll/backend/modules/access';
import {
  ANNOUNCE_GAINED,
  accessProviders,
  type AnnounceGained,
} from '@knowscroll/backend/modules/access/nest-providers';
import { makeEnqueueInTransaction } from '@knowscroll/backend/infrastructure/jobs';
import { buildWaitingMapsQueue } from '@knowscroll/backend/modules/geography';
import {
  FIND_ACCOUNT_BY_ADDRESS,
  READ_MASKED_ADDRESSES,
  type FindAccountByAddress,
  type PersonalAuthority,
  type ReadMaskedAddresses,
  type WithPersonalScope,
} from '@knowscroll/backend/modules/identity';
import { READ_PUBLIC_PEOPLE, type PublicPerson, type ReadPublicPeople } from '@knowscroll/backend/modules/social';
import { DATABASE, LOG_EVENT, PG_BOSS, WITH_PERSONAL_SCOPE } from '../tokens.js';

/** The people of the panel: names and handles from Social, masked addresses from Identity. */
export function accessPeople(ports: {
  readonly withPersonalScope: WithPersonalScope;
  readonly readPublicPeople: ReadPublicPeople;
  readonly readMaskedAddresses: ReadMaskedAddresses;
  readonly findAccountByAddress: FindAccountByAddress;
}): AccessPeople {
  const profiles = async (
    admin: PersonalAuthority,
    query: Parameters<ReadPublicPeople>[1],
  ): Promise<readonly PublicPerson[]> => {
    const read = await ports.withPersonalScope(admin, (scope) => ports.readPublicPeople(scope, query));
    if (read.kind !== 'entered') throw new Error(`the admin's own scope was refused: ${read.refusal.kind}`);
    return read.value;
  };
  const describe: AccessPeople['describe'] = async (admin, accountIds) => {
    if (accountIds.length === 0) return new Map();
    const claimed = new Map(
      (await profiles(admin, { accountIds })).map(({ accountId, person }) => [
        accountId,
        { name: person.displayName, handle: person.handle },
      ]),
    );
    const addresses = await ports.readMaskedAddresses(accountIds);
    return new Map(
      accountIds.flatMap((accountId): [string, AccessPerson][] => {
        const [profile, maskedAddress] = [claimed.get(accountId) ?? null, addresses.get(accountId) ?? null];
        return profile === null && maskedAddress === null ? [] : [[accountId, { accountId, profile, maskedAddress }]];
      }),
    );
  };
  return {
    describe,
    async find(admin, who) {
      const accountId = who.replace(/^@/, '').includes('@')
        ? await ports.findAccountByAddress(who)
        : (await profiles(admin, { handles: [who.replace(/^@/, '').toLowerCase()] }))[0]?.accountId;
      return accountId === undefined ? undefined : (await describe(admin, [accountId])).get(accountId);
    },
  };
}

type Boss = Parameters<typeof makeEnqueueInTransaction>[0];

/** What people missed without the Universe is built as soon as they have it: their map, from the reading that was kept. */
export const announceGained =
  (enqueue: ReturnType<typeof makeEnqueueInTransaction>): AnnounceGained =>
  async (trx, gained) => {
    if (gained.includes('universe')) await enqueue(trx, buildWaitingMapsQueue, { v: 1 });
  };

/** Feature control for the API (D-522). It keeps the answers for some seconds, so a request asks the database nothing. */
export const accessWiring: Provider[] = [
  {
    provide: ACCESS_PEOPLE,
    inject: [WITH_PERSONAL_SCOPE, READ_PUBLIC_PEOPLE, READ_MASKED_ADDRESSES, FIND_ACCOUNT_BY_ADDRESS],
    useFactory: (
      withPersonalScope: WithPersonalScope,
      readPublicPeople: ReadPublicPeople,
      readMaskedAddresses: ReadMaskedAddresses,
      findAccountByAddress: FindAccountByAddress,
    ): AccessPeople => accessPeople({ withPersonalScope, readPublicPeople, readMaskedAddresses, findAccountByAddress }),
  },
  {
    provide: ANNOUNCE_GAINED,
    inject: [PG_BOSS],
    useFactory: (boss: Boss) => announceGained(makeEnqueueInTransaction(boss)),
  },
  ...accessProviders({ database: DATABASE, logEvent: LOG_EVENT }),
];
