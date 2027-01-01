import { describe, expect, it } from 'vitest';
import { AccessChangeSchema, GroupNameSchema } from './access-panel.js';
import { ADMIN_GROUP_ID } from './access.js';

describe('the changes an admin sends', () => {
  const groupId = '0199a000-0000-7000-8000-00000000000a';
  it('takes each kind of change and nothing beside it', () => {
    for (const change of [
      { thing: 'feature_group', feature: 'talk', groupId, to: true },
      { thing: 'feature_everybody', feature: 'talk', to: false },
      { thing: 'feature_others', feature: 'talk', to: 'hidden' },
      { thing: 'feature_mark', feature: 'talk', to: 'remove' },
      { thing: 'group', groupId, to: 'Testers' },
      { thing: 'group', groupId, to: null },
      { thing: 'member', groupId: ADMIN_GROUP_ID, accountId: groupId, to: true },
    ]) {
      expect(AccessChangeSchema.safeParse(change).success, JSON.stringify(change)).toBe(true);
      expect(AccessChangeSchema.safeParse({ ...change, note: 'x' }).success).toBe(false);
    }
  });

  it('cannot touch the built-in group itself, only who is in it', () => {
    expect(AccessChangeSchema.safeParse({ thing: 'group', groupId: ADMIN_GROUP_ID, to: null }).success).toBe(false);
    expect(
      AccessChangeSchema.safeParse({ thing: 'feature_group', feature: 'talk', groupId: ADMIN_GROUP_ID, to: false })
        .success,
    ).toBe(false);
  });

  it('refuses a group name that is empty, too long, padded or not visible', () => {
    for (const name of ['', ' Testers', 'x'.repeat(25), 'a\u200bb', 'two\nlines'])
      expect(GroupNameSchema.safeParse(name).success, JSON.stringify(name)).toBe(false);
    for (const name of ['Close friends', 'दोस्त', 'x'.repeat(24)])
      expect(GroupNameSchema.safeParse(name).success).toBe(true);
  });
});
