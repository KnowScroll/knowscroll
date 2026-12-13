import { createGroupPulls } from './group-pull';
import { bendAt, onLettingGo, pullGoal, type PullingPlace } from '../ship-gravity';
import type { GroupsOnScreen } from '../voyage-control';

const VIEW = { width: 390, height: 844 };
const seen = (
  superclusters: GroupsOnScreen['superclusters'],
  clusters: GroupsOnScreen['clusters'],
): GroupsOnScreen => ({
  superclusters,
  clusters,
});
const disc = (id: string, x: number, y: number, radiusPx = 30) => ({ id, x, y, radiusPx });

describe('the groups the ship can be drawn into', () => {
  it('are the superclusters at the web and the clusters at a supercluster, and nothing at any other stop', () => {
    const groups = createGroupPulls();
    const on = seen([disc('s1', 100, 300), disc('s2', 250, 400)], [disc('c1', 120, 320)]);
    expect(groups.update(on, 'web', VIEW).map((target) => [target.id, target.level])).toEqual([
      ['s1', 'supercluster'],
      ['s2', 'supercluster'],
    ]);
    expect(groups.update(on, 'supercluster', VIEW).map((target) => [target.id, target.level])).toEqual([
      ['c1', 'cluster'],
    ]);
    for (const stop of ['outer', 'cluster', 'universe', 'galaxy', 'star', 'planet', 'ground'] as const)
      expect(groups.update(on, stop, VIEW)).toEqual([]);
    expect(groups.update(null, 'web', VIEW)).toEqual([]);
  });

  it('keeps off the stage’s edge as the group buttons do: a centre off the screen is not a place to reach', () => {
    const groups = createGroupPulls();
    const on = seen([disc('in', 10, 10), disc('left', -1, 300), disc('below', 100, 845), disc('right', 391, 300)], []);
    expect(groups.update(on, 'web', VIEW).map((target) => target.id)).toEqual(['in']);
  });

  it('say which level an id is, among the last update’s targets', () => {
    const groups = createGroupPulls();
    groups.update(seen([disc('s1', 100, 300)], [disc('c1', 120, 320)]), 'supercluster', VIEW);
    expect(groups.levelOf('c1')).toBe('cluster');
    expect(groups.levelOf('s1')).toBeUndefined();
    expect(groups.levelOf('a-star')).toBeUndefined();
  });

  it('pull as a star does: bent toward from afar, caught within 70 points of the edge, drawn in within 125', () => {
    const groups = createGroupPulls();
    const [target] = groups.update(seen([disc('s1', 200, 400, 20)], []), 'web', VIEW);
    const place: PullingPlace = { id: target!.id, x: target!.x, y: target!.y, pull: target!.pull };
    expect(bendAt(place, { x: 200, y: 520 })).toBeGreaterThan(0.05);
    const goal = pullGoal({ x: 200, y: 520 }, [place], null);
    expect(goal.candidate).toBe('s1');
    expect(goal.y).toBeLessThan(520);
    expect(onLettingGo(target!.pull, 89)).toBe('go');
    expect(onLettingGo(target!.pull, 100)).toBe('fall');
    expect(onLettingGo(target!.pull, 150)).toBe('stay');
  });

  it('give a place far from every group no pull at all, so a ship let go there does nothing', () => {
    const groups = createGroupPulls();
    const [target] = groups.update(seen([disc('s1', 60, 160, 10)], []), 'web', VIEW);
    const place: PullingPlace = { id: target!.id, x: target!.x, y: target!.y, pull: target!.pull };
    const far = { x: 330, y: 700 };
    expect(pullGoal(far, [place], null).candidate).toBeNull();
    expect(onLettingGo(target!.pull, Math.hypot(far.x - 60, far.y - 160))).toBe('stay');
  });

  it('reuse one array and its targets, so a frame at a group stop allocates none of its own', () => {
    const groups = createGroupPulls();
    const first = groups.update(seen([disc('s1', 100, 300, 12)], []), 'web', VIEW);
    const target = first[0]!;
    const second = groups.update(seen([disc('s1', 104, 296, 12)], []), 'web', VIEW);
    expect(second).toBe(first);
    expect(second[0]).toBe(target);
    expect(target.x).toBe(104);
    // The pull of one size is made once.
    expect(second[0]!.pull).toBe(target.pull);
    const third = groups.update(seen([disc('s1', 110, 300, 12)], []), 'web', VIEW);
    expect(third[0]!.pull).toBe(target.pull);
  });

  it('stand where the buttons stand: each centre moved by its shift, and a group with none stays on its centre', () => {
    const groups = createGroupPulls();
    const shifts = new Map([['a', { dx: 12, dy: -7 }]]);
    const targets = groups.update(seen([disc('a', 100, 300), disc('b', 140, 310)], []), 'web', VIEW, shifts);
    expect(targets.map((target) => [target.id, target.x, target.y])).toEqual([
      ['a', 112, 293],
      ['b', 140, 310],
    ]);
    // Told again with none, they are back on their centres.
    expect(groups.update(seen([disc('a', 100, 300)], []), 'web', VIEW)[0]).toMatchObject({ x: 100, y: 300 });
  });

  it('count a disc wider than the most a group may count by that most, in one pull', () => {
    const groups = createGroupPulls();
    const [wide] = groups.update(seen([disc('a', 100, 300, 500)], []), 'web', VIEW);
    const wideTwo = groups.update(seen([disc('a', 100, 300, 900)], []), 'web', VIEW)[0]!;
    expect(wide!.pull.size).toBe(36);
    expect(wideTwo.pull).toBe(wide!.pull);
  });

  it('shrink when a frame has fewer groups on the stage than the one before', () => {
    const groups = createGroupPulls();
    groups.update(seen([disc('a', 10, 10), disc('b', 50, 50), disc('c', 90, 90)], []), 'web', VIEW);
    expect(groups.update(seen([disc('b', 50, 50)], []), 'web', VIEW).map((target) => target.id)).toEqual(['b']);
  });
});
