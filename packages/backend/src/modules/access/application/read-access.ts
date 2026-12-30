import {
  FEATURE_NAMES,
  GroupIdSchema,
  MadeGroupIdSchema,
  type AccessHistory,
  type AccessHistoryEntry,
  type AccessHistoryItem,
  type AccessOverview,
  type AccessPerson,
  type FoundAccessPerson,
  type GroupPeople,
  type ReadGroupPeople,
} from '@knowscroll/contracts';
import type { PersonalAuthority } from '../../identity/public.js';
import type { ChangedItem } from '../domain/changes.js';
import { ADMIN, groupsByAccount, settingOf } from '../domain/state.js';
import type { AccessPeople, InAccessTransaction, SavedChange } from './ports.js';
import { peopleWith, removedFeatures } from './sights.js';

/** What the panel reads. Every call is by somebody the caller has already checked to be an admin. */
export interface ReadAccess {
  overview(): Promise<AccessOverview>;
  groupPeople(admin: PersonalAuthority, query: ReadGroupPeople): Promise<GroupPeople | undefined>;
  find(admin: PersonalAuthority, who: string): Promise<FoundAccessPerson>;
  history(
    admin: PersonalAuthority,
    query: { readonly before: number | null; readonly limit: number },
  ): Promise<AccessHistory>;
  /** Saved changes with the people in them named. */
  named(admin: PersonalAuthority, changes: readonly SavedChange[]): Promise<AccessHistoryEntry[]>;
}

export function makeReadAccess(deps: {
  readonly inTransaction: InAccessTransaction;
  readonly people: AccessPeople;
}): ReadAccess {
  const readState = () => deps.inTransaction('look', (tx) => tx.state());

  const named: ReadAccess['named'] = async (admin, changes) => {
    const people = await deps.people.describe(admin, [...new Set(changes.flatMap(accountsIn))]);
    const person = (accountId: string | null): AccessPerson | null =>
      accountId === null ? null : (people.get(accountId) ?? null);
    return changes.map(({ revision, savedAt, actor, putsBack, items }) => ({
      revision,
      savedAt: savedAt.toISOString(),
      by: actor.kind === 'server' ? actor : { kind: actor.kind, person: person(actor.accountId) },
      putsBack,
      items: items.map((item): AccessHistoryItem => {
        if (item.thing !== 'member') return item;
        const { accountId, ...rest } = item;
        return { ...rest, person: person(accountId) };
      }),
    }));
  };

  return {
    async overview() {
      const { state, people } = await deps.inTransaction('look', async (tx) => ({
        state: await tx.state(),
        people: await tx.countPeople(),
      }));
      const counts = peopleWith(state, people);
      return {
        revision: state.revision,
        people,
        features: FEATURE_NAMES.map((feature) => {
          const { everybody, groups, others, mark, since } = settingOf(state, feature);
          const groupIds = [...groups].map((groupId) => MadeGroupIdSchema.parse(groupId));
          return {
            feature,
            everybody,
            groupIds,
            others,
            mark,
            since: since?.toISOString() ?? null,
            people: counts[feature],
          };
        }),
        groups: [...state.groups]
          .sort(([one, a], [other, b]) =>
            one === ADMIN ? -1 : other === ADMIN ? 1 : a.name.localeCompare(b.name) || (one < other ? -1 : 1),
          )
          .map(([groupId, { name, members }]) => ({
            groupId: GroupIdSchema.parse(groupId),
            name,
            people: members.size,
          })),
        removed: removedFeatures(state),
      };
    },

    async groupPeople(admin, { groupId, words, after, limit }) {
      const state = await readState();
      const group = state.groups.get(groupId);
      if (group === undefined) return undefined;
      const described = await deps.people.describe(admin, [...group.members.keys()]);
      const groups = groupsByAccount(state);
      const looked = words.trim().toLowerCase();
      const matching = [...group.members]
        .flatMap(([accountId, added]) => {
          const person = described.get(accountId);
          return person !== undefined && matches(person, looked)
            ? [{ person, addedAt: added.toISOString(), accountId }]
            : [];
        })
        .sort(newestFirst);
      const rest = after === null ? matching : matching.filter((one) => newestFirst(after, one) < 0);
      const page = rest.slice(0, limit);
      const last = page.at(-1);
      return {
        revision: state.revision,
        total: matching.length,
        people: page.map(({ person, addedAt, accountId }) => ({
          person,
          addedAt,
          otherGroupIds: (groups.get(accountId) ?? [])
            .filter((other) => other !== groupId)
            .map((other) => GroupIdSchema.parse(other)),
        })),
        next: last === undefined || rest.length <= limit ? null : { addedAt: last.addedAt, accountId: last.accountId },
      };
    },

    async find(admin, who) {
      const person = await deps.people.find(admin, who);
      if (person === undefined) return { status: 'nobody' };
      const groups = groupsByAccount(await readState()).get(person.accountId) ?? [];
      return { status: 'found', person, groupIds: groups.map((groupId) => GroupIdSchema.parse(groupId)) };
    },

    async history(admin, { before, limit }) {
      const changes = await deps.inTransaction('look', (tx) =>
        tx.changes({ ...(before === null ? {} : { before }), limit: limit + 1 }),
      );
      const page = changes.slice(0, limit);
      return {
        entries: await named(admin, page),
        next: changes.length > limit ? (page.at(-1)?.revision ?? null) : null,
      };
    },

    named,
  };
}

interface Place {
  readonly addedAt: string;
  readonly accountId: string;
}
const newestFirst = (one: Place, other: Place): number =>
  one.addedAt === other.addedAt
    ? one.accountId < other.accountId
      ? -1
      : Number(one.accountId > other.accountId)
    : one.addedAt > other.addedAt
      ? -1
      : 1;

const matches = ({ profile, maskedAddress }: AccessPerson, words: string): boolean =>
  words === '' ||
  [profile?.name, profile === null ? undefined : `@${profile.handle}`, maskedAddress].some(
    (text) => typeof text === 'string' && text.toLowerCase().includes(words),
  );

const accountsIn = ({ actor, items }: SavedChange): readonly string[] =>
  [
    actor.kind === 'admin' ? actor.accountId : null,
    ...items.map((item: ChangedItem) => (item.thing === 'member' ? item.accountId : null)),
  ].filter((accountId) => accountId !== null);
