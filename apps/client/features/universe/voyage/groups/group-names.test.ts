import { groupButtonName } from './group-names';
import { levelNamedAt } from './group-pull';

describe('what the group buttons name', () => {
  it('names the superclusters at the web and the clusters at a supercluster, and nothing at any other stop', () => {
    expect(levelNamedAt('web')).toBe('supercluster');
    expect(levelNamedAt('supercluster')).toBe('cluster');
    for (const stop of ['outer', 'cluster', 'universe', 'star', 'planet', 'ground'] as const)
      expect(levelNamedAt(stop)).toBeNull();
  });

  it('says the name and the kind, and "You are here" for the supercluster the person is in', () => {
    expect(groupButtonName('Natural sciences', 'supercluster', false)).toBe('Natural sciences, a supercluster');
    expect(groupButtonName('Earth', 'cluster', false)).toBe('Earth, a cluster');
    expect(groupButtonName('Natural sciences', 'supercluster', true)).toBe('You are here: Natural sciences');
  });
});
