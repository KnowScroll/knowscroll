import { FEATURE_NAMES } from '@knowscroll/contracts';
import { chooseMark, chooseOthers, emptyDraft, flip, viewOf } from './access-edit';
import { draftWords, entryWords, putBackWords, refusalWords, savedBy, whenWords } from './access-words';
import { FRIENDS, TESTERS, asha, entryOf, overviewOf, person, ravi } from './access-fixtures';

const saved = overviewOf();

describe('the sentence of the bar', () => {
  it('says who gains and who loses, then what the others see and the marks, part by part', () => {
    let wish = chooseOthers(saved, emptyDraft, 'talk', 'hidden');
    wish = chooseMark(saved, wish, 'universe', 'remove');
    expect(
      draftWords(wish, [
        { feature: 'reels', gain: 1, lose: 0 },
        { feature: 'talk', gain: 0, lose: 12 },
      ]),
    ).toBe(
      '1 person will see Reels. The Universe switch can leave the code. 12 people will lose Talk. Without Talk: nothing shown.',
    );
  });

  it('says so when a save changes nothing for anybody', () => {
    expect(draftWords(flip(saved, emptyDraft, 'reels', { groupId: FRIENDS }), [])).toBe('Nobody sees a difference.');
  });

  it('names the later changes that a put back replaces', () => {
    const entry = entryOf(3, [
      { thing: 'feature_group', feature: 'talk', groupId: TESTERS, groupName: 'Testers', before: false, after: true },
    ]);
    expect(putBackWords(entry, [{ feature: 'talk', gain: 0, lose: 2 }], ['Talk no longer for Friends'])).toBe(
      'Put back: Talk for Testers. 2 people will lose Talk. This also replaces what was changed later: Talk no longer for Friends.',
    );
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
    ).toBe('Put back: Deleted the group Friends');
  });

  it('says who saved it, and when', () => {
    expect(savedBy(entryOf(1, [], { by: { kind: 'admin', person: ravi } }))).toBe('Ravi');
    expect(savedBy(entryOf(1, [], { by: { kind: 'admin', person: null } }))).toBe('A deleted account');
    expect(savedBy(entryOf(1, [], { by: { kind: 'server', name: 'root' } }))).toBe('On the server');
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
  expect(entryWords(entryOf(1, everybody))).toBe('Reels, Universe, Talk, Threads and Rooms no longer for everybody');
});

it('names the group a refusal is about', () => {
  const view = viewOf(saved, emptyDraft);
  const refusal = { reason: 'needs_missing', feature: 'rooms', needs: 'talk' } as const;
  expect(refusalWords({ ...refusal, groupId: FRIENDS }, view)).toBe('Rooms needs Talk. Switch it on for Friends too.');
  expect(refusalWords({ ...refusal, groupId: null }, view)).toBe('Rooms needs Talk. Switch it on for everybody too.');
});
