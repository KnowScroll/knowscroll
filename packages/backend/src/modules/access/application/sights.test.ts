import { describe, expect, it } from 'vitest';
import { FEATURE_NAMES, byFeature } from '@knowscroll/contracts';
import { ADMIN, type AccessState, type FeatureSetting } from '../domain/state.js';
import { impactOf, peopleWith, removedFeatures, standings } from './sights.js';

const since = new Date(0);
const setting = (part: Partial<FeatureSetting>): FeatureSetting => ({
  everybody: false,
  groups: new Set(),
  others: 'coming',
  mark: 'undecided',
  since,
  ...part,
});
const state = (features: Readonly<Record<string, FeatureSetting>>, groups: Record<string, string[]>): AccessState => ({
  revision: 0,
  features: new Map(Object.entries(features)),
  groups: new Map(
    Object.entries(groups).map(([id, members]) => [
      id,
      { name: id, members: new Map(members.map((one) => [one, since])) },
    ]),
  ),
});
const groups = { [ADMIN]: ['asha'], a: ['ravi', 'mina'], b: ['mina', 'noor'] };

describe('answers for people', () => {
  it('gives a feature without a stored row to admins only, and no trace of it to the others', () => {
    const standingOf = standings(state({}, groups));
    expect(standingOf('asha')).toEqual({ admin: true, features: byFeature(() => 'on') });
    expect(standingOf('ravi')).toEqual({ admin: false, features: byFeature(() => 'hidden') });
  });

  it('counts people once, whatever groups they are in, and everybody else together', () => {
    const settings = {
      talk: setting({ groups: new Set(['a', 'b']) }),
      reels: setting({ everybody: true }),
      gone: setting({ everybody: true }),
    };
    const counts = peopleWith(state(settings, groups), 100);
    expect(counts).toEqual({ ...byFeature(() => 1), talk: 4, reels: 100 });
    expect(removedFeatures(state(settings, groups))).toEqual(['gone']);
  });

  it('says how many gain and lose, by what they really see', () => {
    const before = state(
      { talk: setting({ groups: new Set(['a']) }), rooms: setting({ groups: new Set(['a']) }) },
      groups,
    );
    // Talk moves from group a to group b, so rooms, still given to a, is of no use to those in a alone.
    const after = state(
      { talk: setting({ groups: new Set(['b']) }), rooms: setting({ groups: new Set(['a']) }) },
      groups,
    );
    expect(impactOf(before, after, 100)).toEqual([
      { feature: 'talk', gain: 1, lose: 1 },
      { feature: 'rooms', gain: 0, lose: 1 },
    ]);
    const everybody = state({ talk: setting({ everybody: true }) }, groups);
    expect(impactOf(everybody, state({ talk: setting({}) }, groups), 100)).toEqual([
      { feature: 'talk', gain: 0, lose: 99 },
    ]);
  });

  it('says nothing when a change makes no difference to anybody', () => {
    const one = state({ talk: setting({ everybody: true }) }, groups);
    const other = state({ talk: setting({ everybody: true, groups: new Set(['a']) }) }, { ...groups, a: [] });
    expect(impactOf(one, other, 100)).toEqual([]);
  });

  it('knows every feature of the list', () => {
    expect(Object.keys(standings(state({}, {}))('nobody').features)).toEqual([...FEATURE_NAMES]);
  });
});
