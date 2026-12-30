/** Everything feature control stores, as one value. Features are plain names here: a stored one may be gone from the code. */
export type WithoutFeature = 'coming' | 'hidden';
export type FeatureMark = 'undecided' | 'remove' | 'keep';

export interface FeatureSetting {
  readonly everybody: boolean;
  /** The chosen groups. They are kept while everybody has the feature. `admin` is never here. */
  readonly groups: ReadonlySet<string>;
  readonly others: WithoutFeature;
  readonly mark: FeatureMark;
  /** Since when it goes to exactly these people; `null` when nothing was ever stored for it. */
  readonly since: Date | null;
}

export interface Group {
  readonly name: string;
  /** Account ID to when they were added. Only active accounts. */
  readonly members: ReadonlyMap<string, Date>;
}

export interface AccessState {
  /** How many changes were saved. */
  readonly revision: number;
  readonly features: ReadonlyMap<string, FeatureSetting>;
  readonly groups: ReadonlyMap<string, Group>;
}

/** The built-in group. It has every feature by rule, so it is never among the groups of a feature. */
export const ADMIN = 'admin';

/** A feature nobody has given to anybody yet: only admins see it. */
const NEW_FEATURE: FeatureSetting = {
  everybody: false,
  groups: new Set(),
  others: 'hidden',
  mark: 'undecided',
  since: null,
};

export function settingOf(state: AccessState, feature: string): FeatureSetting {
  return state.features.get(feature) ?? NEW_FEATURE;
}

/** The groups of each person who is in one. */
export function groupsByAccount(state: AccessState): ReadonlyMap<string, readonly string[]> {
  const groups = new Map<string, string[]>();
  for (const [groupId, group] of state.groups)
    for (const accountId of group.members.keys()) {
      const already = groups.get(accountId);
      if (already === undefined) groups.set(accountId, [groupId]);
      else already.push(groupId);
    }
  return groups;
}
