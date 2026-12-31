import {
  AccessHistoryEntrySchema,
  AccessOverviewSchema,
  type AccessHistoryEntry,
  type AccessHistoryItem,
  type AccessOverview,
  type AccessPerson,
} from '@knowscroll/contracts';

/** Authored examples in the contract's own shapes, for the tests of the panel. They are records of no system. */

const uuid = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const TESTERS = uuid(501);
export const FRIENDS = uuid(502);
export const ME = uuid(1);

export const person = (n: number, name: string): AccessPerson => ({
  accountId: uuid(n),
  profile: { name, handle: name.toLowerCase() },
  maskedAddress: `${name.charAt(0).toLowerCase()}•••@fixture.test`,
});
export const me = person(1, 'Mina');
export const asha = person(2, 'Asha');
export const ravi = person(3, 'Ravi');

const feature = (
  part: Pick<AccessOverview['features'][number], 'feature'> & Partial<AccessOverview['features'][number]>,
) => ({
  everybody: false,
  groupIds: [],
  others: 'hidden' as const,
  mark: 'undecided' as const,
  since: null,
  people: 1,
  ...part,
});

/** Talk goes to the Testers, the Universe to everybody, the rest to admins only. */
export function overviewOf(part: Partial<AccessOverview> = {}): AccessOverview {
  return AccessOverviewSchema.parse({
    revision: 7,
    people: 40,
    features: [
      feature({ feature: 'reels' }),
      feature({ feature: 'universe', everybody: true, people: 40 }),
      feature({ feature: 'talk', groupIds: [TESTERS], others: 'coming', people: 3 }),
      feature({ feature: 'threads' }),
      feature({ feature: 'rooms' }),
    ],
    groups: [
      { groupId: 'admin', name: 'admin', people: 1 },
      { groupId: FRIENDS, name: 'Friends', people: 0 },
      { groupId: TESTERS, name: 'Testers', people: 2 },
    ],
    removed: [],
    ...part,
  });
}

export const withFeature = (
  overview: AccessOverview,
  name: AccessOverview['features'][number]['feature'],
  part: Partial<AccessOverview['features'][number]>,
): AccessOverview => ({
  ...overview,
  features: overview.features.map((one) => (one.feature === name ? { ...one, ...part } : one)),
});

export const entryOf = (
  revision: number,
  items: readonly AccessHistoryItem[],
  part: Partial<AccessHistoryEntry> = {},
): AccessHistoryEntry =>
  AccessHistoryEntrySchema.parse({
    revision,
    savedAt: '2026-12-18T21:04:00.000Z',
    by: { kind: 'admin', person: ravi },
    putsBack: null,
    items,
    ...part,
  });
