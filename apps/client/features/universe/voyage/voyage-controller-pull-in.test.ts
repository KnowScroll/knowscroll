import type { UniverseMapSession } from '../universe-session';
import { target } from '@knowscroll/design-tokens';
import { placeGroups } from './groups/group-layout';
import { indexGroups, type GroupsRead } from './groups/group-view';
import type { GroupStop, Stop } from './ladder';
import { createOuterStop } from './outer/outer-stop';
import { placeTargets } from './rail-stops';
import { DOLLY_SHARE, FAR_SCALE, NEAR_SCALE } from './ship-depth';
import type { GroupOnScreen, VoyageControl } from './voyage-control';
import { createVoyageController, type VoyageInputs } from './voyage-controller';

/**
 * A ship dragged to a supercluster at the web or to a cluster at a supercluster is drawn into it, and flies there as the
 * named button's tap does (#1014); the places above a star are no anchors of the scene, so the controller takes them from
 * where the last frame drew the groups. And the depth the ship is flown through: smaller and dimmer far off, the camera moving
 * with it, none with reduced motion.
 */
let mockControl: VoyageControl | undefined;
jest.mock('./voyage-loader', () => ({
  loadVoyageRenderer: (control: VoyageControl) => {
    mockControl = control;
    return () => Promise.reject(new Error('no renderer in a unit test'));
  },
}));

const size = { width: 390, height: 844 };
const read: GroupsRead = {
  superclusters: [
    { id: 'S', name: 'Sciences' },
    { id: 'T', name: 'Computing' },
  ],
  clusters: [
    { id: 'c1', name: 'Earth', superclusterId: 'S' },
    { id: 'c2', name: 'Space', superclusterId: 'S' },
  ],
  stars: [
    { systemId: 's1', clusterId: 'c1' },
    { systemId: 's2', clusterId: 'c2' },
  ],
  galaxies: [],
};
/** The ship parks at 0.675 of the way down a 390 x 844 phone. */
const SHIP = { x: 195, y: 570 };
const spot = (id: string, x: number, y: number, radiusPx = 30): GroupOnScreen => ({ id, x, y, radiusPx });
const supercluster = (id: string): GroupStop => ({ level: 'supercluster', id });

interface Touch {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}
function touchEvent(down: readonly Touch[], time: number) {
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
}

/** A stage at the web or a supercluster, with the real outer store, so what a flight to a group does shows in it. */
function stageAt(stop: Extract<Stop, 'web' | 'supercluster' | 'cluster'>, options: { reducedMotion?: boolean } = {}) {
  const calls: string[] = [];
  const session = {
    focus: (id: string) => (calls.push(`focus ${id}`), true),
    up: () => true,
    land: () => true,
    camera: () => undefined,
  } as unknown as UniverseMapSession;
  const outer = createOuterStop();
  outer.allowWeb(true);
  outer.allowGroups(true);
  if (stop === 'web') outer.enterWeb();
  else outer.enterGroup(stop === 'cluster' ? { level: 'cluster', id: 'c1' } : supercluster('S'));
  const lines: string[] = [];
  const caught: (string | null)[] = [];
  const inputs: VoyageInputs = {
    session,
    view: { kind: 'universe' },
    target: { stop, ...(stop === 'web' ? {} : { groupId: 'S' }), systemId: null, planetId: null, regionId: null },
    size,
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: options.reducedMotion === true,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
    onGesture: (line) => lines.push(line),
    onCaught: (name) => caught.push(name),
    outer,
    web: true,
    placeGroups: { index: indexGroups(read)!, placement: placeGroups(read), inView: supercluster('S') },
  };
  const controller = createVoyageController(inputs);
  controller.setAnchors([]);
  const syncAt = (at: Stop) => controller.sync({ ...inputs, target: { ...inputs.target, stop: at } });
  const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
  let time = 0;
  let granted = false;
  const fingers = (phase: 'start' | 'move' | 'end', down: readonly Touch[]) => {
    time += 16;
    const event = touchEvent(down, time);
    if (phase === 'start' && !granted) {
      granted = true;
      handlers['onResponderGrant']!(event);
    } else if (phase === 'start') handlers['onResponderStart']!(event);
    else if (phase === 'move') handlers['onResponderMove']!(event);
    else {
      handlers['onResponderEnd']!(event);
      handlers['onResponderRelease']!(event);
      granted = false;
    }
  };
  let groups: { superclusters: GroupOnScreen[]; clusters: GroupOnScreen[] } = { superclusters: [], clusters: [] };
  const frames = (count: number, flying = false) => {
    let drawnShip: ReturnType<NonNullable<VoyageControl['afterFrame']>> | undefined;
    for (let step = 0; step < count; step++)
      drawnShip = mockControl!.afterFrame?.({
        dt: options.reducedMotion === true ? 0 : 1 / 30,
        flying,
        globe: null,
        size,
        programs: 0,
        groups,
      });
    return drawnShip!;
  };
  /**
   * Takes the ship, carries it to `to` and keeps the finger there until the ship, which follows on a soft spring, is within
   * `within` points of `of` (or 60 frames have passed), then lets go.
   */
  const dragUntilNear = (to: { x: number; y: number }, of: { x: number; y: number }, within: number) => {
    fingers('start', [{ id: 0, ...SHIP }]);
    frames(3);
    fingers('move', [{ id: 0, ...to }]);
    for (let frame = 0; frame < 60; frame += 1) {
      const at = frames(1);
      if (Math.hypot(at.x - of.x, at.y - of.y) < within) break;
    }
    fingers('end', []);
    frames(10);
  };
  /** Takes the ship, carries it to (`x`, `y`) in six steps, holds it `hold` frames there and, if asked, lets go. */
  const drag = (to: { x: number; y: number }, hold: number, letGo: boolean) => {
    fingers('start', [{ id: 0, ...SHIP }]);
    frames(3);
    for (let step = 1; step <= 6; step++) {
      fingers('move', [{ id: 0, x: SHIP.x + ((to.x - SHIP.x) * step) / 6, y: SHIP.y + ((to.y - SHIP.y) * step) / 6 }]);
      frames(2);
    }
    frames(hold);
    if (letGo) {
      fingers('end', []);
      frames(10);
    }
  };
  return {
    controller,
    outer,
    calls,
    lines,
    caught,
    fingers,
    frames,
    drag,
    dragUntilNear,
    syncAt,
    see: (next: Partial<typeof groups>) => (groups = { superclusters: [], clusters: [], ...next }),
    control: () => mockControl!,
  };
}

describe('a ship dragged to a cluster at a supercluster', () => {
  it('is drawn in when held near it, then flies there as a tap on the cluster’s button does, the screen told where first', () => {
    const stage = stageAt('supercluster');
    stage.see({ clusters: [spot('c1', 120, 300), spot('c2', 300, 330)] });
    stage.frames(2);
    // Held 60 points short of the cluster's centre: well inside its fall ring, having come nearer than where it began.
    stage.drag({ x: 120, y: 360 }, 30, false);
    stage.frames(30);
    expect(stage.outer.getState().group).toEqual({ level: 'cluster', id: 'c1' });
    expect(stage.lines).toContain('ship drawn in → Earth');
    expect(stage.caught[0]).toBe('Earth');
    // It asked the outer store, never the session: a cluster is no place of the map.
    expect(stage.calls).toEqual([]);
  });

  it('goes at once when let go within the catch, and names the cluster it goes to', () => {
    const stage = stageAt('supercluster');
    stage.see({ clusters: [spot('c1', 120, 300), spot('c2', 300, 330)] });
    stage.frames(2);
    stage.dragUntilNear({ x: 300, y: 335 }, { x: 300, y: 330 }, 90);
    expect(stage.outer.getState().group).toEqual({ level: 'cluster', id: 'c2' });
    expect(stage.lines).toContain('ship let go → Space');
    expect(stage.calls).toEqual([]);
  });

  it('does nothing when let go far from every cluster: it stays where it was left', () => {
    const stage = stageAt('supercluster');
    stage.see({ clusters: [spot('c1', 60, 160, 10)] });
    stage.frames(2);
    stage.drag({ x: 330, y: 720 }, 6, true);
    expect(stage.outer.getState().group).toEqual(supercluster('S'));
    expect(stage.lines.at(-1)).toBe('ship let go in empty sky → stays');
    expect(stage.caught).toEqual([]);
  });

  it('does not take a ship held outside the ring: 170 points from the cluster is 25 beyond its fall ring', () => {
    const stage = stageAt('supercluster');
    // The cluster's disc is 20 points: its catch is 70 + 20 = 90 and its fall ring 125 + 20 = 145 from its centre.
    stage.see({ clusters: [spot('c1', 195, 300, 20)] });
    stage.frames(2);
    stage.drag({ x: 195, y: 470 }, 60, false);
    stage.frames(60);
    // Not falling (the screen was never told of a place being drawn into) and still at the supercluster.
    expect(stage.caught).toEqual([]);
    expect(stage.lines.some((line) => line.includes('drawn in'))).toBe(false);
    expect(stage.outer.getState().group).toEqual(supercluster('S'));
    stage.fingers('end', []);
    stage.frames(10);
    expect(stage.outer.getState().group).toEqual(supercluster('S'));
    expect(stage.lines.at(-1)).toMatch(/→ stays$/);
  });

  it('does not take a ship from where it parks by a short drag toward a cluster whose ring covers the parking spot', () => {
    const stage = stageAt('supercluster');
    // 130 points above the parking spot: inside the fall ring (145) of a 20-point disc, 40 outside its catch (90).
    stage.see({ clusters: [spot('c1', 195, 440, 20)] });
    stage.frames(2);
    // The hand carries the ship 25 points toward it and holds: nearer than where it began (16 counts), the pull's bend brings
    // the ship nearer still, and still the hand is outside the catch.
    stage.drag({ x: 195, y: 545 }, 60, false);
    stage.frames(60);
    expect(stage.caught).toEqual([]);
    expect(stage.outer.getState().group).toEqual(supercluster('S'));
    // Carried on into the catch (70 from its centre), it is taken.
    stage.fingers('move', [{ id: 0, x: 195, y: 510 }]);
    stage.frames(60);
    expect(stage.caught[0]).toBe('Earth');
  });

  it('puts the name away for good when a flight starts: nothing is told again after it', () => {
    const stage = stageAt('supercluster');
    stage.see({ clusters: [spot('c1', 120, 300)] });
    stage.frames(2);
    stage.drag({ x: 120, y: 360 }, 0, false);
    for (let frame = 0; frame < 90 && stage.caught.length === 0; frame += 1) stage.frames(1);
    expect(stage.caught).toEqual(['Earth']);
    stage.fingers('end', []);
    // The flight starts at once: the screen puts the name away itself, and the controller keeps nothing to tell about it later.
    stage.frames(2, true);
    stage.frames(60);
    expect(stage.caught).toEqual(['Earth']);
  });
});

describe('where the buttons stand', () => {
  /** Two clusters 15 points apart on a 390-wide phone, closer than the smallest button: their buttons are pushed apart, so a button is not on its cluster's centre. */
  const CROWDED = [spot('c1', 188, 330, 24), spot('c2', 202, 336, 24)];
  const placed = (): ReadonlyMap<string, { dx: number; dy: number }> => {
    const boxes = placeTargets(
      CROWDED.map((group) => ({ id: group.id, x: group.x, y: group.y, size: target.comfortable })),
      [],
      size,
    );
    return new Map(
      boxes.map((box) => {
        const group = CROWDED.find((one) => one.id === box.id)!;
        return [box.id, { dx: box.x - group.x, dy: box.y - group.y }];
      }),
    );
  };

  it('moved the crowded buttons apart (the premise): a button is not on its cluster’s centre', () => {
    const shifts = placed();
    expect(Math.hypot(shifts.get('c1')!.dx, shifts.get('c1')!.dy)).toBeGreaterThan(3);
    expect(Math.hypot(shifts.get('c2')!.dx, shifts.get('c2')!.dy)).toBeGreaterThan(3);
  });

  it('lets a ship dropped on a button that was moved go to that button’s cluster, not the one beside it', () => {
    const shifts = placed();
    for (const [id, group] of [
      ['c1', CROWDED[0]!],
      ['c2', CROWDED[1]!],
    ] as const) {
      const stage = stageAt('supercluster');
      stage.controller.setGroupShifts(shifts);
      stage.see({ clusters: CROWDED });
      stage.frames(2);
      const shift = shifts.get(id)!;
      const button = { x: group.x + shift.dx, y: group.y + shift.dy };
      stage.dragUntilNear(button, button, 12);
      expect(stage.outer.getState().group).toEqual({ level: 'cluster', id });
    }
  });

  it('is told that the buttons are gone, so the targets are the centres as drawn again', () => {
    const stage = stageAt('supercluster');
    stage.controller.setGroupShifts(new Map([['c1', { dx: 300, dy: 300 }]]));
    stage.controller.setGroupShifts(new Map());
    stage.see({ clusters: [spot('c1', 120, 300)] });
    stage.frames(2);
    stage.drag({ x: 120, y: 360 }, 30, false);
    stage.frames(30);
    expect(stage.outer.getState().group).toEqual({ level: 'cluster', id: 'c1' });
  });
});

describe('a ship dragged to a supercluster at the web', () => {
  it('goes to it when let go within the catch', () => {
    const stage = stageAt('web');
    stage.see({ superclusters: [spot('S', 150, 360, 90), spot('T', 320, 300, 40)] });
    stage.frames(2);
    stage.dragUntilNear({ x: 150, y: 365 }, { x: 150, y: 360 }, 90);
    expect(stage.outer.getState().group).toEqual(supercluster('S'));
    expect(stage.lines).toContain('ship let go → Sciences');
  });

  it('counts a supercluster wider than a thumb by a disc no wider than the catch allows', () => {
    const stage = stageAt('web');
    // A disc 160 points across: the catch stands round a disc of 36, so a ship 150 points from its centre is 150 - 36 = 114
    // from the edge it counts, not 70: out of the catch.
    stage.see({ superclusters: [spot('S', 195, 250, 160)] });
    stage.frames(2);
    stage.dragUntilNear({ x: 195, y: 400 }, { x: 195, y: 400 }, 1);
    expect(stage.lines).not.toContain('ship let go → Sciences');
    expect(stage.lines.some((line) => /^ship let go (→ drawn into|\d+ pt from) Sciences/.test(line))).toBe(true);
  });
});

describe('where there is no group to go to', () => {
  it('draws no ship into a group at a cluster, where the stars are the places and the groups have no button', () => {
    const stage = stageAt('cluster');
    stage.see({ superclusters: [spot('S', 195, 300)], clusters: [spot('c1', 120, 300)] });
    stage.frames(2);
    stage.drag({ x: 195, y: 330 }, 20, true);
    expect(stage.outer.getState().group).toEqual({ level: 'cluster', id: 'c1' });
    expect(stage.lines.at(-1)).toBe('ship let go in empty sky → stays');
  });

  it('with reduced motion goes at once within the fall ring, as a star is, and never takes a held ship', () => {
    const held = stageAt('supercluster', { reducedMotion: true });
    held.see({ clusters: [spot('c1', 120, 300)] });
    held.frames(1);
    held.drag({ x: 120, y: 360 }, 6, false);
    expect(held.outer.getState().group).toEqual(supercluster('S'));
    const letGo = stageAt('supercluster', { reducedMotion: true });
    letGo.see({ clusters: [spot('c1', 120, 300)] });
    letGo.frames(1);
    letGo.drag({ x: 120, y: 360 }, 6, true);
    expect(letGo.outer.getState().group).toEqual({ level: 'cluster', id: 'c1' });
  });
});

describe('the depth the ship is flown through', () => {
  it('draws a ship carried up the screen smaller and dimmer than parked, and the camera forward', () => {
    const stage = stageAt('supercluster');
    const parked = stage.frames(3);
    expect(parked.depth).toBeDefined();
    expect(parked.depth!.scale).toBeCloseTo(1);
    // Up into empty sky, nowhere near a cluster.
    stage.drag({ x: 330, y: 190 }, 60, false);
    const far = stage.frames(1);
    expect(far.depth!.scale).toBeLessThan(0.95);
    expect(far.depth!.scale).toBeGreaterThanOrEqual(FAR_SCALE - 1e-6);
    expect(far.depth!.light).toBeLessThan(0.95);
    expect(stage.control().dolly).toBeLessThan(1);
    expect(stage.control().dolly).toBeGreaterThan(0.95);
    // Back down, past the parking spot: toward you, larger, and the camera back.
    stage.fingers('move', [{ id: 0, x: 195, y: 700 }]);
    stage.frames(40);
    const near = stage.frames(1);
    expect(near.depth!.scale).toBeGreaterThan(1);
    expect(stage.control().dolly).toBeGreaterThan(1);
  });

  it('reaches the full near look at the bottom of its room, though it parks low', () => {
    const stage = stageAt('supercluster');
    stage.frames(3);
    stage.drag({ x: 195, y: 800 }, 60, false);
    const near = stage.frames(1);
    expect(near.depth!.scale).toBeCloseTo(NEAR_SCALE, 2);
    expect(stage.control().dolly).toBeCloseTo(1 + DOLLY_SHARE, 2);
  });

  it('eases the camera back where the ship has no depth (the outer stop), and cuts it back only for a flight', () => {
    const stage = stageAt('supercluster');
    stage.frames(3);
    stage.drag({ x: 330, y: 190 }, 60, false);
    const far = stage.control().dolly!;
    expect(far).toBeLessThan(0.97);
    stage.fingers('end', []);
    stage.syncAt('outer');
    stage.frames(1);
    const after = stage.control().dolly!;
    // One frame on: moved toward 1, not there.
    expect(after).toBeGreaterThan(far);
    expect(after).toBeLessThan(1);
    stage.frames(60);
    expect(stage.control().dolly).toBeCloseTo(1, 2);
  });

  it('eases the camera back as a pinch begins, and does not snap it', () => {
    const stage = stageAt('supercluster');
    stage.frames(3);
    stage.drag({ x: 330, y: 190 }, 60, false);
    const far = stage.control().dolly!;
    stage.fingers('start', [
      { id: 0, x: 330, y: 190 },
      { id: 1, x: 250, y: 190 },
    ]);
    stage.fingers('move', [
      { id: 0, x: 360, y: 190 },
      { id: 1, x: 190, y: 190 },
    ]);
    stage.frames(1);
    const during = stage.control().dolly!;
    expect(during).toBeGreaterThan(far);
    expect(during).toBeLessThan(1);
  });

  it('is put away by a flight: the camera comes back to its stop at once and the ship is drawn as the art has it', () => {
    const stage = stageAt('supercluster');
    stage.frames(3);
    stage.drag({ x: 330, y: 190 }, 20, true);
    expect(stage.control().dolly).toBeLessThan(1);
    const hidden = stage.frames(2, true);
    expect(stage.control().dolly).toBe(1);
    expect(hidden.depth).toBeUndefined();
  });

  it('is none with reduced motion: no look, no camera move', () => {
    const stage = stageAt('supercluster', { reducedMotion: true });
    stage.frames(1);
    stage.drag({ x: 330, y: 190 }, 3, false);
    const shown = stage.frames(1);
    expect(shown.depth).toBeUndefined();
    expect(stage.control().dolly).toBe(1);
  });
});
