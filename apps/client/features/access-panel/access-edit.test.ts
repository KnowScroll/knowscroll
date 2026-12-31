import {
  addedTo,
  chooseMark,
  chooseOthers,
  deleteGroup,
  emptyDraft,
  flip,
  groupsOf,
  nameGroup,
  nameIsTaken,
  rebase,
  setMember,
  sightsOfGroup,
  viewOf,
} from './access-edit';
import { FRIENDS, TESTERS, asha, entryOf, overviewOf, withFeature } from './access-fixtures';

const saved = overviewOf();
const testers = { groupId: TESTERS };
const friends = { groupId: FRIENDS };
const MADE = '0199a000-0000-7000-8000-000000000599';

describe('one switch', () => {
  it('brings what the feature needs to the same people, and only what they do not have', () => {
    expect(flip(saved, emptyDraft, 'rooms', friends).changes).toEqual([
      { thing: 'feature_group', feature: 'talk', groupId: FRIENDS, to: true },
      { thing: 'feature_group', feature: 'rooms', groupId: FRIENDS, to: true },
    ]);
    expect(flip(saved, emptyDraft, 'rooms', testers).changes).toEqual([
      { thing: 'feature_group', feature: 'rooms', groupId: TESTERS, to: true },
    ]);
    const talkForAll = withFeature(saved, 'talk', { everybody: true });
    expect(flip(talkForAll, emptyDraft, 'rooms', friends).changes).toHaveLength(1);
  });

  it('takes along what needs it, for exactly the people who lose it', () => {
    const wide = withFeature(withFeature(saved, 'talk', { everybody: true }), 'threads', {
      everybody: true,
      groupIds: [TESTERS, FRIENDS],
    });
    // Testers keep Talk by their own switch, so they keep Threads too.
    expect(flip(wide, emptyDraft, 'talk', 'everybody').changes).toEqual([
      { thing: 'feature_everybody', feature: 'talk', to: false },
      { thing: 'feature_group', feature: 'threads', groupId: FRIENDS, to: false },
      { thing: 'feature_everybody', feature: 'threads', to: false },
    ]);
  });

  it('is no change after it is turned back', () => {
    const there = flip(saved, emptyDraft, 'reels', friends);
    expect(flip(saved, there, 'reels', friends).changes).toEqual([]);
    const hidden = chooseOthers(saved, emptyDraft, 'talk', 'hidden');
    expect(hidden.changes).toHaveLength(1);
    expect(chooseOthers(saved, hidden, 'talk', 'coming').changes).toEqual([]);
    const marked = withFeature(saved, 'universe', { mark: 'remove' });
    const away = flip(marked, emptyDraft, 'universe', 'everybody');
    expect(flip(marked, away, 'universe', 'everybody').changes).toEqual([]);
  });

  it('sends no mark for a feature that is taken back from everybody', () => {
    const marked = chooseMark(saved, emptyDraft, 'universe', 'remove');
    expect(marked.changes).toEqual([{ thing: 'feature_mark', feature: 'universe', to: 'remove' }]);
    expect(flip(saved, marked, 'universe', 'everybody').changes).toEqual([
      { thing: 'feature_everybody', feature: 'universe', to: false },
    ]);
  });
});

describe('groups and people', () => {
  const known = { person: asha, savedGroupIds: [TESTERS] };

  it('lets a new group be used in the same save, and leaves nothing of it when it is deleted again', () => {
    const made = nameGroup(saved, emptyDraft, MADE, 'Family');
    const used = setMember(flip(saved, made, 'reels', { groupId: MADE }), known, MADE, true);
    expect(used.changes.map((change) => change.thing)).toEqual(['group', 'feature_group', 'member']);
    expect(viewOf(saved, used).groups.at(-1)).toEqual({ groupId: MADE, name: 'Family', people: 1, made: true });
    expect(deleteGroup(saved, used, MADE).changes).toEqual([]);
  });

  it('deletes a stored group as one change, without what was done to it before', () => {
    const busy = setMember(flip(saved, emptyDraft, 'reels', testers), known, TESTERS, false);
    expect(busy.changes).toHaveLength(2);
    expect(deleteGroup(saved, busy, TESTERS).changes).toEqual([{ thing: 'group', groupId: TESTERS, to: null }]);
  });

  it('knows who is in a group before the save', () => {
    const moved = setMember(setMember(emptyDraft, known, TESTERS, false), known, FRIENDS, true);
    expect(groupsOf(viewOf(saved, moved), moved, known).map(({ name }) => name)).toEqual(['Friends']);
    expect(addedTo(moved, FRIENDS)).toEqual([known]);
    expect(viewOf(saved, moved).groups.map(({ people }) => people)).toEqual([1, 1, 1]);
    expect(setMember(moved, known, TESTERS, true).changes).toHaveLength(1);
  });

  it('compares names as the server does', () => {
    expect(nameIsTaken(viewOf(saved, emptyDraft), 'testers')).toBe(true);
    expect(nameIsTaken(viewOf(saved, emptyDraft), 'testers', TESTERS)).toBe(false);
  });

  it('draws what a group sees with the unsaved switches', () => {
    const wish = flip(saved, emptyDraft, 'rooms', testers);
    expect(sightsOfGroup(viewOf(saved, wish), TESTERS)).toMatchObject({ rooms: 'on', talk: 'on', reels: 'hidden' });
    expect(sightsOfGroup(viewOf(saved, wish), FRIENDS)).toMatchObject({ rooms: 'hidden', talk: 'coming' });
  });
});

describe('after somebody else saved', () => {
  it('drops what they already did and what was for a group they deleted, and keeps the rest', () => {
    const known = { person: asha, savedGroupIds: [] };
    let wish = flip(saved, emptyDraft, 'reels', testers);
    wish = setMember(flip(saved, wish, 'reels', friends), known, FRIENDS, true);
    wish = nameGroup(saved, wish, FRIENDS, 'Old friends');
    wish = nameGroup(saved, wish, MADE, 'Family');
    wish = setMember(wish, known, MADE, true);
    wish = setMember(wish, known, TESTERS, true);
    const fresh = withFeature(
      { ...saved, revision: 8, groups: saved.groups.filter(({ groupId }) => groupId !== FRIENDS) },
      'reels',
      { groupIds: [TESTERS] },
    );
    const added = entryOf(8, [
      { thing: 'member', groupId: TESTERS, groupName: 'Testers', person: asha, before: false, after: true },
    ]);
    expect(rebase(saved, fresh, wish, [added]).changes).toEqual([
      { thing: 'group', groupId: MADE, to: 'Family' },
      { thing: 'member', groupId: MADE, accountId: asha.accountId, to: true },
    ]);
  });
});
