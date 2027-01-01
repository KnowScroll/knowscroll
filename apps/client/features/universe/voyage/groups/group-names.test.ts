import { groupButtonName } from './group-names';

describe('what the group buttons name', () => {
  it('says the name and the kind, and "You are here" for the supercluster the person is in', () => {
    expect(groupButtonName('Natural sciences', 'supercluster', false)).toBe('Natural sciences, a supercluster');
    expect(groupButtonName('Earth', 'cluster', false)).toBe('Earth, a cluster');
    expect(groupButtonName('Natural sciences', 'supercluster', true)).toBe('You are here: Natural sciences');
  });
});
