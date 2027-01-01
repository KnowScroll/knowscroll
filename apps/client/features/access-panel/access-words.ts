import {
  ADMIN_GROUP_ID,
  FEATURE_NAMES,
  type AccessHistoryEntry,
  type AccessHistoryItem,
  type AccessImpact,
  type AccessOverview,
  type AccessPerson,
  type AccessRefusal,
  type FeatureMark,
  type FeatureName,
  type WithoutFeature,
} from '@knowscroll/contracts';
import { nameOfGroup, type AccessDraft, type AccessView } from './access-edit';

/** Every sentence of the panel that is put together from an answer. Pure. */

export const featureName: Readonly<Record<FeatureName, string>> = {
  reels: 'Reels',
  universe: 'Universe',
  talk: 'Talk',
  threads: 'Threads',
  rooms: 'Rooms',
};
/** The order of the panel; a name that the code no longer has comes last. */
const placeOf = (feature: string): number => {
  const at = FEATURE_NAMES.findIndex((name) => name === feature);
  return at === -1 ? FEATURE_NAMES.length : at;
};
/** A stored name can be one that the code no longer has. */
const storedName = (feature: string): string =>
  FEATURE_NAMES.some((name) => name === feature) ? featureName[feature as FeatureName] : feature;

export const many = (count: number): string => (count === 1 ? '1 person' : `${String(count)} people`);

/** `Asha`, `Asha and Ravi`, `Asha, Ravi and Mina`. */
const listed = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
/** Many people are not all named: `Asha, Ravi, Mina and 9 others`. */
const listedPeople = (names: readonly string[]): string =>
  listed(names.length > 4 ? [...names.slice(0, 3), `${String(names.length - 3)} others`] : names);

export const personName = (person: AccessPerson | null): string =>
  person === null ? 'a deleted account' : (person.profile?.name ?? person.maskedAddress ?? 'an account without a name');
/** The line under a name: the handle, or why there is none. */
export const personLine = (person: AccessPerson): string =>
  person.profile === null ? 'No profile yet' : `@${person.profile.handle}`;

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
const othersWords = (feature: string, others: WithoutFeature): string =>
  `Without ${storedName(feature)}: ${others === 'coming' ? 'a coming page' : 'nothing shown'}`;
function markWords(feature: string, mark: FeatureMark): string {
  const name = storedName(feature);
  switch (mark) {
    case 'undecided':
      return `${name}: switch not decided`;
    case 'remove':
      return `The ${name} switch can leave the code`;
    case 'keep':
      return `The ${name} switch stays in the code`;
  }
}

/** What the server's numbers do not say, because they only count who gains and who loses a part. */
interface Consequences {
  readonly admins: readonly { readonly person: AccessPerson; readonly to: boolean }[];
  /** The groups that go. */
  readonly deleted: readonly string[];
  /** The parts that not everybody has any more. */
  readonly takenBack: readonly string[];
}

const NOBODY = 'Nobody sees a difference.';

/** Who becomes or stops being an admin, all by name, and the groups that go with people in them. */
function groupConsequences({ admins, deleted }: Consequences, saved: AccessOverview, ownId: string): readonly string[] {
  const names = (to: boolean) =>
    admins.filter((one) => one.to === to && one.person.accountId !== ownId).map(({ person }) => personName(person));
  const [come, go] = [names(true), names(false)];
  return [
    ...(admins.some(({ person, to }) => !to && person.accountId === ownId)
      ? ['You stop being an admin: after Save you cannot come back in.']
      : []),
    ...(come.length === 0
      ? []
      : [`${capital(listed(come))} ${come.length === 1 ? 'becomes an admin' : 'become admins'}.`]),
    ...(go.length === 0
      ? []
      : [`${capital(listed(go))} ${go.length === 1 ? 'stops being an admin' : 'stop being admins'}.`]),
    ...saved.groups.flatMap(({ groupId, name, people }) =>
      deleted.includes(groupId) && people > 0 ? [`The group ${name} goes, with ${many(people)} in it.`] : [],
    ),
  ];
}

/** The server forgets a mark when not everybody has the part any more. */
const forgottenMark = ({ takenBack }: Consequences, saved: AccessOverview, feature: FeatureName): readonly string[] =>
  takenBack.includes(feature) && saved.features.some((one) => one.feature === feature && one.mark !== 'undecided')
    ? [`${markWords(feature, 'undecided')}.`]
    : [];

function consequencesOfDraft({ changes, people }: AccessDraft): Consequences {
  return {
    admins: changes.flatMap((change) => {
      const known = change.thing === 'member' && change.groupId === ADMIN_GROUP_ID && people[change.accountId];
      return known ? [{ person: known.person, to: change.to }] : [];
    }),
    deleted: changes.flatMap((change) => (change.thing === 'group' && change.to === null ? [change.groupId] : [])),
    takenBack: changes.flatMap((change) =>
      change.thing === 'feature_everybody' && !change.to ? [change.feature] : [],
    ),
  };
}

/** What a save would do: admins and groups, who gains and who loses as the server counted, what the rest see and the marks. */
export function draftWords(draft: AccessDraft, impact: AccessImpact, saved: AccessOverview, ownId: string): string {
  const consequences = consequencesOfDraft(draft);
  const parts = FEATURE_NAMES.flatMap((feature) => {
    const own = draft.changes.flatMap((change) =>
      change.thing === 'feature_others' && change.feature === feature
        ? [`${othersWords(feature, change.to)}.`]
        : change.thing === 'feature_mark' && change.feature === feature
          ? [`${markWords(feature, change.to)}.`]
          : [],
    );
    return [...impactWords(impact, feature), ...forgottenMark(consequences, saved, feature), ...own];
  });
  return [...groupConsequences(consequences, saved, ownId), ...parts].join(' ') || NOBODY;
}

function impactWords(impact: AccessImpact, feature: FeatureName): readonly string[] {
  const { gain, lose } = impact.find((one) => one.feature === feature) ?? { gain: 0, lose: 0 };
  return [
    ...(gain > 0 ? [`${many(gain)} will see ${featureName[feature]}.`] : []),
    ...(lose > 0 ? [`${many(lose)} will lose ${featureName[feature]}.`] : []),
  ];
}

/** `newer`: what was saved after the entry, newest first. Who already is as they were before the entry is not named. */
function consequencesOfPutBack(entry: AccessHistoryEntry, newer: readonly AccessHistoryEntry[]): Consequences {
  const isAdminNow = (accountId: string): boolean | undefined =>
    [...newer, entry]
      .flatMap(({ items }) => items)
      .flatMap((item) =>
        item.thing === 'member' && item.groupId === ADMIN_GROUP_ID && item.person?.accountId === accountId
          ? [item.after]
          : [],
      )[0];
  return {
    admins: entry.items.flatMap((item) =>
      item.thing === 'member' &&
      item.groupId === ADMIN_GROUP_ID &&
      item.person !== null &&
      isAdminNow(item.person.accountId) !== item.before
        ? [{ person: item.person, to: item.before }]
        : [],
    ),
    deleted: entry.items.flatMap((item) => (item.thing === 'group' && item.before === null ? [item.groupId] : [])),
    takenBack: entry.items.flatMap((item) =>
      item.thing === 'feature_everybody' && !item.before ? [item.feature] : [],
    ),
  };
}

export interface PutBack {
  readonly entry: AccessHistoryEntry;
  /** What was saved after it, newest first, as far as it was read. */
  readonly newer: readonly AccessHistoryEntry[];
}

/** Put back: which change is undone, what that does, and the later changes of the same things that go with it. */
export function putBackWords(
  { entry, newer }: PutBack,
  impact: AccessImpact,
  laterChanges: readonly number[],
  saved: AccessOverview,
  ownId: string,
): string {
  const consequences = consequencesOfPutBack(entry, newer);
  const effects = [
    ...groupConsequences(consequences, saved, ownId),
    ...FEATURE_NAMES.flatMap((feature) => [
      ...impactWords(impact, feature),
      ...forgottenMark(consequences, saved, feature),
    ]),
  ];
  const later = laterChanges.map((revision) => {
    const one = newer.find((read) => read.revision === revision);
    return one === undefined ? `change ${String(revision)}` : changeWords(one);
  });
  return [
    `Will be undone: ${changeWords(entry)}.`,
    effects.join(' ') || NOBODY,
    ...(later.length === 0 ? [] : [`This also replaces what was changed later: ${later.join('; ')}.`]),
  ].join(' ');
}

/** A line of the history. What a put back changed is said as any other change: it is what was so from then on. */
export const entryWords = (entry: AccessHistoryEntry): string =>
  `${entry.putsBack === null ? '' : 'Was put back: '}${changeWords(entry)}`;

/** What one save changed. */
export function changeWords(entry: AccessHistoryEntry): string {
  const deleted = new Set(
    entry.items.flatMap((item) => (item.thing === 'group' && item.after === null ? [item.groupId] : [])),
  );
  // Deleting a group says it all: its people and its features go with it.
  const items = entry.items.filter(
    (item) => item.thing === 'group' || !('groupId' in item) || !deleted.has(item.groupId),
  );
  const words = [
    ...items.filter((item) => item.thing === 'group').map(groupWords),
    ...featureWords(items),
    ...memberWords(items),
  ];
  return words.map(capital).join('. ');
}

function groupWords(item: Extract<AccessHistoryItem, { thing: 'group' }>): string {
  if (item.before === null) return `Made the group ${item.after ?? ''}`;
  return item.after === null ? `Deleted the group ${item.before}` : `Renamed ${item.before} to ${item.after}`;
}

/** Items that differ only in one name are said once: `Talk and Threads for Testers`. */
function together<Item>(items: readonly Item[], keyOf: (item: Item) => string, nameOf: (item: Item) => string) {
  const names = new Map<string, string[]>();
  for (const item of items) names.set(keyOf(item), [...(names.get(keyOf(item)) ?? []), nameOf(item)]);
  return [...names].map(([key, all]) => ({ key, names: all }));
}

function featureWords(all: readonly AccessHistoryItem[]): readonly string[] {
  const items = all
    .flatMap((item) => ('feature' in item ? [item] : []))
    .sort((one, other) => placeOf(one.feature) - placeOf(other.feature));
  const given = items.flatMap((item) => {
    if (item.thing === 'feature_everybody') return [{ feature: item.feature, to: 'everybody', on: item.after }];
    return item.thing === 'feature_group' ? [{ feature: item.feature, to: item.groupName, on: item.after }] : [];
  });
  return [
    ...together(
      given,
      ({ to, on }) => `${on ? 'for' : 'no longer for'} ${to}`,
      ({ feature }) => storedName(feature),
    ).map(({ key, names }) => `${listed(names)} ${key}`),
    ...items.flatMap((item) =>
      item.thing === 'feature_others'
        ? [othersWords(item.feature, item.after)]
        : item.thing === 'feature_mark'
          ? [markWords(item.feature, item.after)]
          : [],
    ),
  ];
}

function memberWords(items: readonly AccessHistoryItem[]): readonly string[] {
  return together(
    items.flatMap((item) => (item.thing === 'member' ? [item] : [])),
    ({ after, groupId, groupName }) => `${after ? 'added to' : 'removed from'} ${nameOfGroup(groupId, groupName)}`,
    ({ person }) => personName(person),
  ).map(({ key, names }) => `${listedPeople(names)} ${key}`);
}

export function savedBy({ by }: AccessHistoryEntry, ownId: string): string {
  if (by.kind === 'server') return 'On the server';
  return by.person?.accountId === ownId ? 'You' : capital(personName(by.person));
}

/** `18 December, 21:04`, in the time of this device; another year is named. */
export function whenWords(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }),
  });
  return `${day}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** What others saved while this admin was choosing, newest first. */
export function betweenWords(entries: readonly AccessHistoryEntry[], ownId: string): string {
  const shown = entries.slice(0, 3).map((entry) => `${savedBy(entry, ownId)}: ${changeWords(entry)}`);
  const more = entries.length - shown.length;
  return `Saved in between. ${shown.join('. ')}.${more > 0 ? ` And ${String(more)} more, in History.` : ''}`;
}

/** Why the server does not save this, and what to do about it. */
export function refusalWords(refusal: AccessRefusal, view: AccessView): string {
  switch (refusal.reason) {
    case 'nothing_to_change':
      return 'Everything already is like this.';
    case 'last_admin':
      return 'Somebody has to stay in Admin.';
    case 'group_name_taken':
      return `Another group is called ${refusal.name}. Choose another name.`;
    case 'group_missing':
      return 'A group in this change does not exist any more.';
    case 'person_missing':
      return 'Somebody you added has no account any more. Remove them and save again.';
    case 'needs_missing': {
      const group = view.groups.find(({ groupId }) => groupId === refusal.groupId);
      return `${featureName[refusal.feature]} needs ${featureName[refusal.needs]}. Switch it on for ${
        refusal.groupId === null ? 'everybody' : (group?.name ?? 'the same group')
      } too.`;
    }
    case 'mark_needs_everybody':
      return `Only a part that everybody has can be marked. ${featureName[refusal.feature]} is not for everybody.`;
    case 'change_missing':
      return 'This change is not in the history any more.';
  }
}
