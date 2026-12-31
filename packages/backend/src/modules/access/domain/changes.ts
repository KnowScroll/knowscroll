import {
  ADMIN,
  settingOf,
  type AccessState,
  type FeatureMark,
  type FeatureSetting,
  type WithoutFeature,
} from './state.js';

/** One thing with the value it should get. `group` with `null` deletes the group, its members and its features. */
export type Change =
  | { readonly thing: 'feature_group'; readonly feature: string; readonly groupId: string; readonly to: boolean }
  | { readonly thing: 'feature_everybody'; readonly feature: string; readonly to: boolean }
  | { readonly thing: 'feature_others'; readonly feature: string; readonly to: WithoutFeature }
  | { readonly thing: 'feature_mark'; readonly feature: string; readonly to: FeatureMark }
  | { readonly thing: 'group'; readonly groupId: string; readonly to: string | null }
  | { readonly thing: 'member'; readonly groupId: string; readonly accountId: string; readonly to: boolean };

interface OfGroup {
  readonly groupId: string;
  /** The group's name at the time of the change. */
  readonly groupName: string;
}
interface Values<T> {
  readonly before: T;
  readonly after: T;
}
/** One thing that a save changed. */
export type ChangedItem =
  | ({ readonly thing: 'feature_group'; readonly feature: string } & OfGroup & Values<boolean>)
  | ({ readonly thing: 'feature_everybody'; readonly feature: string } & Values<boolean>)
  | ({ readonly thing: 'feature_others'; readonly feature: string } & Values<WithoutFeature>)
  | ({ readonly thing: 'feature_mark'; readonly feature: string } & Values<FeatureMark>)
  | ({ readonly thing: 'group'; readonly groupId: string } & Values<string | null>)
  /** `accountId` is `null` once the account was deleted. */
  | ({ readonly thing: 'member'; readonly accountId: string | null } & OfGroup & Values<boolean>);

export type Refusal =
  | { readonly reason: 'nothing_to_change' }
  | { readonly reason: 'last_admin' }
  | { readonly reason: 'group_name_taken'; readonly name: string }
  | { readonly reason: 'group_missing' }
  | {
      readonly reason: 'needs_missing';
      readonly feature: string;
      readonly needs: string;
      /** `null`: the feature would go to everybody. */
      readonly groupId: string | null;
    }
  | { readonly reason: 'mark_needs_everybody'; readonly feature: string };

export type Plan =
  | { readonly kind: 'refused'; readonly refusal: Refusal }
  | { readonly kind: 'planned'; readonly after: AccessState; readonly items: readonly ChangedItem[] };

type Needs = Readonly<Record<string, readonly string[]>>;

/** Groups are made first and deleted last, so the order in which an admin made the changes does not matter. */
const stepOf = (change: Change): number => (change.thing !== 'group' ? 1 : change.to === null ? 2 : 0);

const sameName = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** What the changes make of the state and what exactly they change, or why they cannot be saved. Pure. */
export function planChanges(before: AccessState, changes: readonly Change[], needs: Needs, now: Date): Plan {
  const features = new Map(before.features);
  const groups = new Map(before.groups);
  const refused = (refusal: Refusal): Plan => ({ kind: 'refused', refusal });
  const change = (feature: string, part: Partial<FeatureSetting>): void => {
    features.set(feature, { ...settingOf({ ...before, features }, feature), ...part });
  };

  for (const wanted of [...changes].sort((one, other) => stepOf(one) - stepOf(other)))
    switch (wanted.thing) {
      case 'group': {
        const group = groups.get(wanted.groupId);
        if (wanted.to !== null) {
          groups.set(wanted.groupId, { members: group?.members ?? new Map(), name: wanted.to });
        } else if (group !== undefined) {
          groups.delete(wanted.groupId);
          for (const [feature, setting] of features)
            if (setting.groups.has(wanted.groupId))
              change(feature, { groups: without(setting.groups, wanted.groupId) });
        }
        break;
      }
      case 'member': {
        const group = groups.get(wanted.groupId);
        if (group === undefined) {
          if (wanted.to) return refused({ reason: 'group_missing' });
          break;
        }
        if (group.members.has(wanted.accountId) === wanted.to) break;
        const members = new Map(group.members);
        if (wanted.to) members.set(wanted.accountId, now);
        else members.delete(wanted.accountId);
        groups.set(wanted.groupId, { ...group, members });
        break;
      }
      case 'feature_group': {
        if (wanted.to && !groups.has(wanted.groupId)) return refused({ reason: 'group_missing' });
        const chosen = settingOf({ ...before, features }, wanted.feature).groups;
        if (chosen.has(wanted.groupId) !== wanted.to)
          change(wanted.feature, {
            groups: wanted.to ? new Set([...chosen, wanted.groupId]) : without(chosen, wanted.groupId),
          });
        break;
      }
      case 'feature_everybody':
        change(wanted.feature, { everybody: wanted.to });
        break;
      case 'feature_others':
        change(wanted.feature, { others: wanted.to });
        break;
      case 'feature_mark':
        change(wanted.feature, { mark: wanted.to });
        break;
    }

  for (const [feature, setting] of features) {
    if (setting.everybody || setting.mark === 'undecided') continue;
    const asked = changes.some(
      (wanted) => wanted.thing === 'feature_mark' && wanted.feature === feature && wanted.to !== 'undecided',
    );
    if (asked) return refused({ reason: 'mark_needs_everybody', feature });
    // The mark is about a finished release: taking the feature back from everybody ends it.
    change(feature, { mark: 'undecided' });
  }

  const after: AccessState = { ...before, features, groups };
  const items = itemsBetween(before, after);
  if (items.length === 0) return refused({ reason: 'nothing_to_change' });
  if (groups.get(ADMIN)?.members.size === 0 && before.groups.get(ADMIN)?.members.size !== 0)
    return refused({ reason: 'last_admin' });
  const taken = takenName(before, after);
  if (taken !== undefined) return refused({ reason: 'group_name_taken', name: taken });
  const already = new Set(missingNeeds(before, needs).map((missing) => JSON.stringify(missing)));
  const missing = missingNeeds(after, needs).find((one) => !already.has(JSON.stringify(one)));
  if (missing !== undefined) return refused({ reason: 'needs_missing', ...missing });

  const regiven = new Set(
    items.flatMap((item) =>
      item.thing === 'feature_group' || item.thing === 'feature_everybody' ? [item.feature] : [],
    ),
  );
  for (const feature of regiven) change(feature, { since: now });
  return { kind: 'planned', after, items };
}

function without(groups: ReadonlySet<string>, groupId: string): ReadonlySet<string> {
  return new Set([...groups].filter((one) => one !== groupId));
}

/** A name that a made or renamed group shares with another group. */
function takenName(before: AccessState, after: AccessState): string | undefined {
  for (const [groupId, { name }] of after.groups) {
    if (before.groups.get(groupId)?.name === name) continue;
    for (const [other, group] of after.groups) if (other !== groupId && sameName(group.name, name)) return name;
  }
  return undefined;
}

/** Every place where a feature goes to a group, or to everybody, without something it needs. */
function missingNeeds(
  state: AccessState,
  needs: Needs,
): readonly { readonly feature: string; readonly needs: string; readonly groupId: string | null }[] {
  return Object.entries(needs).flatMap(([feature, needed]) => {
    const setting = settingOf(state, feature);
    return needed.flatMap((need) => {
      const { everybody, groups } = settingOf(state, need);
      if (everybody) return [];
      return [
        ...(setting.everybody ? [null] : []),
        ...[...setting.groups].filter((groupId) => !groups.has(groupId)),
      ].map((groupId) => ({ feature, needs: need, groupId }));
    });
  });
}

/** Exactly what is different, one item for each thing. */
function itemsBetween(before: AccessState, after: AccessState): readonly ChangedItem[] {
  const items: ChangedItem[] = [];
  const nameOf = (groupId: string): string =>
    (after.groups.get(groupId) ?? before.groups.get(groupId))?.name ?? groupId;
  for (const groupId of new Set([...before.groups.keys(), ...after.groups.keys()])) {
    const [was, is] = [before.groups.get(groupId), after.groups.get(groupId)];
    if (was?.name !== is?.name)
      items.push({ thing: 'group', groupId, before: was?.name ?? null, after: is?.name ?? null });
    if (was?.members === is?.members) continue;
    for (const accountId of new Set([...(was?.members.keys() ?? []), ...(is?.members.keys() ?? [])])) {
      const [then, now] = [was?.members.has(accountId) === true, is?.members.has(accountId) === true];
      if (then !== now)
        items.push({ thing: 'member', groupId, groupName: nameOf(groupId), accountId, before: then, after: now });
    }
  }
  for (const feature of after.features.keys()) {
    const [was, is] = [settingOf(before, feature), settingOf(after, feature)];
    for (const groupId of new Set([...was.groups, ...is.groups])) {
      const [then, now] = [was.groups.has(groupId), is.groups.has(groupId)];
      if (then !== now)
        items.push({ thing: 'feature_group', feature, groupId, groupName: nameOf(groupId), before: then, after: now });
    }
    if (was.everybody !== is.everybody)
      items.push({ thing: 'feature_everybody', feature, before: was.everybody, after: is.everybody });
    if (was.others !== is.others)
      items.push({ thing: 'feature_others', feature, before: was.others, after: is.others });
    if (was.mark !== is.mark) items.push({ thing: 'feature_mark', feature, before: was.mark, after: is.mark });
  }
  return items;
}

/** The changes that put one saved change back. People whose account is gone cannot come back. */
export function putBack(items: readonly ChangedItem[]): readonly Change[] {
  return items.flatMap((item): readonly Change[] => {
    switch (item.thing) {
      case 'feature_group':
        return [{ thing: item.thing, feature: item.feature, groupId: item.groupId, to: item.before }];
      case 'feature_everybody':
        return [{ thing: item.thing, feature: item.feature, to: item.before }];
      case 'feature_others':
        return [{ thing: item.thing, feature: item.feature, to: item.before }];
      case 'feature_mark':
        return [{ thing: item.thing, feature: item.feature, to: item.before }];
      case 'group':
        return [{ thing: item.thing, groupId: item.groupId, to: item.before }];
      case 'member':
        return item.accountId === null
          ? []
          : [{ thing: item.thing, groupId: item.groupId, accountId: item.accountId, to: item.before }];
    }
  });
}
