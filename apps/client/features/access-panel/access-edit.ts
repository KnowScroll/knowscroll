import {
  ADMIN_GROUP_ID,
  byFeature,
  FEATURE_NAMES,
  FEATURE_NEEDS,
  sightsOf,
  type AccessChange,
  type AccessHistoryEntry,
  type AccessImpact,
  type AccessOverview,
  type AccessPerson,
  type FeatureMark,
  type FeatureName,
  type FeatureSights,
  type WithoutFeature,
} from '@knowscroll/contracts';

/**
 * What an admin has changed and not saved yet: a list of changes laid over what the server said. Pure. The server decides what a
 * save does and who gains and loses; this only holds the wish and draws it.
 */

/** A person the edit touches, with the groups the server said they are in. */
export interface KnownPerson {
  readonly person: AccessPerson;
  readonly savedGroupIds: readonly string[];
}

export interface AccessDraft {
  readonly changes: readonly AccessChange[];
  readonly people: Readonly<Record<string, KnownPerson>>;
}
export const emptyDraft: AccessDraft = { changes: [], people: {} };

export interface FeatureView {
  readonly feature: FeatureName;
  readonly everybody: boolean;
  readonly groupIds: readonly string[];
  readonly others: WithoutFeature;
  readonly mark: FeatureMark;
}
export interface GroupView {
  readonly groupId: string;
  readonly name: string;
  readonly people: number;
  /** Not on the server yet. */
  readonly made: boolean;
}
export interface AccessView {
  readonly features: readonly FeatureView[];
  readonly groups: readonly GroupView[];
}

/** Whom a switch gives a feature to: one group, or everybody. */
export type Audience = { readonly groupId: string } | 'everybody';

/** The built-in group is stored under its ID. */
export const nameOfGroup = (groupId: string, stored: string): string => (groupId === ADMIN_GROUP_ID ? 'Admin' : stored);

const ofFeature = (change: AccessChange): boolean => change.thing.startsWith('feature_');

/** What the panel shows: what is saved, with the draft laid over it. */
export function viewOf(saved: AccessOverview, draft: AccessDraft): AccessView {
  const names = new Map(
    draft.changes.flatMap((change) => (change.thing === 'group' ? [[change.groupId, change.to]] : [])),
  );
  const savedIds = new Set(saved.groups.map((group) => group.groupId));
  const joined = (groupId: string) =>
    draft.changes.reduce(
      (sum, change) => (change.thing === 'member' && change.groupId === groupId ? sum + (change.to ? 1 : -1) : sum),
      0,
    );
  const kept = saved.groups.flatMap((group) => {
    const name = names.has(group.groupId) ? names.get(group.groupId) : nameOfGroup(group.groupId, group.name);
    return name === null || name === undefined
      ? []
      : [{ groupId: group.groupId, name, people: group.people + joined(group.groupId), made: false }];
  });
  const made = [...names].flatMap(([groupId, name]) =>
    name === null || name === undefined || savedIds.has(groupId)
      ? []
      : [{ groupId, name, people: joined(groupId), made: true }],
  );
  const groups = [...kept, ...made];
  const features = saved.features.map((one): FeatureView => {
    const view = { ...one, groupIds: new Set<string>(one.groupIds) };
    for (const change of draft.changes) {
      if (!('feature' in change) || change.feature !== one.feature) continue;
      switch (change.thing) {
        case 'feature_group':
          if (change.to) view.groupIds.add(change.groupId);
          else view.groupIds.delete(change.groupId);
          break;
        case 'feature_everybody':
          view.everybody = change.to;
          break;
        case 'feature_others':
          view.others = change.to;
          break;
        case 'feature_mark':
          view.mark = change.to;
          break;
      }
    }
    return {
      feature: one.feature,
      everybody: view.everybody,
      groupIds: groups.flatMap(({ groupId }) => (view.groupIds.has(groupId) ? [groupId] : [])),
      others: view.others,
      // A mark is about a finished release; the server drops it when the feature is taken back from everybody.
      mark: view.everybody ? view.mark : 'undecided',
    };
  });
  return { features, groups };
}

/** The feature part of the draft again, from what the features should be. What already is saved so is not a change. */
function withFeatures(saved: AccessOverview, draft: AccessDraft, wanted: readonly FeatureView[]): AccessDraft {
  const { groups } = viewOf(saved, draft);
  const changes = wanted.flatMap(({ feature, everybody, groupIds, others, mark }): AccessChange[] => {
    const was = saved.features.find((one) => one.feature === feature);
    if (was === undefined) return [];
    return [
      ...groups.flatMap(({ groupId }): AccessChange[] =>
        was.groupIds.includes(groupId) === groupIds.includes(groupId)
          ? []
          : [{ thing: 'feature_group', feature, groupId, to: groupIds.includes(groupId) }],
      ),
      ...(was.everybody === everybody ? [] : [{ thing: 'feature_everybody', feature, to: everybody } as const]),
      ...(was.others === others ? [] : [{ thing: 'feature_others', feature, to: others } as const]),
      ...(!everybody || was.mark === mark ? [] : [{ thing: 'feature_mark', feature, to: mark } as const]),
    ];
  });
  return { ...draft, changes: [...draft.changes.filter((change) => !ofFeature(change)), ...changes] };
}

/** Whether these people have the feature by their own switch. */
const given = (one: FeatureView, to: Audience): boolean =>
  to === 'everybody' ? one.everybody : one.groupIds.includes(to.groupId);

function give(one: FeatureView, to: Audience, on: boolean): FeatureView {
  if (to === 'everybody') return { ...one, everybody: on };
  const others = one.groupIds.filter((groupId) => groupId !== to.groupId);
  return { ...one, groupIds: on ? [...others, to.groupId] : others };
}

/**
 * Turns one switch. On brings what the feature needs, for the same people, unless everybody has that already. Off takes along
 * what needs it, wherever that would be left without it.
 */
export function flip(saved: AccessOverview, draft: AccessDraft, feature: FeatureName, to: Audience): AccessDraft {
  const features = new Map(viewOf(saved, draft).features.map((one) => [one.feature, one]));
  const set = (name: FeatureName, audience: Audience, on: boolean): void => {
    const one = features.get(name);
    if (one !== undefined) features.set(name, give(one, audience, on));
  };
  const reaches = (name: FeatureName, audience: Audience): boolean => {
    const one = features.get(name);
    return one !== undefined && (one.everybody || given(one, audience));
  };
  const bring = (name: FeatureName): void => {
    set(name, to, true);
    for (const need of FEATURE_NEEDS[name]) if (!reaches(need, to)) bring(need);
  };
  const takeAlong = (gone: FeatureName): void => {
    for (const name of FEATURE_NAMES) {
      const one = features.get(name);
      if (one === undefined || !FEATURE_NEEDS[name].includes(gone)) continue;
      const left = (['everybody', ...one.groupIds.map((groupId) => ({ groupId }))] as const).filter(
        (audience) => given(one, audience) && !reaches(gone, audience),
      );
      for (const audience of left) set(name, audience, false);
      if (left.length > 0) takeAlong(name);
    }
  };
  const now = features.get(feature);
  if (now === undefined) return draft;
  if (given(now, to)) {
    set(feature, to, false);
    takeAlong(feature);
  } else bring(feature);
  return withFeatures(saved, draft, [...features.values()]);
}

function changeFeature(
  saved: AccessOverview,
  draft: AccessDraft,
  feature: FeatureName,
  part: Partial<Pick<FeatureView, 'others' | 'mark'>>,
): AccessDraft {
  const { features } = viewOf(saved, draft);
  return withFeatures(
    saved,
    draft,
    features.map((one) => (one.feature === feature ? { ...one, ...part } : one)),
  );
}
export const chooseOthers = (
  saved: AccessOverview,
  draft: AccessDraft,
  feature: FeatureName,
  others: WithoutFeature,
): AccessDraft => changeFeature(saved, draft, feature, { others });
export const chooseMark = (
  saved: AccessOverview,
  draft: AccessDraft,
  feature: FeatureName,
  mark: FeatureMark,
): AccessDraft => changeFeature(saved, draft, feature, { mark });

/** Makes a group, or gives one another name. */
export function nameGroup(saved: AccessOverview, draft: AccessDraft, groupId: string, name: string): AccessDraft {
  const others = draft.changes.filter((change) => change.thing !== 'group' || change.groupId !== groupId);
  const same = saved.groups.some((group) => group.groupId === groupId && group.name === name);
  return { ...draft, changes: same ? others : [...others, { thing: 'group', groupId, to: name }] };
}

/** Deletes a group, with what the draft did to it. A group that was only made in the draft leaves nothing behind. */
export function deleteGroup(saved: AccessOverview, draft: AccessDraft, groupId: string): AccessDraft {
  const others = draft.changes.filter((change) => !('groupId' in change) || change.groupId !== groupId);
  const stored = saved.groups.some((group) => group.groupId === groupId);
  return { ...draft, changes: stored ? [...others, { thing: 'group', groupId, to: null }] : others };
}

/** Whether another group has this name. The server compares in the same way and has the last word. */
export const nameIsTaken = (view: AccessView, name: string, except?: string): boolean =>
  view.groups.some((group) => group.groupId !== except && group.name.toLowerCase() === name.toLowerCase());

/** Puts a person into a group or takes them out. */
export function setMember(draft: AccessDraft, known: KnownPerson, groupId: string, to: boolean): AccessDraft {
  const { accountId } = known.person;
  const others = draft.changes.filter(
    (change) => change.thing !== 'member' || change.groupId !== groupId || change.accountId !== accountId,
  );
  const same = known.savedGroupIds.includes(groupId) === to;
  return {
    changes: same ? others : [...others, { thing: 'member', groupId, accountId, to }],
    people: { ...draft.people, [accountId]: known },
  };
}

/** The groups a person is in, with the draft. */
export function groupsOf(view: AccessView, draft: AccessDraft, known: KnownPerson): readonly GroupView[] {
  const wished = new Map(
    draft.changes.flatMap((change) =>
      change.thing === 'member' && change.accountId === known.person.accountId ? [[change.groupId, change.to]] : [],
    ),
  );
  return view.groups.filter(({ groupId }) => wished.get(groupId) ?? known.savedGroupIds.includes(groupId));
}

/** The people the draft puts into a group, last added first, as the server lists them after the save. */
export const addedTo = (draft: AccessDraft, groupId: string): readonly KnownPerson[] =>
  draft.changes
    .flatMap((change) => {
      const known =
        change.thing === 'member' && change.groupId === groupId && change.to && draft.people[change.accountId];
      return known ? [known] : [];
    })
    .reverse();

/** What a person in only this group sees. The rule is the server's own (`sightsOf`). */
export function sightsOfGroup(view: AccessView, groupId: string): FeatureSights {
  const features = new Map(view.features.map((one) => [one.feature, one]));
  return sightsOf(
    byFeature((feature) => {
      const one = features.get(feature);
      return { everybody: one?.everybody ?? false, groups: one?.groupIds ?? [], others: one?.others ?? 'hidden' };
    }),
    [groupId],
  );
}

/** How many people have a feature when the draft is saved, from what the server counted. */
export function peopleWith(saved: AccessOverview, impact: AccessImpact, feature: FeatureName): number {
  const now = saved.features.find((one) => one.feature === feature)?.people ?? 0;
  const moved = impact.find((one) => one.feature === feature);
  return now + (moved?.gain ?? 0) - (moved?.lose ?? 0);
}

/**
 * The same wish over what somebody else saved in between. What they already did, and what was for a group they deleted, is no
 * longer a change.
 */
export function rebase(
  before: AccessOverview,
  fresh: AccessOverview,
  draft: AccessDraft,
  between: readonly AccessHistoryEntry[],
): AccessDraft {
  const freshIds = new Set(fresh.groups.map((group) => group.groupId));
  const gone = new Set(before.groups.flatMap(({ groupId }) => (freshIds.has(groupId) ? [] : [groupId])));
  let next: AccessDraft = { changes: draft.changes.filter(ofFeature), people: {} };
  for (const change of draft.changes) {
    if (!('groupId' in change) || gone.has(change.groupId)) continue;
    if (change.thing === 'group')
      next =
        change.to === null
          ? deleteGroup(fresh, next, change.groupId)
          : nameGroup(fresh, next, change.groupId, change.to);
    const known = change.thing === 'member' ? draft.people[change.accountId] : undefined;
    if (change.thing === 'member' && known !== undefined)
      next = setMember(next, withSaved(known, between), change.groupId, change.to);
  }
  return withFeatures(fresh, next, viewOf(fresh, next).features);
}

/** A person's saved groups after what others saved, given newest first. */
function withSaved(known: KnownPerson, between: readonly AccessHistoryEntry[]): KnownPerson {
  const saved = new Set(known.savedGroupIds);
  for (const { items } of [...between].reverse())
    for (const item of items) {
      if (item.thing !== 'member' || item.person?.accountId !== known.person.accountId) continue;
      if (item.after) saved.add(item.groupId);
      else saved.delete(item.groupId);
    }
  return { ...known, savedGroupIds: [...saved] };
}
