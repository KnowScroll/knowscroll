import { adoptedRead, readWanted, systemsKey } from './use-place-groups';
import type { GroupsRead } from './group-view';

const read = (stars: readonly string[]): GroupsRead => ({
  superclusters: [{ id: 'S', name: 'Sciences' }],
  clusters: [{ id: 'c', name: 'Earth', superclusterId: 'S' }],
  stars: stars.map((systemId) => ({ systemId, clusterId: 'c' })),
  galaxies: [],
});

describe('the set of systems a read was made for', () => {
  it('is the same for the same systems in any order, and differs when one comes', () => {
    expect(systemsKey(['b', 'a'])).toBe(systemsKey(['a', 'b']));
    expect(systemsKey(['a', 'b'])).not.toBe(systemsKey(['a', 'b', 'c']));
    expect(systemsKey([])).toBe('');
  });
});

describe('when the groups are read', () => {
  const base = { enabled: true, systems: 3, key: 'a|b|c', lastKey: null, lacking: false, runs: 1, lastRuns: null };
  const read = { ...base, lastKey: 'a|b|c', lastRuns: 1 };

  it('reads once on mount, when nothing has been read', () => {
    expect(readWanted(base)).toBe(true);
  });

  it('reads again only when the set of systems changed, never in a loop', () => {
    expect(readWanted(read)).toBe(false);
    expect(readWanted({ ...read, lacking: true })).toBe(false);
    expect(readWanted({ ...read, key: 'a|b|c|d' })).toBe(true);
  });

  it('reads again when the screen comes to the front and the read in hand lacks a star, once for each time', () => {
    expect(readWanted({ ...read, lacking: true, runs: 2 })).toBe(true);
    // Not when it lacks nothing, and not again for the same return.
    expect(readWanted({ ...read, lacking: false, runs: 2 })).toBe(false);
    expect(readWanted({ ...read, lacking: true, runs: 2, lastRuns: 2 })).toBe(false);
  });

  it('does not read for an account with no star, with the switch off, or where 3D is not drawn', () => {
    expect(readWanted({ ...base, systems: 0, key: '' })).toBe(false);
    expect(readWanted({ ...base, enabled: false })).toBe(false);
  });
});

describe('the read handed on', () => {
  const some = read(['s1', 's2']);

  it('is the one received', () => {
    expect(adoptedRead(some, null, false)).toBe(some);
    expect(adoptedRead(some, read(['s1']), false)).toBe(some);
  });

  it('keeps the one in hand when nothing was received yet, or the same was read again', () => {
    expect(adoptedRead(null, some, false)).toBe(some);
    expect(adoptedRead(null, null, false)).toBeNull();
    expect(adoptedRead(read(['s1', 's2']), some, false)).toBe(some);
  });

  it('holds back the first groups an account ever has while a story is being told, so the ladder does not move mid-birth', () => {
    expect(adoptedRead(some, null, true)).toBeNull();
    expect(adoptedRead(some, null, false)).toBe(some);
  });

  it('adopts a new read at once for an account that already has groups, so the new star is in its cluster before its birth', () => {
    const before = read(['s1']);
    expect(adoptedRead(some, before, true)).toBe(some);
  });
});
