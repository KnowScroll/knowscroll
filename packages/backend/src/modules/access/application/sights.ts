import {
  ADMIN_GROUP_ID,
  FEATURE_NAMES,
  byFeature,
  sightsOf,
  type AccessImpact,
  type FeatureName,
  type FeatureSights,
} from '@knowscroll/contracts';
import type { PersonalScopeTx, ReadOn } from '../../identity/public.js';
import { groupsByAccount, settingOf, type AccessState } from '../domain/state.js';

/** What one person may use: `admin` opens the panel and has every feature. */
export interface Standing {
  readonly admin: boolean;
  readonly features: FeatureSights;
}

/**
 * Port: the answer of feature control for one account. Pass `{ scope }` inside an open transaction. An unreadable answer is an
 * error and never a guess.
 */
export type ReadStanding = (accountId: string, on: ReadOn) => Promise<Standing>;

/** Port: the same answer for the person whose personal scope this is, also in a job that acts for them. */
export type ReadOwnStanding = (scope: PersonalScopeTx) => Promise<Standing>;

/** Port: the answers for any number of people from one read, for a job that goes over many. */
export type ReadStandings = () => Promise<(accountId: string) => Standing>;

const NO_GROUPS: readonly string[] = [];

/** The answer for a person who is in these groups. */
export function standingIn(state: AccessState, groups: readonly string[]): Standing {
  const audiences = byFeature((feature) => {
    const { everybody, groups: chosen, others } = settingOf(state, feature);
    return { everybody, groups: [...chosen], others };
  });
  return { admin: groups.includes(ADMIN_GROUP_ID), features: sightsOf(audiences, groups) };
}

/** Answers for many people at once: people in the same groups share one answer. */
export function standings(state: AccessState): (accountId: string) => Standing {
  const groups = groupsByAccount(state);
  const answers = new Map<string, Standing>();
  return (accountId) => {
    const own = groups.get(accountId) ?? NO_GROUPS;
    const key = own.join(' ');
    const known = answers.get(key);
    if (known !== undefined) return known;
    const answer = standingIn(state, own);
    answers.set(key, answer);
    return answer;
  };
}

/** Stored features whose name the code no longer has. */
export const removedFeatures = (state: AccessState): string[] =>
  [...state.features.keys()].filter((feature) => !FEATURE_NAMES.some((name) => name === feature)).sort();

/** Everybody who is in a group, one by one, and all the others as one kind of person. */
function* kinds(states: readonly AccessState[], people: number): Iterable<{ accountId: string; count: number }> {
  const inGroups = new Set(states.flatMap((state) => [...groupsByAccount(state).keys()]));
  for (const accountId of inGroups) yield { accountId, count: 1 };
  yield { accountId: 'somebody in no group', count: Math.max(0, people - inGroups.size) };
}

/** How many of `people` active accounts have each feature. */
export function peopleWith(state: AccessState, people: number): Readonly<Record<FeatureName, number>> {
  const standingOf = standings(state);
  const counts = { ...byFeature(() => 0) };
  for (const { accountId, count } of kinds([state], people))
    for (const feature of FEATURE_NAMES) if (standingOf(accountId).features[feature] === 'on') counts[feature] += count;
  return counts;
}

/** How many people start and stop having each feature between two states. Features nobody gains or loses are left out. */
export function impactOf(before: AccessState, after: AccessState, people: number): AccessImpact {
  const [was, is] = [standings(before), standings(after)];
  const changed = byFeature(() => ({ gain: 0, lose: 0 }));
  for (const { accountId, count } of kinds([before, after], people))
    for (const feature of FEATURE_NAMES) {
      const [had, has] = [was(accountId).features[feature] === 'on', is(accountId).features[feature] === 'on'];
      if (has && !had) changed[feature].gain += count;
      if (had && !has) changed[feature].lose += count;
    }
  return FEATURE_NAMES.map((feature) => ({ feature, ...changed[feature] })).filter(({ gain, lose }) => gain + lose > 0);
}
