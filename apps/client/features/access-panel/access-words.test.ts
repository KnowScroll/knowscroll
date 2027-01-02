import { FEATURE_NAMES } from '@knowscroll/contracts';
import {
  chooseMark,
  chooseOthers,
  deleteGroup,
  emptyDraft,
  flip,
  nameGroup,
  setMember,
  viewOf,
  type AccessDraft,
} from './access-edit';
import { draftWords, entryWords, featureName, putBackWords, refusalWords, savedBy, whenWords } from './access-words';
import { FRIENDS, ME, TESTERS, asha, entryOf, me, overviewOf, person, ravi, withFeature } from './access-fixtures';

const saved = overviewOf();
/** Asha and somebody else taken out or put into Admin, on top of a draft. */
const asAdmin = (draft: AccessDraft, one: typeof asha, to: boolean) =>
  setMember(draft, { person: one, savedGroupIds: to ? [] : ['admin'] }, 'admin', to);

describe('the sentence of the bar', () => {
  it('says who gains and who loses, then what the others see and the marks, part by part', () => {
    let wish = chooseOthers(saved, emptyDraft, 'talk', 'hidden');
    wish = chooseMark(saved, wish, 'universe', 'remove');
    expect(
      draftWords(
        wish,
        [
          { feature: 'reels', gain: 1, lose: 0 },
          { feature: 'talk', gain: 0, lose: 12 },
        ],
        saved,
        ME,
      ),
    ).toBe(
      '1 person will see Reels. The Universe switch can leave the code. 12 people will lose Talk. Without Talk: nothing shown.',
    );
  });

  it('says so when a save changes nothing for anybody', () => {
    expect(draftWords(flip(saved, emptyDraft, 'reels', { groupId: FRIENDS }), [], saved, ME)).toBe(
      'Nobody sees a difference.',
    );
    expect(draftWords(nameGroup(saved, emptyDraft, TESTERS, 'First'), [], saved, ME)).toBe('Nobody sees a difference.');
    // Nobody is in Friends.
    expect(draftWords(deleteGroup(saved, emptyDraft, FRIENDS), [], saved, ME)).toBe('Nobody sees a difference.');
  });

  it('names who becomes and who stops being an admin, and warns about yourself first', () => {
    expect(draftWords(asAdmin(emptyDraft, asha, true), [], saved, ME)).toBe('Asha becomes an admin.');
    expect(draftWords(asAdmin(emptyDraft, me, false), [], saved, ME)).toBe(
      'You stop being an admin: after Save you cannot come back in.',
    );
    const five = ['Ana', 'Bo', 'Cy', 'Di', 'Ed'].reduce(
      (draft, name, at) => asAdmin(draft, person(20 + at, name), true),
      emptyDraft,
    );
    const all = asAdmin(asAdmin(asAdmin(five, ravi, false), asha, false), me, false);
    expect(draftWords(all, [{ feature: 'reels', gain: 5, lose: 3 }], saved, ME)).toBe(
      'You stop being an admin: after Save you cannot come back in. Ana, Bo, Cy, Di and Ed become admins. Ravi and Asha stop being admins. 5 people will see Reels. 3 people will lose Reels.',
    );
  });

  it('says that a deleted group had people in it', () => {
    expect(draftWords(deleteGroup(saved, emptyDraft, TESTERS), [], saved, ME)).toBe(
      'The group Testers goes, with 2 people in it.',
    );
  });

  it('says that a saved mark is forgotten with the switch for everybody', () => {
    const marked = withFeature(saved, 'universe', { mark: 'remove' });
    const off = flip(marked, emptyDraft, 'universe', 'everybody');
    expect(draftWords(off, [{ feature: 'universe', gain: 0, lose: 39 }], marked, ME)).toBe(
      '39 people will lose Universe. Universe: switch not decided.',
    );
    expect(draftWords(off, [{ feature: 'universe', gain: 0, lose: 39 }], saved, ME)).toBe(
      '39 people will lose Universe.',
    );
    const given = entryOf(3, [{ thing: 'feature_everybody', feature: 'universe', before: false, after: true }]);
    expect(putBackWords({ entry: given, newer: [] }, [], [], marked, ME)).toBe(
      'Will be undone: Universe for everybody. Universe: switch not decided.',
    );
  });

  it('says what a put back undoes, and names the later changes that it replaces', () => {
    const talk = { thing: 'feature_group', feature: 'talk', groupId: TESTERS, groupName: 'Testers' } as const;
    const entry = entryOf(3, [{ ...talk, before: false, after: true }]);
    const newer = [entryOf(5, [{ ...talk, before: true, after: false }], { putsBack: 3 })];
    expect(putBackWords({ entry, newer }, [{ feature: 'talk', gain: 0, lose: 2 }], [5, 4], saved, ME)).toBe(
      'Will be undone: Talk for Testers. 2 people will lose Talk. This also replaces what was changed later: Talk no longer for Testers; change 4.',
    );
  });

  it('names the admins and the group that a put back touches, and not who already is as before', () => {
    const inAdmin = (one: typeof asha | null, before: boolean) =>
      ({ thing: 'member', groupId: 'admin', groupName: 'admin', person: one, before, after: !before }) as const;
    const entry = entryOf(3, [
      inAdmin(me, false),
      inAdmin(asha, false),
      inAdmin(ravi, true),
      inAdmin(null, true),
      { thing: 'group', groupId: TESTERS, before: null, after: 'Testers' },
    ]);
    expect(putBackWords({ entry, newer: [] }, [], [], saved, ME)).toContain(
      'You stop being an admin: after Save you cannot come back in. Ravi becomes an admin. Asha stops being an admin. The group Testers goes, with 2 people in it.',
    );
    const left = entryOf(4, [inAdmin(asha, true)]);
    expect(putBackWords({ entry, newer: [left] }, [], [4], saved, ME)).not.toContain('Asha stops');
  });
});

describe('a line of the history', () => {
  it('says things that were changed together once, with the names of that time', () => {
    const base = { groupId: TESTERS, groupName: 'First testers', before: false, after: true };
    expect(
      entryWords(
        entryOf(4, [
          { thing: 'feature_group', feature: 'old_part', ...base },
          { thing: 'feature_group', feature: 'rooms', ...base },
          { thing: 'feature_group', feature: 'talk', ...base },
          { thing: 'member', person: asha, ...base },
          { thing: 'member', person: null, ...base },
        ]),
      ),
    ).toBe('Talk, Rooms and old_part for First testers. Asha and a deleted account added to First testers');
  });

  it('does not list the people and features of a deleted group', () => {
    expect(
      entryWords(
        entryOf(
          5,
          [
            { thing: 'group', groupId: FRIENDS, before: 'Friends', after: null },
            { thing: 'member', groupId: FRIENDS, groupName: 'Friends', person: asha, before: true, after: false },
            {
              thing: 'feature_group',
              feature: 'talk',
              groupId: FRIENDS,
              groupName: 'Friends',
              before: true,
              after: false,
            },
          ],
          { putsBack: 2 },
        ),
      ),
    ).toBe('Was put back: Deleted the group Friends');
  });

  it('says who saved it, and when', () => {
    expect(savedBy(entryOf(1, [], { by: { kind: 'admin', person: ravi } }), ME)).toBe('Ravi');
    expect(savedBy(entryOf(1, [], { by: { kind: 'admin', person: me } }), ME)).toBe('You');
    expect(savedBy(entryOf(1, [], { by: { kind: 'admin', person: null } }), ME)).toBe('A deleted account');
    expect(savedBy(entryOf(1, [], { by: { kind: 'server', name: 'root' } }), ME)).toBe('On the server');
    const now = new Date(2026, 11, 30);
    expect(whenWords(new Date(2026, 11, 18, 21, 4).toISOString(), now)).toBe('18 December, 21:04');
    expect(whenWords(new Date(2025, 11, 18, 21, 4).toISOString(), now)).toContain('2025');
  });
});

it('counts the people of a long list, and names every part', () => {
  const to = { groupId: 'admin', groupName: 'admin', before: false, after: true };
  const five = ['Ana', 'Bo', 'Cy', 'Di', 'Ed'].map((name, at) => person(20 + at, name));
  expect(
    entryWords(
      entryOf(
        1,
        five.map((one) => ({ thing: 'member', person: one, ...to })),
      ),
    ),
  ).toBe('Ana, Bo, Cy and 2 others added to Admin');
  const everybody = FEATURE_NAMES.map((feature) => ({
    thing: 'feature_everybody' as const,
    feature,
    before: true,
    after: false,
  }));
  const names = FEATURE_NAMES.map((feature) => featureName[feature]);
  expect(entryWords(entryOf(1, everybody))).toBe(
    `${names.slice(0, -1).join(', ')} and ${names.at(-1)} no longer for everybody`,
  );
});

it('names the group a refusal is about', () => {
  const view = viewOf(saved, emptyDraft);
  const refusal = { reason: 'needs_missing', feature: 'rooms', needs: 'talk' } as const;
  expect(refusalWords({ ...refusal, groupId: FRIENDS }, view)).toBe('Rooms needs Talk. Switch it on for Friends too.');
  expect(refusalWords({ ...refusal, groupId: null }, view)).toBe('Rooms needs Talk. Switch it on for everybody too.');
});
