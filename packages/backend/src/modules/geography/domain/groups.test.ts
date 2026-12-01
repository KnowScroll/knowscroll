import { describe, expect, it } from 'vitest';
import { groupKey, groupNameIssue, planGroups, type Closeness, type Grouping } from './groups.js';

/** CI fixture: the catalogue's scores for the six systems of release 1, as `content/domain/library/closeness.ts` seeds them. */
const SCORES: Record<string, number> = {
  'computing|earth': 0.1,
  'computing|history': 0.15,
  'computing|human-body': 0.1,
  'computing|machine-learning': 0.9,
  'computing|space': 0.25,
  'earth|history': 0.2,
  'earth|human-body': 0.45,
  'earth|machine-learning': 0.1,
  'earth|space': 0.6,
  'history|human-body': 0.2,
  'history|machine-learning': 0.05,
  'history|space': 0.2,
  'human-body|machine-learning': 0.25,
  'human-body|space': 0.3,
  'machine-learning|space': 0.15,
};
const closeness: Closeness = (a, b) => SCORES[[a, b].sort().join('|')] ?? 0;
const SIX = ['earth', 'space', 'machine-learning', 'human-body', 'computing', 'history'];
const empty: Grouping = { superclusters: [], clusters: [], stars: [] };
const permutations = (items: readonly string[]): string[][] =>
  items.length <= 1
    ? [[...items]]
    : items.flatMap((item, index) =>
        permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest]),
      );

/** Each cluster's stars and each supercluster's clusters, as plain lists. */
function shape(grouping: Grouping) {
  return {
    clusters: grouping.clusters.map((cluster) => ({
      key: cluster.key,
      in: cluster.superclusterKey,
      stars: grouping.stars.filter((star) => star.clusterKey === cluster.key).map((star) => star.systemId),
    })),
    superclusters: grouping.superclusters.map((group) => group.key),
  };
}

describe('planGroups', () => {
  it('groups the six stars of release 1 the same way in every order they can form', () => {
    const plan = planGroups(empty, SIX, closeness);
    const groupsOf = (grouping: Grouping) =>
      grouping.superclusters
        .map((supercluster) =>
          grouping.clusters
            .filter((cluster) => cluster.superclusterKey === supercluster.key)
            .map((cluster) =>
              grouping.stars
                .filter((star) => star.clusterKey === cluster.key)
                .map((star) => star.systemId)
                .sort()
                .join('+'),
            )
            .sort()
            .join(' | '),
        )
        .sort();
    const seen = new Set(
      permutations(SIX).map((order) => JSON.stringify(groupsOf(planGroups(empty, order, closeness).grouping))),
    );
    expect([...seen]).toEqual([JSON.stringify(['computing+machine-learning', 'earth+space | human-body', 'history'])]);
    expect(shape(plan.grouping)).toEqual({
      clusters: [
        { key: 'cluster:earth', in: 'supercluster:earth', stars: ['earth', 'space'] },
        {
          key: 'cluster:machine-learning',
          in: 'supercluster:machine-learning',
          stars: ['machine-learning', 'computing'],
        },
        { key: 'cluster:human-body', in: 'supercluster:earth', stars: ['human-body'] },
        { key: 'cluster:history', in: 'supercluster:history', stars: ['history'] },
      ],
      superclusters: ['supercluster:earth', 'supercluster:machine-learning', 'supercluster:history'],
    });
    expect(plan.touched.map((group) => [group.key, group.formed])).toEqual([
      ['supercluster:earth', true],
      ['supercluster:machine-learning', true],
      ['supercluster:history', true],
      ['cluster:earth', true],
      ['cluster:machine-learning', true],
      ['cluster:human-body', true],
      ['cluster:history', true],
    ]);
  });

  it('moves nothing already grouped, and names only the groups a new star touches', () => {
    const before = planGroups(empty, ['earth', 'machine-learning'], closeness).grouping;
    const plan = planGroups(before, ['space'], closeness);
    expect(plan.grouping.stars.slice(0, 2)).toEqual(before.stars);
    expect(plan.grouping.clusters.slice(0, 2)).toEqual(before.clusters);
    expect(plan.touched).toEqual([
      { key: 'supercluster:earth', level: 'supercluster', formed: false, stars: ['earth', 'space'] },
      { key: 'cluster:earth', level: 'cluster', formed: false, stars: ['earth', 'space'] },
    ]);
  });

  it('uses the mean, so one close pair does not chain unrelated stars together', () => {
    // a is close to b, b to c, a and c are far apart: c does not join a and b.
    const chain: Closeness = (x, y) => ({ 'a|b': 0.9, 'b|c': 0.9, 'a|c': 0 })[[x, y].sort().join('|')] ?? 0;
    const plan = planGroups(empty, ['a', 'b', 'c'], chain);
    expect(shape(plan.grouping).clusters.map((cluster) => cluster.stars)).toEqual([['a', 'b'], ['c']]);
  });

  it('keeps the older group on a tie, and starts a group at the threshold itself', () => {
    const flat: Closeness = () => 0.5;
    const plan = planGroups(empty, ['a', 'b', 'c'], flat);
    expect(plan.grouping.stars.map((star) => star.clusterKey)).toEqual(['cluster:a', 'cluster:a', 'cluster:a']);
    const below: Closeness = () => 0.49;
    expect(planGroups(empty, ['a', 'b'], below).grouping.clusters.map((cluster) => cluster.superclusterKey)).toEqual([
      'supercluster:a',
      'supercluster:a',
    ]);
  });

  it('treats an unscored pair as far apart', () => {
    const plan = planGroups(empty, ['earth', 'a-new-system'], closeness);
    expect(plan.grouping.superclusters.map((group) => group.key)).toEqual([
      groupKey('supercluster', 'earth'),
      groupKey('supercluster', 'a-new-system'),
    ]);
  });

  it('groups a star once, even when it is named twice or is already grouped', () => {
    const plan = planGroups(empty, ['earth', 'earth'], closeness);
    expect(plan.grouping.stars).toEqual([{ systemId: 'earth', clusterKey: 'cluster:earth' }]);
    expect(planGroups(plan.grouping, ['earth'], closeness).touched).toEqual([]);
  });

  it('never moves a star, whatever order the six arrive in and however they are batched (every order, every split)', () => {
    for (const order of permutations(SIX))
      for (let split = 0; split <= order.length; split += 1) {
        const first = planGroups(empty, order.slice(0, split), closeness).grouping;
        const later = planGroups(first, order.slice(split), closeness).grouping;
        // Batching changes nothing, and nothing grouped earlier moves.
        expect(later).toEqual(planGroups(empty, order, closeness).grouping);
        expect(later.stars.slice(0, first.stars.length)).toEqual(first.stars);
        expect(later.clusters.slice(0, first.clusters.length)).toEqual(first.clusters);
        // Every star is in exactly one cluster, and every cluster in a supercluster that exists.
        expect(new Set(later.stars.map((star) => star.systemId)).size).toBe(order.length);
        const superclusters = new Set(later.superclusters.map((group) => group.key));
        expect(later.clusters.every((cluster) => superclusters.has(cluster.superclusterKey))).toBe(true);
      }
  });
});

describe('groupNameIssue', () => {
  const taken = { groupNames: ['The natural world'], starNames: ['Space', 'Machine learning'] };

  it('accepts a short plain name', () => {
    for (const name of ['The night sky', 'Machines & maths', 'How machines learn', 'Life’s machinery', 'Earth-bound'])
      expect(groupNameIssue(name, taken)).toBeUndefined();
  });

  it('refuses digits, symbols, long names and stray spaces', () => {
    for (const name of [
      'Top 10 ideas',
      'Space!',
      'A',
      'One two three four five',
      ' Night sky',
      'Night  sky',
      'x'.repeat(33),
    ])
      expect(groupNameIssue(name, taken)).toBe('shape');
  });

  it('refuses a word that says how much or how well was read', () => {
    for (const name of ['Your big ideas', 'Mastery of stars', 'Most read'])
      expect(groupNameIssue(name, taken)).toBe('refused_word');
  });

  it('refuses another group’s name and any star’s name, whatever the case or punctuation', () => {
    expect(groupNameIssue('the natural-world', taken)).toBe('clash');
    expect(groupNameIssue('SPACE', taken)).toBe('clash');
    expect(groupNameIssue('Machine-learning', taken)).toBe('clash');
  });
});
