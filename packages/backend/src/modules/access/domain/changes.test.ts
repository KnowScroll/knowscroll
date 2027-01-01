import { describe, expect, it } from 'vitest';
import { planChanges, putBack, type Change, type Plan } from './changes.js';
import { ADMIN, settingOf, type AccessState, type FeatureSetting } from './state.js';

const then = new Date('2026-12-01T00:00:00Z');
const now = new Date('2026-12-31T00:00:00Z');
const needs = { talk: [], rooms: ['talk'], reels: [] };
const setting = (part: Partial<FeatureSetting> = {}): FeatureSetting => ({
  everybody: false,
  groups: new Set(),
  others: 'coming',
  mark: 'undecided',
  since: then,
  ...part,
});
const group = (name: string, ...members: string[]) => ({
  name,
  members: new Map(members.map((accountId) => [accountId, then])),
});
const state: AccessState = {
  revision: 7,
  features: new Map([
    ['talk', setting({ groups: new Set(['testers']) })],
    ['rooms', setting()],
    ['reels', setting({ everybody: true, mark: 'keep' })],
    ['gone', setting({ everybody: true })],
  ]),
  groups: new Map([
    [ADMIN, group('admin', 'asha')],
    ['testers', group('Testers', 'ravi', 'mina')],
    ['family', group('Family')],
  ]),
};
const plan = (changes: readonly Change[], from = state): Plan => planChanges(from, changes, needs, now);
const planned = (changes: readonly Change[], from = state) => {
  const result = plan(changes, from);
  if (result.kind === 'refused') throw new Error(`refused: ${result.refusal.reason}`);
  return result;
};
/** The state without the times and the revision: what an admin sees. */
const seen = ({ features, groups }: AccessState) => ({
  features: [...features].map(([name, one]) => [name, one.everybody, [...one.groups].sort(), one.others, one.mark]),
  groups: [...groups].map(([id, one]) => [id, one.name, [...one.members.keys()].sort()]).sort(),
});

describe('planning a save', () => {
  it('names exactly what changes, and leaves out what already is so', () => {
    const { after, items } = planned([
      { thing: 'feature_group', feature: 'talk', groupId: 'testers', to: true },
      { thing: 'feature_group', feature: 'talk', groupId: 'family', to: true },
      { thing: 'feature_others', feature: 'rooms', to: 'hidden' },
      { thing: 'member', groupId: 'testers', accountId: 'ravi', to: true },
      { thing: 'member', groupId: 'testers', accountId: 'mina', to: false },
    ]);
    expect(items).toEqual([
      { thing: 'member', groupId: 'testers', groupName: 'Testers', accountId: 'mina', before: true, after: false },
      { thing: 'feature_group', feature: 'talk', groupId: 'family', groupName: 'Family', before: false, after: true },
      { thing: 'feature_others', feature: 'rooms', before: 'coming', after: 'hidden' },
    ]);
    expect(settingOf(after, 'talk').since).toEqual(now);
    expect(settingOf(after, 'rooms').since).toEqual(then);
  });

  it('makes a group and uses it in the same save, in any order', () => {
    const { after } = planned([
      { thing: 'member', groupId: 'new', accountId: 'ravi', to: true },
      { thing: 'feature_group', feature: 'talk', groupId: 'new', to: true },
      { thing: 'group', groupId: 'new', to: 'Friends' },
    ]);
    expect(after.groups.get('new')).toEqual({ name: 'Friends', members: new Map([['ravi', now]]) });
    expect([...settingOf(after, 'talk').groups]).toEqual(['testers', 'new']);
  });

  it('takes the members and the features along when a group is deleted, and puts all of it back', () => {
    const { after, items } = planned([{ thing: 'group', groupId: 'testers', to: null }]);
    expect(items.map((item) => item.thing)).toEqual(['group', 'member', 'member', 'feature_group']);
    expect(settingOf(after, 'talk').groups.size).toBe(0);
    expect(seen(planned(putBack(items), after).after)).toEqual(seen(state));
  });

  it('forgets the mark when a feature is taken back from everybody, and puts it back with it', () => {
    const { after, items } = planned([{ thing: 'feature_everybody', feature: 'reels', to: false }]);
    expect(settingOf(after, 'reels').mark).toBe('undecided');
    expect(settingOf(planned(putBack(items), after).after, 'reels')).toMatchObject({ everybody: true, mark: 'keep' });
  });

  it('puts back only its own change', () => {
    const first = planned([{ thing: 'feature_group', feature: 'talk', groupId: 'family', to: true }]);
    const second = planned([{ thing: 'feature_others', feature: 'talk', to: 'hidden' }], first.after);
    const back = planned(putBack(first.items), second.after);
    expect(settingOf(back.after, 'talk')).toMatchObject({ others: 'hidden', groups: new Set(['testers']) });
  });

  it('leaves out of a put back somebody whose account was deleted', () => {
    expect(
      putBack([
        { thing: 'member', groupId: 'testers', groupName: 'Testers', accountId: null, before: true, after: false },
      ]),
    ).toEqual([]);
  });

  const refusals: readonly [string, readonly Change[], Record<string, unknown>][] = [
    [
      'nothing is different',
      [{ thing: 'feature_everybody', feature: 'reels', to: true }],
      { reason: 'nothing_to_change' },
    ],
    ['the last admin', [{ thing: 'member', groupId: ADMIN, accountId: 'asha', to: false }], { reason: 'last_admin' }],
    [
      'a name another group has',
      [{ thing: 'group', groupId: 'new', to: 'TESTERS' }],
      { reason: 'group_name_taken', name: 'TESTERS' },
    ],
    [
      'the name of the built-in group',
      [{ thing: 'group', groupId: 'family', to: 'Admin' }],
      { reason: 'group_name_taken', name: 'Admin' },
    ],
    [
      'a member of no group',
      [{ thing: 'member', groupId: 'new', accountId: 'ravi', to: true }],
      { reason: 'group_missing' },
    ],
    [
      'a feature for no group',
      [{ thing: 'feature_group', feature: 'talk', groupId: 'new', to: true }],
      { reason: 'group_missing' },
    ],
    [
      'rooms for a group without Talk',
      [{ thing: 'feature_group', feature: 'rooms', groupId: 'family', to: true }],
      { reason: 'needs_missing', feature: 'rooms', needs: 'talk', groupId: 'family' },
    ],
    [
      'rooms for everybody, Talk only for some',
      [{ thing: 'feature_everybody', feature: 'rooms', to: true }],
      { reason: 'needs_missing', feature: 'rooms', needs: 'talk', groupId: null },
    ],
    [
      'a mark on something only some have',
      [{ thing: 'feature_mark', feature: 'talk', to: 'remove' }],
      { reason: 'mark_needs_everybody', feature: 'talk' },
    ],
  ];
  it.each(refusals)('refuses %s', (_name, changes, refusal) => {
    expect(plan(changes)).toEqual({ kind: 'refused', refusal });
  });

  it('lets an admin leave when another one is added in the same save', () => {
    const { after } = planned([
      { thing: 'member', groupId: ADMIN, accountId: 'asha', to: false },
      { thing: 'member', groupId: ADMIN, accountId: 'ravi', to: true },
    ]);
    expect([...(after.groups.get(ADMIN)?.members.keys() ?? [])]).toEqual(['ravi']);
  });

  it('does not refuse a save for a missing need that was already missing before it', () => {
    const odd: AccessState = { ...state, features: new Map([['rooms', setting({ everybody: true })]]) };
    expect(plan([{ thing: 'feature_others', feature: 'reels', to: 'coming' }], odd).kind).toBe('planned');
  });
});
