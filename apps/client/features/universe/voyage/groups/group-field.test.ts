import { BUBBLE_COLOURS } from '../../crossing/crossing-bubble';
import {
  CLEAR,
  CLUMP_DOTS,
  CLUSTER_SLOTS,
  NO_SLOT,
  SHAPE_NAMES,
  SMUDGES,
  SMUDGE_DOTS_EACH,
  THREAD_POINTS,
  clusterPlacesOf,
  groupField,
  shapeOf,
  type ClusterPlace,
  type GroupField,
  type GroupShape,
} from './group-field';
import { CLUSTER_RADIUS, placeGroups, SUPERCLUSTER_CAPACITY, SUPERCLUSTER_RADIUS } from './group-layout';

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

const pointOf = (field: GroupField, at: number): [number, number, number] => [
  field.positions[at * 3]!,
  field.positions[at * 3 + 1]!,
  field.positions[at * 3 + 2]!,
];
const groundDistance = (a: readonly number[], b: ClusterPlace): number => Math.hypot(a[0]! - b.x, a[2]! - b.z);
const indices = (field: GroupField, test: (at: number) => boolean): number[] =>
  Array.from({ length: field.count }, (_, at) => at).filter(test);
const roundedRgb = (field: GroupField, at: number): string =>
  [0, 1, 2].map((channel) => Math.round(field.colours[at * 3 + channel]! * 255)).join(',');
const hexRgb = (hex: string): string => [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16)).join(',');

const isGlow = (field: GroupField) => (at: number) => field.glows[at] === 1;
const isSmudge = (field: GroupField) => (at: number) => field.smudges[at] === 1;
const isThread = (field: GroupField) => (at: number) => field.threads[at] === 1;

describe('a supercluster drawn as points', () => {
  const six = placesOf(SUPERCLUSTER_CAPACITY);
  const field = groupField('science', six);

  it('stands a supercluster’s clusters at the layout’s six places, the first at the middle', () => {
    expect(CLUSTER_SLOTS).toHaveLength(SUPERCLUSTER_CAPACITY);
    six.forEach((place, at) => {
      expect(place.x).toBeCloseTo(CLUSTER_SLOTS[at]!.x, 9);
      expect(place.z).toBeCloseTo(CLUSTER_SLOTS[at]!.z, 9);
    });
    expect(CLUSTER_SLOTS[0]).toEqual({ x: 0, z: 0 });
    expect(Math.hypot(six[1]!.x, six[1]!.z)).toBeCloseTo((2 * CLUSTER_RADIUS + 10) / SUPERCLUSTER_RADIUS, 5);
  });

  it('is the same points in the same places for no cluster, one and six: nothing drawn shows how much was read', () => {
    const fields = [0, 1, 2, 6].map((count) => groupField('science', placesOf(count)));
    for (const other of fields) {
      expect(other.count).toBe(field.count);
      expect(Array.from(other.positions)).toEqual(Array.from(field.positions));
      expect(Array.from(other.glows)).toEqual(Array.from(field.glows));
      expect(Array.from(other.smudges)).toEqual(Array.from(field.smudges));
      expect(Array.from(other.slots)).toEqual(Array.from(field.slots));
    }
    // What differs is which clumps are lit: one glow for each cluster there is, and none for none.
    fields.forEach((other, at) => {
      const lit = indices(other, (point) => other.glows[point] === 1 && other.mine[point] === 1);
      expect(lit).toHaveLength([0, 1, 2, 6][at]!);
    });
  });

  it('is the same field for the same id, and another for another id', () => {
    expect(Array.from(groupField('science', six).positions)).toEqual(Array.from(field.positions));
    expect(Array.from(groupField('history', six).positions)).not.toEqual(Array.from(field.positions));
  });

  it('lies in a ball of radius 1, as arrays a Points can take', () => {
    expect(field.positions).toHaveLength(field.count * 3);
    expect(field.colours).toHaveLength(field.count * 3);
    for (const array of [field.ranks, field.sizes, field.glows, field.mine, field.smudges, field.threads, field.slots])
      expect(array).toHaveLength(field.count);
    for (let at = 0; at < field.count; at += 1) {
      const [x, y, z] = pointOf(field, at);
      expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(1 + 1e-6);
    }
    expect(field.count).toBeLessThan(12_000);
  });

  it('is made of the threads’ dots, the clumps and the smudges, in those numbers', () => {
    expect(indices(field, isThread(field))).toHaveLength(THREAD_POINTS);
    expect(field.parts.threadPoints).toBe(THREAD_POINTS);
    expect(field.parts.smudges).toBe(SMUDGES * SUPERCLUSTER_CAPACITY);
    expect(field.count).toBe(
      THREAD_POINTS + field.parts.clumps * (1 + CLUMP_DOTS) + field.parts.smudges * (1 + SMUDGE_DOTS_EACH),
    );
    expect(indices(field, (at) => isGlow(field)(at) && !isSmudge(field)(at))).toHaveLength(field.parts.clumps);
    // The mock's clumps along the threads are there, as well as the one at each place and the middle.
    expect(field.parts.clumps).toBeGreaterThan(SUPERCLUSTER_CAPACITY + 20);
  });

  it('runs a thread through every cluster place, whether a cluster stands there or not', () => {
    const lone = groupField('science', placesOf(1));
    const threadDots = indices(lone, isThread(lone)).map((at) => pointOf(lone, at));
    for (const place of CLUSTER_SLOTS) {
      const near = threadDots.filter((point) => groundDistance(point, place) < 0.04 && Math.abs(point[1]) < 0.05);
      expect(near.length).toBeGreaterThan(5);
    }
  });

  it('lights a clump at each place a cluster stands, on the place itself, and lights nothing else', () => {
    const two = groupField('science', placesOf(2));
    const lit = indices(two, (at) => two.mine[at] === 1);
    expect(new Set(lit.map((at) => two.slots[at]))).toEqual(new Set([0, 1]));
    const litGlows = lit.filter(isGlow(two));
    expect(litGlows.map((at) => two.slots[at]).sort()).toEqual([0, 1]);
    for (const at of litGlows) {
      const place = CLUSTER_SLOTS[two.slots[at]!]!;
      const [x, y, z] = pointOf(two, at);
      expect([x, y, z].map((value) => Math.round(value * 1e6) / 1e6)).toEqual(
        [place.x, 0, place.z].map((value) => Math.round(value * 1e6) / 1e6),
      );
    }
  });

  it('glows a lit clump over a full cluster’s stars, never narrower than the same clump unlit, whatever the shape', () => {
    for (const id of Object.values(idsOfEveryShape())) {
      const lit = groupField(id, placesOf(SUPERCLUSTER_CAPACITY));
      const unlit = groupField(id, []);
      for (const at of indices(lit, (point) => lit.glows[point] === 1 && lit.mine[point] === 1)) {
        expect(lit.sizes[at]! * SUPERCLUSTER_RADIUS).toBeGreaterThan(CLUSTER_RADIUS * 0.8);
        expect(lit.sizes[at]!).toBeGreaterThanOrEqual(unlit.sizes[at]!);
      }
    }
  });

  it('never stands a scenery clump where a cluster’s stars could be', () => {
    const scenery = indices(field, (at) => isGlow(field)(at) && !isSmudge(field)(at) && field.slots[at] === NO_SLOT);
    expect(scenery.length).toBeGreaterThan(20);
    for (const at of scenery)
      for (const place of CLUSTER_SLOTS)
        expect(groundDistance(pointOf(field, at), place)).toBeGreaterThanOrEqual(CLEAR);
    expect(CLEAR).toBeGreaterThan(CLUSTER_RADIUS / SUPERCLUSTER_RADIUS);
  });

  it('puts a cluster’s smudges round its place, past where its farthest star could stand, and never on another place’s stars', () => {
    const smudgeGlows = indices(field, (at) => isGlow(field)(at) && isSmudge(field)(at));
    expect(smudgeGlows).toHaveLength(SMUDGES * SUPERCLUSTER_CAPACITY);
    let clearOfOthers = 0;
    for (const at of smudgeGlows) {
      const slot = field.slots[at]!;
      const point = pointOf(field, at);
      // A full cluster's farthest star stands 29.1 out.
      expect(groundDistance(point, CLUSTER_SLOTS[slot]!) * SUPERCLUSTER_RADIUS).toBeGreaterThan(30);
      expect(groundDistance(point, CLUSTER_SLOTS[slot]!) * SUPERCLUSTER_RADIUS).toBeLessThan(CLUSTER_RADIUS * 2);
      if (CLUSTER_SLOTS.every((place, index) => index === slot || groundDistance(point, place) >= CLEAR))
        clearOfOthers += 1;
    }
    // A few tries each find a clear spot for nearly all of them; the count is kept whatever.
    expect(clearOfOthers / smudgeGlows.length).toBeGreaterThan(0.95);
    // Each cluster place has the same number.
    for (let slot = 0; slot < SUPERCLUSTER_CAPACITY; slot += 1)
      expect(smudgeGlows.filter((at) => field.slots[at] === slot)).toHaveLength(SMUDGES);
  });

  it('runs a thread and lights a clump for a cluster past the six the layout is proven for', () => {
    const seven = placesOf(SUPERCLUSTER_CAPACITY + 1);
    const grown = groupField('science', seven);
    expect(grown.places).toHaveLength(SUPERCLUSTER_CAPACITY + 1);
    const lit = indices(grown, (at) => grown.mine[at] === 1 && grown.glows[at] === 1);
    expect(lit.map((at) => grown.slots[at]!)).toContain(SUPERCLUSTER_CAPACITY);
  });

  it('has four shapes, chosen by the id alone, all of them in use', () => {
    expect(SHAPE_NAMES).toEqual(['round', 'wall', 'plume', 'fan']);
    expect(shapeOf('science')).toBe(shapeOf('science'));
    expect(field.shape).toBe(shapeOf('science'));
    const seen = new Set<number>();
    for (let at = 0; at < 200; at += 1) seen.add(shapeOf(`group-${at}`));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });

  it('gives a plume taller threads than a fan', () => {
    const ids = idsOfEveryShape();
    const height = (id: string): number => {
      const shaped = groupField(id, []);
      const ys = indices(shaped, isThread(shaped)).map((at) => Math.abs(shaped.positions[at * 3 + 1]!));
      return ys.reduce((sum, y) => sum + y, 0) / ys.length;
    };
    expect(height(ids[2])).toBeGreaterThan(height(ids[3]) * 1.3);
  });

  it('draws the clumps in the mock’s warm light whatever the shape, yours warmer, and the smudges violet', () => {
    const ids = idsOfEveryShape();
    const warm = new Set(BUBBLE_COLOURS.map(hexRgb));
    for (const id of Object.values(ids)) {
      const shaped = groupField(id, placesOf(1));
      const scenery = indices(shaped, (at) => !isThread(shaped)(at) && !isSmudge(shaped)(at) && shaped.mine[at] === 0);
      for (const at of scenery) expect(warm.has(roundedRgb(shaped, at))).toBe(true);
    }
    const smudge = indices(field, isSmudge(field)).find(isGlow(field))!;
    const red = field.colours[smudge * 3]!;
    const blue = field.colours[smudge * 3 + 2]!;
    expect(blue).toBeGreaterThan(red);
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

  it('sizes a dot as a few points and a glow as a small share of the radius', () => {
    for (let at = 0; at < field.count; at += 1) {
      if (field.glows[at] === 1) {
        expect(field.sizes[at]!).toBeGreaterThan(0.005);
        expect(field.sizes[at]!).toBeLessThan(0.25);
      } else {
        expect(field.sizes[at]!).toBeGreaterThan(0.3);
        expect(field.sizes[at]!).toBeLessThan(2.2);
      }
    }
  });
});
