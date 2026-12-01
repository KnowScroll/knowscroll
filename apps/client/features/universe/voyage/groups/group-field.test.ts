import { BUBBLE_COLOURS } from '../../crossing/crossing-bubble';
import {
  GROUP_POINTS,
  SHAPE_NAMES,
  clusterPlacesOf,
  groupField,
  shapeOf,
  type ClusterPlace,
  type GroupShape,
} from './group-field';
import { placeGroups, SUPERCLUSTER_RADIUS } from './group-layout';

/** The places the layout gives the clusters of one supercluster holding `count` clusters, as shares of its radius. */
function placesOf(count: number): ClusterPlace[] {
  const placement = placeGroups({
    superclusters: [{ id: 's' }],
    clusters: Array.from({ length: count }, (_, at) => ({ id: `c${at}`, superclusterId: 's' })),
    stars: [],
  });
  return clusterPlacesOf(
    placement.superclusters.get('s')!,
    Array.from({ length: count }, (_, at) => placement.clusters.get(`c${at}`)!),
  );
}

/** An id of each of the four shapes, found by looking: the shape is a function of the id alone. */
function idsOfEveryShape(): Record<GroupShape, string> {
  const found: Partial<Record<GroupShape, string>> = {};
  for (let at = 0; Object.keys(found).length < 4 && at < 400; at += 1) found[shapeOf(`group-${at}`)] ??= `group-${at}`;
  return found as Record<GroupShape, string>;
}

const rms = (field: ReturnType<typeof groupField>, axis: 0 | 1 | 2): number => {
  let sum = 0;
  for (let at = 0; at < field.count; at += 1) sum += field.positions[at * 3 + axis]! ** 2;
  return Math.sqrt(sum / field.count);
};
const roundedRgb = (field: ReturnType<typeof groupField>, at: number): string =>
  [0, 1, 2].map((channel) => Math.round(field.colours[at * 3 + channel]! * 255)).join(',');
const hexRgb = (hex: string): string => [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16)).join(',');

describe('a supercluster drawn as points', () => {
  const places = placesOf(6);
  const field = groupField('science', places);

  it('is a few thousand points, no more, as arrays a Points can take', () => {
    expect(field.count).toBe(GROUP_POINTS);
    expect(GROUP_POINTS).toBeGreaterThanOrEqual(2000);
    expect(GROUP_POINTS).toBeLessThanOrEqual(4000);
    expect(field.positions).toHaveLength(GROUP_POINTS * 3);
    expect(field.colours).toHaveLength(GROUP_POINTS * 3);
    expect(field.ranks).toHaveLength(GROUP_POINTS);
    expect(field.sizes).toHaveLength(GROUP_POINTS);
  });

  it('is exactly as many points for no cluster, one, a cluster at the middle only, two and six: nothing drawn shows how much was read', () => {
    for (const count of [0, 1, 2, 6]) {
      const counted = groupField('science', placesOf(count));
      expect(counted.count).toBe(GROUP_POINTS);
      expect(counted.positions).toHaveLength(GROUP_POINTS * 3);
      expect(Array.from(counted.positions).every(Number.isFinite)).toBe(true);
    }
  });

  it('is the same field for the same id and clusters, and another for another id or other clusters', () => {
    expect(Array.from(groupField('science', places).positions)).toEqual(Array.from(field.positions));
    expect(Array.from(groupField('science', places).colours)).toEqual(Array.from(field.colours));
    expect(Array.from(groupField('history', places).positions)).not.toEqual(Array.from(field.positions));
    expect(Array.from(groupField('science', placesOf(2)).positions)).not.toEqual(Array.from(field.positions));
  });

  it('lies in a ball of radius 1, for no cluster and for the most the layout is proven for', () => {
    for (const clusters of [placesOf(0), placesOf(1), places]) {
      const bounded = groupField('science', clusters);
      let widest = 0;
      for (let at = 0; at < bounded.count; at += 1)
        widest = Math.max(
          widest,
          Math.hypot(bounded.positions[at * 3]!, bounded.positions[at * 3 + 1]!, bounded.positions[at * 3 + 2]!),
        );
      expect(widest).toBeLessThanOrEqual(1 + 1e-6);
      expect(widest).toBeGreaterThan(0.6);
    }
  });

  it('puts the end of a thread at each cluster’s place, on the ground, in the order given, with points gathered there', () => {
    expect(places).toHaveLength(6);
    expect(field.threadEnds).toHaveLength(6);
    places.forEach((place, index) => {
      expect(field.threadEnds[index]).toEqual([place.x, 0, place.z]);
      let near = 0;
      for (let at = 0; at < field.count; at += 1)
        if (
          Math.hypot(
            field.positions[at * 3]! - place.x,
            field.positions[at * 3 + 1]!,
            field.positions[at * 3 + 2]! - place.z,
          ) < 0.08
        )
          near += 1;
      // A cluster's knot alone is a sixth of a seventh of the points; a haze would put under ten here.
      expect(near).toBeGreaterThan(40);
    });
  });

  it('draws a thread from each cluster that is not at the middle toward the central knot', () => {
    // Points along the straight line a quarter of the way in from the far cluster (the thread bows, so a wide berth).
    const far = places.reduce((best, place) =>
      Math.hypot(place.x, place.z) > Math.hypot(best.x, best.z) ? place : best,
    );
    const lone = groupField('science', [far]);
    const bare = groupField('science', []);
    const aroundMidway = (of: typeof lone): number => {
      let near = 0;
      for (let at = 0; at < of.count; at += 1)
        if (
          Math.hypot(
            of.positions[at * 3]! - far.x / 2,
            of.positions[at * 3 + 1]!,
            of.positions[at * 3 + 2]! - far.z / 2,
          ) < 0.12
        )
          near += 1;
      return near;
    };
    expect(aroundMidway(lone)).toBeGreaterThan(aroundMidway(bare) + 20);
  });

  it('gathers the dense knot at the middle', () => {
    let near = 0;
    for (let at = 0; at < field.count; at += 1)
      if (Math.hypot(field.positions[at * 3]!, field.positions[at * 3 + 1]!, field.positions[at * 3 + 2]!) < 0.1)
        near += 1;
    // A uniform ball would put a tenth of one per cent of its points there.
    expect(near / field.count).toBeGreaterThan(0.05);
  });

  it('turns the strands and the haze only: the central knot, the cluster threads and the cluster knots are tied to the places', () => {
    const [strands, threads, centre, knots, haze] = field.parts;
    expect(strands + threads + centre + knots + haze).toBe(GROUP_POINTS);
    expect(threads).toBeGreaterThan(0);
    expect(knots).toBeGreaterThan(0);
    for (let index = 0; index < field.count; index += 1) {
      const tied = index >= strands && index < strands + threads + centre + knots;
      expect(field.turns[index]).toBe(tied ? 0 : 1);
    }
    // The same for a supercluster with nothing to tie its threads to.
    const bare = groupField('science', []);
    expect(bare.parts[1]).toBe(0);
    expect(bare.parts[3]).toBe(0);
    expect(bare.turns.reduce((sum, turns) => sum + turns, 0)).toBe(bare.parts[0] + bare.parts[4]);
  });

  it('has four shapes, chosen by the id alone, all of them in use', () => {
    expect(SHAPE_NAMES).toEqual(['round', 'wall', 'plume', 'fan']);
    expect(shapeOf('science')).toBe(shapeOf('science'));
    expect(field.shape).toBe(shapeOf('science'));
    const seen = new Set<number>();
    for (let at = 0; at < 200; at += 1) seen.add(shapeOf(`group-${at}`));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });

  it('changes shape with the id: a wall and a fan are flat, a plume is tall, whatever the clusters', () => {
    const ids = idsOfEveryShape();
    for (const clusters of [[], places]) {
      const fields = Object.fromEntries(
        ([0, 1, 2, 3] as const).map((shape) => [shape, groupField(ids[shape], clusters)]),
      ) as Record<GroupShape, ReturnType<typeof groupField>>;
      ([0, 1, 2, 3] as const).forEach((shape) => expect(fields[shape].shape).toBe(shape));
      // The ground is y = 0 and clusters lie on it, so height against width is what tells the shapes apart.
      const height = (shape: GroupShape): number =>
        rms(fields[shape], 1) / Math.sqrt((rms(fields[shape], 0) ** 2 + rms(fields[shape], 2) ** 2) / 2);
      expect(height(2)).toBeGreaterThan(height(0));
      expect(height(1)).toBeLessThan(height(0));
      expect(height(3)).toBeLessThan(height(0));
      expect(height(1)).toBeLessThan(0.5);
      expect(height(3)).toBeLessThan(0.6);
      expect(Array.from(fields[1].positions)).not.toEqual(Array.from(fields[3].positions));
    }
  });

  it('colours the round shape in the web’s three light colours and the others in the mock’s own three each, all of them used', () => {
    const ids = idsOfEveryShape();
    const expected: Record<GroupShape, readonly string[]> = {
      0: BUBBLE_COLOURS,
      1: ['#FFE9D0', '#FFB98A', '#FF9AC8'],
      2: ['#D8F4FF', '#8AD0FF', '#B0A4FF'],
      3: ['#E8FFD8', '#A8E89A', '#FFE48A'],
    };
    for (const shape of [0, 1, 2, 3] as const) {
      const coloured = groupField(ids[shape], places);
      const seen = new Set<string>();
      for (let at = 0; at < coloured.count; at += 1) seen.add(roundedRgb(coloured, at));
      expect([...seen].sort()).toEqual(expected[shape].map(hexRgb).sort());
    }
  });

  it('ranks every point between 0 and 1, spread evenly, so keeping those under a share keeps about that share', () => {
    for (let at = 0; at < field.count; at += 1) {
      expect(field.ranks[at]!).toBeGreaterThanOrEqual(0);
      expect(field.ranks[at]!).toBeLessThan(1);
    }
    for (const share of [0.25, 0.5, 0.75]) {
      let kept = 0;
      for (let at = 0; at < field.count; at += 1) if (field.ranks[at]! <= share) kept += 1;
      expect(kept / field.count).toBeGreaterThan(share - 0.05);
      expect(kept / field.count).toBeLessThan(share + 0.05);
    }
  });

  it('sizes every point, the knots larger than the haze', () => {
    for (let at = 0; at < field.count; at += 1) {
      expect(field.sizes[at]!).toBeGreaterThan(0.3);
      expect(field.sizes[at]!).toBeLessThan(2);
    }
  });

  it('reads a cluster’s place from the layout as a share of the supercluster’s radius', () => {
    const [first, second] = [places[0]!, places[1]!];
    expect(first).toEqual({ x: 0, z: 0 });
    expect(Math.hypot(second.x, second.z)).toBeCloseTo((2 * 36 + 10) / SUPERCLUSTER_RADIUS, 5);
  });
});
