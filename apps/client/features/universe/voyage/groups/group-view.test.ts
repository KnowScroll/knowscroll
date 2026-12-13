import { placeGroups } from './group-layout';
import {
  chainsOf,
  clusterAtTarget,
  clusterOfStar,
  groupForRail,
  groupInView,
  homeGroup,
  indexGroups,
  nameOfGroup,
  outwardOfGroup,
  ownGalaxies,
  sameGroups,
  specsOf,
  superclusterAt,
  superclusterInView,
  superclusterOfGroup,
  systemOfPlace,
  type GroupsRead,
} from './group-view';

// CI fixture: two clusters in supercluster S (c1 holds s1, c2 holds s2) and one in supercluster T (c3 holds s3).
const read: GroupsRead = {
  superclusters: [
    { id: 'S', name: 'Natural sciences' },
    { id: 'T', name: 'Computing' },
  ],
  clusters: [
    { id: 'c1', name: 'Earth', superclusterId: 'S' },
    { id: 'c2', name: 'Space', superclusterId: 'S' },
    { id: 'c3', name: 'Machines', superclusterId: 'T' },
  ],
  stars: [
    { systemId: 's1', clusterId: 'c1' },
    { systemId: 's2', clusterId: 'c2' },
    { systemId: 's3', clusterId: 'c3' },
  ],
  galaxies: [],
};
const groups = indexGroups(read)!;

describe('looking up a groups read', () => {
  it('is "no groups yet" for no read and for a read with no star', () => {
    expect(indexGroups(null)).toBeNull();
    expect(indexGroups({ ...read, stars: [] })).toBeNull();
  });

  it('knows which cluster and supercluster a star is in, and what each id is called', () => {
    expect(groups.starIn.get('s2')).toEqual({ cluster: 'c2', supercluster: 'S' });
    expect(nameOfGroup(groups, 'c3')).toBe('Machines');
    expect(nameOfGroup(groups, 'T')).toBe('Computing');
    expect(nameOfGroup(groups, 'nope')).toBeUndefined();
    expect(clusterOfStar(groups, 's3')).toEqual({ level: 'cluster', id: 'c3' });
    expect(clusterOfStar(groups, 'late')).toBeUndefined();
  });

  it('says two reads are the same only when every name and place is', () => {
    expect(sameGroups(read, { ...read })).toBe(true);
    expect(sameGroups(read, null)).toBe(false);
    expect(sameGroups(null, null)).toBe(true);
    expect(sameGroups(read, { ...read, stars: read.stars.slice(0, 2) })).toBe(false);
    expect(sameGroups(read, { ...read, superclusters: [{ id: 'S', name: 'Sciences' }, read.superclusters[1]!] })).toBe(
      false,
    );
    expect(sameGroups(read, { ...read, stars: [{ systemId: 's1', clusterId: 'c2' }, ...read.stars.slice(1)] })).toBe(
      false,
    );
  });
});

describe('the group in view', () => {
  it('is the supercluster of the star the person was last at', () => {
    expect(homeGroup(groups, 's3')).toEqual({ level: 'supercluster', id: 'T' });
    expect(homeGroup(groups, 's1')).toEqual({ level: 'supercluster', id: 'S' });
  });

  it('falls back to the supercluster of the newest star, for no last place or one the read does not hold', () => {
    expect(homeGroup(groups, null)).toEqual({ level: 'supercluster', id: 'T' });
    expect(homeGroup(groups, undefined)).toEqual({ level: 'supercluster', id: 'T' });
    expect(homeGroup(groups, 'late')).toEqual({ level: 'supercluster', id: 'T' });
  });

  it('is the one the store kept while the read holds it, else home', () => {
    const kept = { level: 'cluster', id: 'c2' } as const;
    expect(groupInView(groups, kept, 's3')).toEqual(kept);
    // Another account's group, or one whose level is not the read's, is not in view.
    expect(groupInView(groups, { level: 'cluster', id: 'zzz' }, 's3')).toEqual({ level: 'supercluster', id: 'T' });
    expect(groupInView(groups, { level: 'supercluster', id: 'c2' }, 's1')).toEqual({ level: 'supercluster', id: 'S' });
    expect(groupInView(groups, null, 's1')).toEqual({ level: 'supercluster', id: 'S' });
  });

  it('finds the supercluster the camera is in: the target’s, else the one in view at the web and beyond', () => {
    const inView = { level: 'cluster', id: 'c3' } as const;
    expect(superclusterAt(groups, { stop: 'cluster', systemId: null, groupId: 'c2' }, inView)).toBe('S');
    expect(superclusterAt(groups, { stop: 'web', systemId: null }, inView)).toBe('T');
    expect(superclusterAt(groups, { stop: 'star', systemId: 's1' }, inView)).toBe('S');
    // A star the read lacks: the one in view.
    expect(superclusterAt(groups, { stop: 'star', systemId: 'late' }, inView)).toBe('T');
  });

  it('finds the supercluster in view for a target: the star’s, or the group’s own, or a cluster’s parent', () => {
    const none = { stop: 'star', systemId: null } as const;
    expect(superclusterInView(groups, { stop: 'planet', systemId: 's3' })).toBe('T');
    expect(superclusterInView(groups, { stop: 'cluster', systemId: null, groupId: 'c2' })).toBe('S');
    expect(superclusterInView(groups, { stop: 'supercluster', systemId: null, groupId: 'T' })).toBe('T');
    expect(superclusterInView(groups, { stop: 'web', systemId: null })).toBeUndefined();
    expect(superclusterInView(groups, { ...none, systemId: 'late' })).toBeUndefined();
  });
});

describe('where Back and the rail go from a group', () => {
  it('goes from a cluster to its supercluster, and from a supercluster to nothing above it (the web)', () => {
    expect(outwardOfGroup(groups, { level: 'cluster', id: 'c3' })).toEqual({ level: 'supercluster', id: 'T' });
    expect(outwardOfGroup(groups, { level: 'supercluster', id: 'S' })).toBeNull();
    expect(superclusterOfGroup(groups, { level: 'cluster', id: 'c1' })).toEqual({ level: 'supercluster', id: 'S' });
    expect(superclusterOfGroup(groups, { level: 'supercluster', id: 'T' })).toEqual({ level: 'supercluster', id: 'T' });
  });

  it('takes the rail to the cluster or supercluster of the star in view, else of the group in view', () => {
    const home = { level: 'supercluster', id: 'S' } as const;
    expect(groupForRail(groups, 'cluster', { systemId: 's2', group: home })).toEqual({ level: 'cluster', id: 'c2' });
    expect(groupForRail(groups, 'supercluster', { systemId: 's3', group: home })).toEqual({
      level: 'supercluster',
      id: 'T',
    });
    expect(groupForRail(groups, 'supercluster', { systemId: null, group: { level: 'cluster', id: 'c3' } })).toEqual({
      level: 'supercluster',
      id: 'T',
    });
    expect(groupForRail(groups, 'cluster', { systemId: null, group: { level: 'cluster', id: 'c3' } })).toEqual({
      level: 'cluster',
      id: 'c3',
    });
    // From a supercluster the rail lists no cluster, so there is nowhere to go.
    expect(groupForRail(groups, 'cluster', { systemId: null, group: home })).toBeNull();
    // A star no group holds yet is not in a group: the group in view answers.
    expect(groupForRail(groups, 'supercluster', { systemId: 'late', group: home })).toEqual(home);
  });
});

describe('what the camera and the layer take from a read', () => {
  const placement = placeGroups(read);

  it('gives the chains the cluster and supercluster of a star and the spot of each group', () => {
    const chains = chainsOf(groups, placement);
    expect(chains.of('s1')).toEqual({ cluster: 'c1', supercluster: 'S' });
    expect(chains.of('late')).toBeUndefined();
    expect(chains.superclusterOf('c3')).toBe('T');
    expect(chains.spot('S')).toEqual(placement.superclusters.get('S'));
    expect(chains.spot('c2')).toEqual(placement.clusters.get('c2'));
    expect(chains.spot('nope')).toBeUndefined();
  });

  it('gives the layer one spec per supercluster, with its clusters as shares of its radius, in the order they formed', () => {
    const specs = specsOf(groups, placement);
    expect(specs.map((spec) => spec.id)).toEqual(['S', 'T']);
    const first = specs[0]!;
    expect(first.centre).toEqual([placement.superclusters.get('S')!.x, 0, placement.superclusters.get('S')!.z]);
    expect(first.clusters).toHaveLength(2);
    // The first cluster of a supercluster is at its middle.
    expect(first.clusters[0]).toEqual({ x: 0, z: 0 });
    expect(specs[1]!.clusters).toHaveLength(1);
  });

  it('opens the cluster the camera is at: a star’s, or a cluster stop’s, with its place among its supercluster’s clusters', () => {
    const c2 = placement.clusters.get('c2')!;
    expect(clusterAtTarget(groups, placement, { systemId: 's2' })).toEqual({
      superclusterId: 'S',
      slot: 1,
      centre: [c2.x, 0, c2.z],
    });
    expect(clusterAtTarget(groups, placement, { systemId: null, groupId: 'c3' })).toMatchObject({
      superclusterId: 'T',
      slot: 0,
    });
    // A supercluster, the web, or a star no group holds yet opens none.
    expect(clusterAtTarget(groups, placement, { systemId: null, groupId: 'S' })).toBeUndefined();
    expect(clusterAtTarget(groups, placement, { systemId: null, groupId: null })).toBeUndefined();
    expect(clusterAtTarget(groups, placement, { systemId: 'ungrouped' })).toBeUndefined();
  });
});

describe('the system a place is in', () => {
  const byId = new Map([
    ['sys', { kind: 'system', parentId: 'universe' }],
    ['star', { kind: 'star', parentId: 'sys' }],
    ['planet', { kind: 'planet', parentId: 'sys' }],
    ['region', { kind: 'region', parentId: 'planet' }],
    ['orphan', { kind: 'planet', parentId: 'ghost' }],
  ]);

  it('is the system itself, or the one a star, planet or region is in', () => {
    expect(systemOfPlace(byId, 'sys')).toBe('sys');
    expect(systemOfPlace(byId, 'star')).toBe('sys');
    expect(systemOfPlace(byId, 'planet')).toBe('sys');
    expect(systemOfPlace(byId, 'region')).toBe('sys');
  });

  it('is nothing for no place, or one whose parents the map does not hold', () => {
    expect(systemOfPlace(byId, undefined)).toBeNull();
    expect(systemOfPlace(byId, 'ghost')).toBeNull();
    expect(systemOfPlace(byId, 'orphan')).toBeNull();
  });
});

describe('the galaxies of a groups read (#928)', () => {
  const galaxy = (systemId: string) => ({ systemId, formedAt: '2026-12-01T10:00:00.000Z' });
  const withGalaxies = (...ids: string[]): GroupsRead => ({ ...read, galaxies: ids.map(galaxy) });

  it('holds the systems the read names as galaxies, and only those the read also holds as stars', () => {
    expect(indexGroups(withGalaxies('s2', 's3'))!.galaxies).toEqual(new Set(['s2', 's3']));
    expect(indexGroups(withGalaxies('ghost'))!.galaxies.size).toBe(0);
    expect(groups.galaxies.size).toBe(0);
  });

  it('keeps a re-read that learned nothing the same, and sees a galaxy that joined as a change', () => {
    expect(sameGroups(withGalaxies('s2'), withGalaxies('s2'))).toBe(true);
    expect(sameGroups(withGalaxies('s2'), withGalaxies())).toBe(false);
    expect(sameGroups(withGalaxies('s2'), withGalaxies('s3'))).toBe(false);
    expect(
      sameGroups(withGalaxies('s2'), { ...withGalaxies('s2'), galaxies: [{ ...galaxy('s2'), formedAt: 'later' }] }),
    ).toBe(true);
  });

  it('is your own Universe’s only: a friend’s never has one, whatever the groups in hand hold', () => {
    const own = indexGroups(withGalaxies('s2'))!;
    expect(ownGalaxies(own, false)).toEqual(new Set(['s2']));
    expect(ownGalaxies(own, true)).toBeNull();
    expect(ownGalaxies(groups, false)).toBeNull();
    expect(ownGalaxies(null, false)).toBeNull();
  });
});
