import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseMapSession } from '../universe-session';
import { placeGroups } from './groups/group-layout';
import { indexGroups, type GroupsRead } from './groups/group-view';
import type { GroupStop, Stop } from './ladder';
import { createOuterStop } from './outer/outer-stop';
import type { GroupOnScreen, VoyageControl, VoyageGroups } from './voyage-control';
import { createVoyageController, type VoyageInputs } from './voyage-controller';

/** The steps in and out between the web, a supercluster, a cluster and a star, for an account with groups (#871). */

let mockControl: VoyageControl | undefined;
jest.mock('./voyage-loader', () => ({
  loadVoyageRenderer: (control: VoyageControl) => {
    mockControl = control;
    return () => Promise.reject(new Error('no renderer in a unit test'));
  },
}));

const size = { width: 390, height: 844 };
// Two clusters in supercluster S (c1, c2), one in T (c3).
const read: GroupsRead = {
  superclusters: [
    { id: 'S', name: 'Sciences' },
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
const groupsFor = (inView: GroupStop): VoyageGroups => ({
  index: indexGroups(read)!,
  placement: placeGroups(read),
  inView,
});
const spot = (id: string, x: number, y: number): GroupOnScreen => ({ id, x, y, radiusPx: 40 });
const star: SpaceAnchor = {
  id: 'star',
  kind: 'system',
  name: 'star',
  systemId: null,
  x: 200,
  y: 380,
  radiusPx: 10,
  visible: true,
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** A stage at `stop` of the whole universe, with groups; the store is the real one, so what a step does shows in it. */
function stageAt(stop: Extract<Stop, 'web' | 'supercluster' | 'cluster'>, group: GroupStop) {
  const calls: string[] = [];
  const session = {
    focus: (id: string) => (calls.push(`focus ${id}`), true),
    up: () => (calls.push('up'), true),
    land: () => (calls.push('land'), true),
    camera: () => (calls.push('camera'), true),
  } as unknown as UniverseMapSession;
  const outer = createOuterStop();
  outer.allowWeb(true);
  outer.allowGroups(true);
  if (stop === 'web') outer.enterWeb();
  else outer.enterGroup(group);
  const placeGroupsHere = groupsFor(group);
  const lines: string[] = [];
  const inputs = (): VoyageInputs => ({
    session,
    view: { kind: 'universe' },
    target: {
      stop,
      ...(stop === 'web' ? {} : { groupId: group.id }),
      systemId: null,
      planetId: null,
      regionId: null,
    },
    size,
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: false,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
    onGesture: (line) => lines.push(line),
    outer,
    web: true,
    placeGroups: placeGroupsHere,
  });
  const controller = createVoyageController(inputs());
  const control = mockControl!;
  controller.setAnchors([star]);
  const frame = (groups: { superclusters?: GroupOnScreen[]; clusters?: GroupOnScreen[] } | null) =>
    control.afterFrame?.({
      dt: 1 / 30,
      flying: false,
      globe: null,
      size,
      programs: 0,
      groups: groups === null ? null : { superclusters: groups.superclusters ?? [], clusters: groups.clusters ?? [] },
    });
  return { controller, outer, calls, lines, frame };
}

// Touch plumbing for one pinch, as the existing outer-stop specs drive it: two fingers `from` apart, spread (or closed) to `to`.
function pinchAt(
  controller: ReturnType<typeof createVoyageController>,
  x: number,
  y: number,
  from: number,
  to: number,
) {
  const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
  const event = (down: readonly { id: number; x: number; y: number }[], time: number) => {
    const touchBank: object[] = [];
    for (const touch of down)
      touchBank[touch.id] = {
        touchActive: true,
        startPageX: touch.x,
        startPageY: touch.y,
        startTimeStamp: time,
        currentPageX: touch.x,
        currentPageY: touch.y,
        currentTimeStamp: time,
        previousPageX: touch.x,
        previousPageY: touch.y,
        previousTimeStamp: time,
      };
    return {
      nativeEvent: {
        touches: down.map((touch) => ({ identifier: String(touch.id), pageX: touch.x, pageY: touch.y })),
        changedTouches: [],
        pageX: down[0]?.x ?? 0,
        pageY: down[0]?.y ?? 0,
      },
      touchHistory: {
        touchBank,
        numberActiveTouches: down.length,
        indexOfSingleActiveTouch: down.length === 1 ? down[0]!.id : -1,
        mostRecentTimeStamp: time,
      },
    } as never;
  };
  const apart = (half: number) => [
    { id: 0, x: x - half, y },
    { id: 1, x: x + half, y },
  ];
  handlers['onResponderGrant']!(event(apart(from), 16));
  handlers['onResponderStart']!(event(apart(from), 32));
  handlers['onResponderMove']!(event(apart(to), 48));
  handlers['onResponderEnd']!(event([{ id: 1, x: x + to, y }], 64));
  handlers['onResponderEnd']!(event([], 80));
  handlers['onResponderRelease']!(event([], 96));
}

const supercluster = (id: string): GroupStop => ({ level: 'supercluster', id });
const cluster = (id: string): GroupStop => ({ level: 'cluster', id });

describe('one step out with groups', () => {
  it('goes from a cluster to its supercluster, and from a supercluster to the web, by - and a wheel notch out', () => {
    const fromCluster = stageAt('cluster', cluster('c2'));
    expect(fromCluster.controller.key('-')).toBe(true);
    expect(fromCluster.outer.getState()).toMatchObject({ web: false, on: false, group: supercluster('S') });
    expect(fromCluster.lines.at(-1)).toBe('out to Sciences');
    const fromSuper = stageAt('supercluster', supercluster('T'));
    fromSuper.controller.wheel(100);
    expect(fromSuper.outer.getState()).toMatchObject({ web: true, on: false });
    // Neither asked the session for anything: no star was left.
    expect(fromCluster.calls).toEqual([]);
    expect(fromSuper.calls).toEqual([]);
  });

  it('goes the same way on a pinch out let go: a cluster to its supercluster, a supercluster to the web', () => {
    const fromCluster = stageAt('cluster', cluster('c3'));
    pinchAt(fromCluster.controller, 195, 300, 80, 10);
    expect(fromCluster.outer.getState().group).toEqual(supercluster('T'));
    const fromSuper = stageAt('supercluster', supercluster('S'));
    pinchAt(fromSuper.controller, 195, 300, 80, 10);
    expect(fromSuper.outer.getState()).toMatchObject({ web: true, on: false });
    expect(fromCluster.calls).toEqual([]);
    expect(fromSuper.calls).toEqual([]);
  });
});

describe('one step in with groups', () => {
  it('goes from the web to the home supercluster, never to a kept cluster, by +, = and a wheel notch in', () => {
    for (const act of [
      (s: ReturnType<typeof stageAt>) => s.controller.key('+'),
      (s: ReturnType<typeof stageAt>) => s.controller.key('='),
      (s: ReturnType<typeof stageAt>) => s.controller.wheel(-100),
    ]) {
      // The group in view is a kept cluster, c2: the step in lands in its supercluster, S.
      const stage = stageAt('web', cluster('c2'));
      act(stage);
      expect(stage.outer.getState()).toMatchObject({ web: false, on: false, group: supercluster('S') });
      expect(stage.lines.at(-1)).toBe('in to Sciences');
      expect(stage.calls).toEqual([]);
    }
  });

  it('goes from a supercluster to the cluster nearest the middle of the screen', () => {
    const stage = stageAt('supercluster', supercluster('S'));
    stage.frame({ clusters: [spot('c1', 100, 400), spot('c2', 300, 300)] });
    stage.controller.key('+');
    expect(stage.outer.getState().group).toEqual(cluster('c1'));
    expect(stage.lines.at(-1)).toBe('in to Earth');
    expect(stage.calls).toEqual([]);
  });

  it('goes from a supercluster to the cluster under a pinch in, not the one nearest the middle', () => {
    const stage = stageAt('supercluster', supercluster('S'));
    stage.frame({ clusters: [spot('c1', 100, 400), spot('c2', 300, 300)] });
    pinchAt(stage.controller, 300, 300, 30, 80);
    expect(stage.outer.getState().group).toEqual(cluster('c2'));
    expect(stage.calls).toEqual([]);
  });

  it('goes nowhere from a supercluster before a frame has told where the clusters are', () => {
    const stage = stageAt('supercluster', supercluster('S'));
    stage.controller.key('+');
    // With no cluster known, the step is the whole universe's: the star nearest the middle, as before groups.
    expect(stage.outer.getState().group).toEqual(supercluster('S'));
  });

  it('goes from a cluster to the star nearest the middle, as the whole universe did', () => {
    const stage = stageAt('cluster', cluster('c1'));
    stage.controller.key('+');
    expect(stage.calls).toEqual(['focus star']);
    expect(stage.outer.getState().group).toEqual(cluster('c1'));
  });
});

describe('where the groups are on screen', () => {
  it('tells the buttons only when a centre moved half a point, a group came or went, or they stopped being told', () => {
    const stage = stageAt('supercluster', supercluster('S'));
    const heard = jest.fn();
    stage.controller.subscribe(heard);
    expect(stage.controller.groups()).toBeNull();
    stage.frame({ clusters: [spot('c1', 100, 400)] });
    expect(stage.controller.groups()?.clusters).toEqual([spot('c1', 100, 400)]);
    expect(heard).toHaveBeenCalledTimes(1);
    stage.frame({ clusters: [spot('c1', 100.2, 400)] });
    expect(heard).toHaveBeenCalledTimes(1);
    stage.frame({ clusters: [spot('c1', 101, 400)] });
    expect(heard).toHaveBeenCalledTimes(2);
    stage.frame(null);
    expect(stage.controller.groups()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(3);
  });
});
