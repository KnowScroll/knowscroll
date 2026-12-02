import type { GroupOnScreen, GroupsOnScreen } from '../voyage-control';
import { clusterToStepIn, groupsMoved, nearestGroup } from './group-screen';

const at = (id: string, x: number, y: number): GroupOnScreen => ({ id, x, y, radiusPx: 30 });
const seen: GroupsOnScreen = { superclusters: [at('S', 50, 50)], clusters: [at('c1', 100, 400), at('c2', 300, 300)] };

describe('the group nearest a point', () => {
  it('is the one whose centre is nearest', () => {
    expect(nearestGroup(seen.clusters, 120, 380)?.id).toBe('c1');
    expect(nearestGroup(seen.clusters, 280, 320)?.id).toBe('c2');
  });

  it('is nothing for none', () => {
    expect(nearestGroup([], 0, 0)).toBeUndefined();
  });
});

describe('the cluster one step in from a supercluster', () => {
  it('is the one nearest the middle of the screen, or the pinch', () => {
    expect(clusterToStepIn('supercluster', seen, 195, 422)).toEqual({ level: 'cluster', id: 'c1' });
    expect(clusterToStepIn('supercluster', seen, 290, 310)).toEqual({ level: 'cluster', id: 'c2' });
  });

  it('is nothing at any other stop, or before a frame has told where they are', () => {
    expect(clusterToStepIn('cluster', seen, 195, 422)).toBeUndefined();
    expect(clusterToStepIn('web', seen, 195, 422)).toBeUndefined();
    expect(clusterToStepIn('supercluster', null, 195, 422)).toBeUndefined();
    expect(clusterToStepIn('supercluster', { superclusters: [], clusters: [] }, 195, 422)).toBeUndefined();
  });
});

describe('whether the groups moved', () => {
  it('says so when a centre moved half a point or more, or a group came or went', () => {
    expect(groupsMoved(seen, seen)).toBe(false);
    expect(groupsMoved(seen, { ...seen, clusters: [at('c1', 100.2, 400), at('c2', 300, 300)] })).toBe(false);
    expect(groupsMoved(seen, { ...seen, clusters: [at('c1', 101, 400), at('c2', 300, 300)] })).toBe(true);
    expect(groupsMoved(seen, { ...seen, clusters: [at('c1', 100, 400)] })).toBe(true);
    expect(groupsMoved(seen, { ...seen, superclusters: [{ ...at('S', 50, 50), radiusPx: 31 }] })).toBe(true);
  });

  it('says so when they start or stop being told', () => {
    expect(groupsMoved(null, null)).toBe(false);
    expect(groupsMoved(null, seen)).toBe(true);
    expect(groupsMoved(seen, null)).toBe(true);
  });
});
