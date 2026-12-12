import { describe, expect, it } from 'vitest';
import { groupReaders, topicKey, type GroupingRules, type Reader, type Relations } from './grouping.js';

const NONE: Relations = { friends: () => false, blocked: () => false };
const RULES: GroupingRules = {
  minGroup: 4,
  maxGroup: 8,
  seed: '2026-12-12',
  covered: () => true,
  closeness: () => undefined,
};
const id = (n: number) => `a${String(n).padStart(2, '0')}`;
const reader = (n: number, planets: string[], systems: string[] = [], avoided: string[] = []): Reader => ({
  accountId: id(n),
  planets,
  systems,
  avoided: new Set(avoided),
});
const people = (from: number, count: number, planets: string[], systems: string[] = []) =>
  Array.from({ length: count }, (_, at) => reader(from + at, planets, systems));
const pair = (a: string, b: string) => [a, b].sort().join('|');
const relations = (friends: [number, number][] = [], blocked: [number, number][] = []): Relations => {
  const friendSet = new Set(friends.map(([a, b]) => pair(id(a), id(b))));
  const blockedSet = new Set(blocked.map(([a, b]) => pair(id(a), id(b))));
  return {
    friends: (a, b) => friendSet.has(pair(a, b)),
    blocked: (a, b) => blockedSet.has(pair(a, b)),
  };
};
const run = (readers: Reader[], relation: Relations = NONE, rules: Partial<GroupingRules> = {}) =>
  groupReaders(readers, relation, { ...RULES, ...rules });

describe('grouping strangers on a planet they all formed (v6 5.3)', () => {
  it('makes one group of four readers who formed the same planet', () => {
    expect(run(people(1, 4, ['space.black-holes']))).toEqual([
      { topic: { kind: 'planet', id: 'space.black-holes' }, accountIds: [id(1), id(2), id(3), id(4)] },
    ]);
  });

  it('makes no group of fewer than the smallest size', () => {
    expect(run(people(1, 3, ['space.black-holes']))).toEqual([]);
  });

  it('asks every member for the planet: a reader who formed another one is not in the group', () => {
    const readers = [...people(1, 4, ['space.black-holes']), reader(9, ['earth.oceans'])];
    const [group] = run(readers);
    expect(group?.accountIds).toEqual([id(1), id(2), id(3), id(4)]);
  });

  it('never makes a group larger than the biggest size, and groups the rest if enough remain', () => {
    const groups = run(people(1, 12, ['t.a']));
    expect(groups.map((g) => g.accountIds.length)).toEqual([8, 4]);
    expect(new Set(groups.flatMap((g) => g.accountIds)).size).toBe(12);
  });

  it('leaves a remainder that is too small without a room', () => {
    const groups = run(people(1, 10, ['t.a']));
    expect(groups.map((g) => g.accountIds.length)).toEqual([8]);
  });

  it('puts a reader in at most one group in a night', () => {
    const readers = people(1, 8, ['t.a', 't.b']);
    const groups = run(readers);
    expect(groups).toHaveLength(1);
    const members = groups.flatMap((g) => g.accountIds);
    expect(new Set(members).size).toBe(members.length);
  });

  it('serves the planet more readers formed first, then the other with the readers left', () => {
    const readers = [...people(1, 6, ['t.big']), ...people(7, 4, ['t.small']), reader(20, ['t.big', 't.small'])];
    const groups = run(readers);
    expect(groups.map((g) => [g.topic.id, g.accountIds.length])).toEqual([
      ['t.big', 7],
      ['t.small', 4],
    ]);
  });

  it('is the same answer for the same readers in any order', () => {
    const readers = [...people(1, 12, ['t.a']), ...people(20, 5, ['t.b'])];
    const forward = run(readers);
    expect(run([...readers].reverse())).toEqual(forward);
    expect(run([...readers].sort((x, y) => (x.accountId < y.accountId ? 1 : -1)))).toEqual(forward);
  });

  it('chooses who fills a full room by the night’s seed, so the same readers are not always first', () => {
    const readers = people(1, 20, ['t.a']);
    const night1 = run(readers, NONE, { seed: '2026-12-12' })[0]?.accountIds;
    const nights = new Set(
      ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'].map((seed) =>
        run(readers, NONE, { seed })[0]?.accountIds.join(),
      ),
    );
    nights.add(night1?.join());
    expect(nights.size).toBeGreaterThan(1);
  });

  it('lists a group’s members in a fixed order', () => {
    const [group] = run(people(1, 6, ['t.a']).reverse());
    expect(group?.accountIds).toEqual([...(group?.accountIds ?? [])].sort());
  });
});

describe('a topic the library covers', () => {
  it('never makes a group on a planet the library does not cover', () => {
    expect(run(people(1, 5, ['t.hidden']), NONE, { covered: (topic) => topic.id !== 't.hidden' })).toEqual([]);
  });

  it('asks about the kind: a covered planet is not a covered system of the same name', () => {
    const readers = people(1, 5, [], ['same']);
    expect(run(readers, NONE, { covered: (topic) => topic.kind === 'planet' })).toEqual([]);
    expect(run(readers, NONE, { covered: (topic) => topic.kind === 'system' })).toHaveLength(1);
  });
});

describe('when no planet gathers enough readers', () => {
  it('widens to a system whose star every member formed', () => {
    const readers = [
      reader(1, ['p.a'], ['sys.x']),
      reader(2, ['p.b'], ['sys.x']),
      reader(3, ['p.c'], ['sys.x']),
      reader(4, ['p.d'], ['sys.x']),
    ];
    expect(run(readers)).toEqual([
      { topic: { kind: 'system', id: 'sys.x' }, accountIds: [id(1), id(2), id(3), id(4)] },
    ]);
  });

  it('uses a planet first when one gathers enough readers', () => {
    const readers = people(1, 4, ['p.shared'], ['sys.x']);
    expect(run(readers).map((g) => g.topic.kind)).toEqual(['planet']);
  });

  it('uses a system only for the readers a planet did not take', () => {
    // The first four share a planet; the second four each formed a different one of their own.
    const spread = [
      ...people(1, 4, ['p.shared'], ['sys.x']),
      ...[5, 6, 7, 8].map((n) => reader(n, [`p.${n}`], ['sys.x'])),
    ];
    expect(run(spread).map((g) => [g.topic.kind, g.accountIds.length])).toEqual([
      ['planet', 4],
      ['system', 4],
    ]);
  });

  it('ranks systems that gather the same number of readers by how close they are to what the readers formed', () => {
    const readers = [...[1, 2, 3, 4].map((n) => reader(n, [`p.${n}`], ['sys.a', 'sys.far', 'sys.near']))];
    const closeness = (x: string, y: string) => {
      const key = [x, y].sort().join('|');
      return { 'sys.a|sys.near': 0.9, 'sys.a|sys.far': 0.1, 'sys.far|sys.near': 0.2 }[key];
    };
    const groups = run(readers, NONE, { closeness });
    // All three systems gather the same four readers; the one nearest the others is served first.
    expect(groups.map((g) => g.topic.id)).toEqual(['sys.near']);
  });

  it('is the same answer when the readers come in another order', () => {
    const readers = [1, 2, 3, 4, 5, 6].map((n) => reader(n, [`p.${n}`], ['sys.x', 'sys.y']));
    expect(run([...readers].reverse())).toEqual(run(readers));
  });
});

describe('never only friends', () => {
  it('makes no group of readers who are all friends of each other', () => {
    const friends: [number, number][] = [
      [1, 2],
      [1, 3],
      [1, 4],
      [2, 3],
      [2, 4],
      [3, 4],
    ];
    expect(run(people(1, 4, ['t.a']), relations(friends))).toEqual([]);
  });

  it('makes a group in which friends sit with strangers: one pair of strangers is enough', () => {
    const friends: [number, number][] = [
      [1, 2],
      [1, 3],
      [1, 4],
      [2, 3],
      [2, 4], // 3 and 4 are strangers
    ];
    expect(run(people(1, 4, ['t.a']), relations(friends))).toHaveLength(1);
  });
});

describe('never two people where one blocked the other', () => {
  it('leaves one of the two out of the group', () => {
    const [group] = run(people(1, 5, ['t.a']), relations([], [[1, 2]]));
    expect(group?.accountIds).toHaveLength(4);
    expect(group?.accountIds.includes(id(1)) && group.accountIds.includes(id(2))).toBe(false);
  });

  it('makes no group when the blocked pair is needed to reach the smallest size', () => {
    expect(run(people(1, 4, ['t.a']), relations([], [[1, 2]]))).toEqual([]);
  });

  it('keeps a blocked pair apart in two groups rather than together', () => {
    const groups = run(people(1, 8, ['t.a']), relations([], [[1, 2]]));
    for (const group of groups)
      expect(group.accountIds.includes(id(1)) && group.accountIds.includes(id(2))).toBe(false);
  });
});

describe('a room a person left or was removed from', () => {
  it('never puts the person in a group on the same topic', () => {
    const readers = [...people(1, 4, ['t.a']), reader(5, ['t.a'], [], [topicKey({ kind: 'planet', id: 't.a' })])];
    const [group] = run(readers);
    expect(group?.accountIds).toEqual([id(1), id(2), id(3), id(4)]);
  });

  it('leaves a group short when the person was needed for it', () => {
    const readers = [...people(1, 3, ['t.a']), reader(4, ['t.a'], [], [topicKey({ kind: 'planet', id: 't.a' })])];
    expect(run(readers)).toEqual([]);
  });

  it('still allows the person a room on another topic', () => {
    const readers = [
      reader(1, ['t.a', 't.b'], [], [topicKey({ kind: 'planet', id: 't.a' })]),
      ...people(2, 3, ['t.b']),
    ];
    expect(run(readers).map((g) => g.topic.id)).toEqual(['t.b']);
  });

  it('keeps the planet and the system of the same name apart', () => {
    const avoided = [topicKey({ kind: 'planet', id: 'x' })];
    const readers = [reader(1, [], ['x'], avoided), ...people(2, 3, [], ['x'])];
    expect(run(readers)).toHaveLength(1);
  });
});
