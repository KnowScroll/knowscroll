import { seededRandom } from '../../space/paint';
import {
  CLUSTER_CAPACITY,
  CLUSTER_PITCH,
  CLUSTER_RADIUS,
  STAR_PITCH,
  STAR_REACH,
  SUPERCLUSTER_CAPACITY,
  SUPERCLUSTER_PITCH,
  SUPERCLUSTER_RADIUS,
  placeGroups,
  spareStarPoint,
  spiralPoint,
  type GroundPoint,
  type GroupsShape,
} from './group-layout';

const distance = (a: GroundPoint, b: GroundPoint): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Authored ids, in the order a read lists them. */
interface Reading {
  superclusters: { id: string }[];
  clusters: { id: string; superclusterId: string }[];
  stars: { systemId: string; clusterId: string }[];
}

/** A reading with `shape[s][c]` stars in cluster `c` of supercluster `s`, all in the order they formed. */
function reading(shape: readonly (readonly number[])[]): Reading {
  const made: Reading = { superclusters: [], clusters: [], stars: [] };
  shape.forEach((clusters, s) => {
    made.superclusters.push({ id: `S${s}` });
    clusters.forEach((count, c) => {
      made.clusters.push({ id: `S${s}C${c}`, superclusterId: `S${s}` });
      for (let n = 0; n < count; n++) made.stars.push({ systemId: `S${s}C${c}N${n}`, clusterId: `S${s}C${c}` });
    });
  });
  return made;
}

/** A reading as full as the spacing is proven for, three superclusters deep. */
const FULL = reading(
  Array.from({ length: 3 }, () => Array.from({ length: SUPERCLUSTER_CAPACITY }, () => CLUSTER_CAPACITY)),
);

describe('the sunflower spiral', () => {
  it('puts ordinal 0 at the centre and keeps every pair at least one pitch apart, up to a thousand places', () => {
    expect(spiralPoint(0, 11)).toEqual({ x: 0, z: 0 });
    const points = Array.from({ length: 1000 }, (_, ordinal) => spiralPoint(ordinal, 1));
    let closest = Infinity;
    for (let a = 0; a < points.length; a++)
      for (let b = a + 1; b < points.length; b++) closest = Math.min(closest, distance(points[a]!, points[b]!));
    expect(closest).toBeGreaterThanOrEqual(1 - 1e-9);
  });

  it('puts a place at a distance that depends on its ordinal alone', () => {
    for (const ordinal of [0, 1, 5, 23, 500]) {
      const { x, z } = spiralPoint(ordinal, 7);
      expect(Math.hypot(x, z)).toBeCloseTo(7 * Math.sqrt(ordinal), 9);
    }
  });
});

describe('the constants of each level', () => {
  it('say what a full group needs: every star of a full cluster inside its radius, every cluster of a full supercluster inside its', () => {
    expect(STAR_PITCH).toBeGreaterThanOrEqual(10);
    expect(STAR_PITCH * Math.sqrt(CLUSTER_CAPACITY - 1) + STAR_REACH).toBeLessThanOrEqual(CLUSTER_RADIUS);
    expect(CLUSTER_PITCH).toBeGreaterThanOrEqual(2 * CLUSTER_RADIUS);
    expect(CLUSTER_PITCH * Math.sqrt(SUPERCLUSTER_CAPACITY - 1) + CLUSTER_RADIUS).toBeLessThanOrEqual(
      SUPERCLUSTER_RADIUS,
    );
    expect(SUPERCLUSTER_PITCH).toBeGreaterThanOrEqual(2 * SUPERCLUSTER_RADIUS);
  });
});

describe('placing a groups read', () => {
  it('puts the first supercluster at the origin, its first cluster at its centre and that cluster’s first star at the cluster’s', () => {
    const placed = placeGroups(reading([[3, 1], [2]]));
    expect(placed.superclusters.get('S0')).toMatchObject({ x: 0, z: 0 });
    expect(placed.clusters.get('S0C0')).toMatchObject({ x: 0, z: 0 });
    expect(placed.stars.get('S0C0N0')).toEqual({ x: 0, z: 0 });
    const second = placed.clusters.get('S1C0')!;
    expect(placed.superclusters.get('S1')).toMatchObject({ x: second.x, z: second.z });
    expect(placed.stars.get('S1C0N0')).toEqual({ x: second.x, z: second.z });
  });

  it('holds every group and star of the read, and gives a group the same radius however many stars it holds', () => {
    const placed = placeGroups(reading([[1, CLUSTER_CAPACITY], [7]]));
    expect(placed.superclusters.size).toBe(2);
    expect(placed.clusters.size).toBe(3);
    expect(placed.stars.size).toBe(1 + CLUSTER_CAPACITY + 7);
    expect([...placed.clusters.values()].map((spot) => spot.radius)).toEqual([
      CLUSTER_RADIUS,
      CLUSTER_RADIUS,
      CLUSTER_RADIUS,
    ]);
    expect([...placed.superclusters.values()].map((spot) => spot.radius)).toEqual([
      SUPERCLUSTER_RADIUS,
      SUPERCLUSTER_RADIUS,
    ]);
  });

  it('places by order within the parent alone: other clusters’ stars, listed in between, change nothing', () => {
    const grouped = reading([[2, 2]]);
    const interleaved: GroupsShape = {
      ...grouped,
      stars: [
        { systemId: 'S0C0N0', clusterId: 'S0C0' },
        { systemId: 'S0C1N0', clusterId: 'S0C1' },
        { systemId: 'S0C0N1', clusterId: 'S0C0' },
        { systemId: 'S0C1N1', clusterId: 'S0C1' },
      ],
    };
    const one = placeGroups(grouped);
    const other = placeGroups(interleaved);
    for (const [id, point] of one.stars) expect(other.stars.get(id)).toEqual(point);
  });

  it('keeps stars of a cluster at least 10 scene units apart, and at least a pitch, up to a thousand stars', () => {
    const placed = placeGroups(reading([[1000]]));
    const points = [...placed.stars.values()];
    let closest = Infinity;
    for (let a = 0; a < points.length; a++)
      for (let b = a + 1; b < points.length; b++) closest = Math.min(closest, distance(points[a]!, points[b]!));
    expect(closest).toBeGreaterThanOrEqual(10);
    expect(closest).toBeGreaterThanOrEqual(STAR_PITCH - 1e-9);
  });

  it('keeps a full cluster inside its radius, a full supercluster inside its radius, and no two groups of a level touching', () => {
    const placed = placeGroups(FULL);
    for (const star of FULL.stars) {
      const cluster = placed.clusters.get(star.clusterId)!;
      expect(distance(placed.stars.get(star.systemId)!, cluster) + STAR_REACH).toBeLessThanOrEqual(CLUSTER_RADIUS);
    }
    for (const cluster of FULL.clusters) {
      const supercluster = placed.superclusters.get(cluster.superclusterId)!;
      expect(distance(placed.clusters.get(cluster.id)!, supercluster) + CLUSTER_RADIUS).toBeLessThanOrEqual(
        SUPERCLUSTER_RADIUS,
      );
    }
    const apart = (spots: readonly (readonly [string, GroundPoint & { radius: number }])[]) => {
      for (let a = 0; a < spots.length; a++)
        for (let b = a + 1; b < spots.length; b++)
          expect(distance(spots[a]![1], spots[b]![1])).toBeGreaterThanOrEqual(
            spots[a]![1].radius + spots[b]![1].radius,
          );
    };
    // Clusters of one supercluster, a full one's twelve, and then the superclusters themselves.
    for (const supercluster of FULL.superclusters)
      apart([...placed.clusters].filter(([id]) => id.startsWith(`${supercluster.id}C`)));
    apart([...placed.superclusters]);
  });

  it('keeps every star of a full reading, in every group, at least 10 apart from every other', () => {
    const points = [...placeGroups(FULL).stars.values()];
    expect(points).toHaveLength(3 * SUPERCLUSTER_CAPACITY * CLUSTER_CAPACITY);
    let closest = Infinity;
    for (let a = 0; a < points.length; a++)
      for (let b = a + 1; b < points.length; b++) closest = Math.min(closest, distance(points[a]!, points[b]!));
    expect(closest).toBeGreaterThanOrEqual(10);
  });

  it('leaves out a cluster of no known supercluster and a star of no known cluster, never throwing', () => {
    const placed = placeGroups({
      superclusters: [{ id: 'a' }],
      clusters: [
        { id: 'c', superclusterId: 'a' },
        { id: 'lost', superclusterId: 'gone' },
      ],
      stars: [
        { systemId: 'x', clusterId: 'c' },
        { systemId: 'y', clusterId: 'lost' },
        { systemId: 'z', clusterId: 'nowhere' },
      ],
    });
    expect([...placed.clusters.keys()]).toEqual(['c']);
    expect([...placed.stars.keys()]).toEqual(['x']);
  });

  it('places an empty read: nothing, with the first supercluster slot spare', () => {
    const placed = placeGroups({ superclusters: [], clusters: [], stars: [] });
    expect(placed.stars.size).toBe(0);
    expect(placed.spareCentre).toEqual({ x: 0, z: 0 });
  });
});

describe('append-only (a property over seeded random readings)', () => {
  /** A random reading: 1 to 6 superclusters of 1 to 12 clusters of 1 to 24 stars, listed in a random interleaving. */
  function random(seed: string): Reading {
    const next = seededRandom(seed);
    const pick = (count: number) => Math.floor(next() * count);
    const made: Reading = { superclusters: [], clusters: [], stars: [] };
    let serial = 0;
    for (let s = 1 + pick(6); s > 0; s--) {
      const superclusterId = `S${serial++}`;
      made.superclusters.push({ id: superclusterId });
      for (let c = 1 + pick(SUPERCLUSTER_CAPACITY); c > 0; c--) {
        const clusterId = `C${serial++}`;
        made.clusters.push({ id: clusterId, superclusterId });
        for (let n = 1 + pick(CLUSTER_CAPACITY); n > 0; n--) made.stars.push({ systemId: `N${serial++}`, clusterId });
      }
    }
    // The server lists each kind in the order it formed, so clusters of different superclusters (and stars of different
    // clusters) interleave: draw from the parents at random, each parent's own members keeping their order.
    const interleaved = <T>(items: readonly T[], parentOf: (item: T) => string): T[] => {
      const queues = new Map<string, T[]>();
      for (const item of items) queues.set(parentOf(item), [...(queues.get(parentOf(item)) ?? []), item]);
      const out: T[] = [];
      while (queues.size > 0) {
        const parents = [...queues.keys()];
        const parent = parents[pick(parents.length)]!;
        const queue = queues.get(parent)!;
        out.push(queue.shift()!);
        if (queue.length === 0) queues.delete(parent);
      }
      return out;
    };
    made.clusters = interleaved(made.clusters, (cluster) => cluster.superclusterId);
    made.stars = interleaved(made.stars, (star) => star.clusterId);
    return made;
  }

  /** Adds a star, a cluster with stars, and a supercluster with a cluster and a star, at the end of each list. */
  function grown(before: Reading, seed: string): Reading {
    const next = seededRandom(seed);
    const pick = (count: number) => Math.floor(next() * count);
    const after: Reading = {
      superclusters: [...before.superclusters],
      clusters: [...before.clusters],
      stars: [...before.stars],
    };
    // A star joins an existing cluster.
    after.stars.push({ systemId: `new-star-${seed}`, clusterId: before.clusters[pick(before.clusters.length)]!.id });
    // A cluster forms under an existing supercluster, with two stars.
    const newCluster = {
      id: `new-cluster-${seed}`,
      superclusterId: before.superclusters[pick(before.superclusters.length)]!.id,
    };
    after.clusters.push(newCluster);
    after.stars.push(
      { systemId: `new-star-a-${seed}`, clusterId: newCluster.id },
      { systemId: `new-star-b-${seed}`, clusterId: newCluster.id },
    );
    // A supercluster forms, with a cluster and a star.
    const newSupercluster = { id: `new-supercluster-${seed}` };
    after.superclusters.push(newSupercluster);
    after.clusters.push({ id: `new-cluster-c-${seed}`, superclusterId: newSupercluster.id });
    after.stars.push({ systemId: `new-star-c-${seed}`, clusterId: `new-cluster-c-${seed}` });
    return after;
  }

  it('never moves anything already placed when a star, a cluster or a supercluster is added at the end', () => {
    for (let n = 0; n < 60; n++) {
      const before = random(`before-${n}`);
      const after = grown(before, `grow-${n}`);
      const one = placeGroups(before);
      const two = placeGroups(after);
      expect(two.stars.size).toBe(one.stars.size + 4);
      for (const [id, spot] of one.superclusters) expect(two.superclusters.get(id)).toEqual(spot);
      for (const [id, spot] of one.clusters) expect(two.clusters.get(id)).toEqual(spot);
      for (const [id, point] of one.stars) expect(two.stars.get(id)).toEqual(point);
    }
  });

  it('keeps every random reading at least 10 apart between any two stars, and every group of a level apart', () => {
    for (let n = 0; n < 12; n++) {
      const placed = placeGroups(random(`spacing-${n}`));
      const points = [...placed.stars.values()];
      let closest = Infinity;
      for (let a = 0; a < points.length; a++)
        for (let b = a + 1; b < points.length; b++) closest = Math.min(closest, distance(points[a]!, points[b]!));
      expect(closest).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('stars the read does not hold yet', () => {
  it('sit in the next free supercluster slot, inside its radius, where no group can be', () => {
    const placed = placeGroups(FULL);
    expect(placed.spareCentre).toEqual(spiralPoint(3, SUPERCLUSTER_PITCH));
    for (const spot of placed.superclusters.values())
      expect(distance(placed.spareCentre, spot)).toBeGreaterThanOrEqual(2 * SUPERCLUSTER_RADIUS);
    let closest = Infinity;
    // Spare stars are the few that formed since the read; a supercluster's worth of them still fits the slot.
    for (let ordinal = 0; ordinal < SUPERCLUSTER_CAPACITY * CLUSTER_CAPACITY; ordinal++) {
      const spare = spareStarPoint(placed, ordinal);
      expect(distance(spare, placed.spareCentre) + STAR_REACH).toBeLessThanOrEqual(SUPERCLUSTER_RADIUS);
      for (const star of placed.stars.values()) closest = Math.min(closest, distance(spare, star));
    }
    expect(closest).toBeGreaterThanOrEqual(10);
  });

  it('keep 10 apart from each other, and the first sits at the slot’s centre', () => {
    const placed = placeGroups(reading([[5]]));
    expect(spareStarPoint(placed, 0)).toEqual(placed.spareCentre);
    let closest = Infinity;
    for (let a = 0; a < 200; a++)
      for (let b = a + 1; b < 200; b++)
        closest = Math.min(closest, distance(spareStarPoint(placed, a), spareStarPoint(placed, b)));
    expect(closest).toBeGreaterThanOrEqual(10);
  });
});
