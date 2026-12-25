import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseMapSession } from '../universe-session';
import { placeGroups } from './groups/group-layout';
import { indexGroups, type GroupsRead } from './groups/group-view';
import type { GalaxyFallRun, HeartOnScreen } from './voyage-control';
import { descentOf } from './voyage-controller';
import type { VoyageTarget } from './ladder';
import { createOuterStop } from './outer/outer-stop';
import type { VoyageControl } from './voyage-control';
import { createVoyageController, type VoyageInputs } from './voyage-controller';

/** The steps in and out at a galaxy of your own universe (#928): its stars, its black hole, and back out. */

let mockControl: VoyageControl | undefined;
jest.mock('./voyage-loader', () => ({
  loadVoyageRenderer: (control: VoyageControl) => {
    mockControl = control;
    return () => Promise.reject(new Error('no renderer in a unit test'));
  },
}));

const size = { width: 390, height: 844 };
const read: GroupsRead = {
  superclusters: [{ id: 'S', name: 'Sciences' }],
  clusters: [{ id: 'c1', name: 'Minds', superclusterId: 'S' }],
  stars: [
    { systemId: 'g', clusterId: 'c1' },
    { systemId: 'plain', clusterId: 'c1' },
  ],
  galaxies: [{ systemId: 'g', formedAt: '2026-12-01T10:00:00.000Z' }],
};
const groups = {
  index: indexGroups(read)!,
  placement: placeGroups(read),
  inView: { level: 'cluster', id: 'c1' },
} as const;

const anchor = (id: string, kind: SpaceAnchor['kind'], x: number, y: number): SpaceAnchor => ({
  id,
  kind,
  name: id,
  systemId: kind === 'planet' ? 't1' : 'g',
  x,
  y,
  radiusPx: 4,
  visible: true,
});
const star = anchor('t1', 'system', 100, 300);
const farStar = anchor('t2', 'system', 300, 600);
const facet = anchor('f1', 'planet', 200, 400);
const system = { objectId: 'g', label: 'Machine learning' } as never;
const topic = { objectId: 't1', parentId: 'g', label: 'Training' } as never;
const galaxyAt = (heart = false) => ({ galaxies: new Set(['g']), heart });

describe('where down goes from a galaxy', () => {
  it('is the star nearest the point at the galaxy, and the planet nearest at a star, and nowhere at the heart or below', () => {
    expect(descentOf({ kind: 'system', system }, [star, farStar], 120, 320, galaxyAt())).toEqual({ focus: 't1' });
    expect(descentOf({ kind: 'system', system }, [star, farStar], 290, 590, galaxyAt())).toEqual({ focus: 't2' });
    expect(descentOf({ kind: 'system', system }, [star, farStar], 120, 320, galaxyAt(true))).toBeNull();
    expect(descentOf({ kind: 'planet', planet: topic, landed: false }, [star, facet], 200, 400, galaxyAt())).toEqual({
      focus: 'f1',
    });
    expect(
      descentOf(
        { kind: 'planet', planet: topic, landed: true, selectedRegion: {} as never },
        [facet],
        200,
        400,
        galaxyAt(),
      ),
    ).toBeNull();
  });

  it('is what it always was where no galaxy holds the place: a system’s planet, a planet’s ground', () => {
    const planet = anchor('p', 'planet', 50, 50);
    expect(descentOf({ kind: 'system', system }, [star, planet], 50, 50)).toEqual({ focus: 'p' });
    expect(
      descentOf({ kind: 'system', system }, [star, planet], 50, 50, { galaxies: new Set(['x']), heart: false }),
    ).toEqual({
      focus: 'p',
    });
    expect(descentOf({ kind: 'planet', planet: topic, landed: false }, [], 0, 0)).toBe('land');
    expect(
      descentOf({ kind: 'planet', planet: topic, landed: false }, [], 0, 0, { galaxies: new Set(['x']), heart: false }),
    ).toBe('land');
  });
});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function stageAt(target: VoyageTarget, heart = false, reducedMotion = false) {
  const calls: string[] = [];
  const session = {
    focus: (id: string) => (calls.push(`focus ${id}`), true),
    up: () => (calls.push('up'), true),
    land: () => (calls.push('land'), true),
    camera: () => true,
  } as unknown as UniverseMapSession;
  const outer = createOuterStop();
  outer.allowWeb(true);
  outer.allowGroups(true);
  if (heart) outer.enterHeart();
  const inputs = (): VoyageInputs => ({
    session,
    view: target.stop === 'galaxy' ? { kind: 'system', system } : { kind: 'planet', planet: topic, landed: false },
    target,
    size,
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
    outer,
    web: true,
    placeGroups: groups,
  });
  const controller = createVoyageController(inputs());
  const control = mockControl!;
  controller.setAnchors([star, facet]);
  const frame = (heartOn: HeartOnScreen | null) =>
    control.afterFrame?.({ dt: 1 / 30, flying: false, globe: null, size, programs: 0, heart: heartOn });
  return { controller, outer, calls, frame };
}

const at = (stop: VoyageTarget['stop'], extra: Partial<VoyageTarget> = {}): VoyageTarget => ({
  stop,
  systemId: 'g',
  planetId: null,
  regionId: null,
  ...extra,
});

describe('the keys at a galaxy', () => {
  it('goes in to the nearest star on +, and out of the heart to the galaxy on -', () => {
    const galaxy = stageAt(at('galaxy'));
    expect(galaxy.controller.key('+')).toBe(true);
    expect(galaxy.calls).toEqual(['focus t1']);
    const heart = stageAt(at('galaxy', { heart: true }), true);
    heart.controller.key('-');
    expect(heart.outer.getState().heart).toBe(false);
    expect(heart.calls).toEqual([]);
  });

  it('goes up one stop on -, the galaxy for a star, and in to a planet on + at a star', () => {
    const topicStar = stageAt(at('star', { planetId: 't1' }));
    topicStar.controller.key('-');
    topicStar.controller.key('+');
    // The topic's landed view is a star as well, so a step up is the session's: no globe to climb to.
    expect(topicStar.calls).toEqual(['up', 'focus f1']);
  });
});

describe('the moment a star becomes a galaxy, as the controller holds it', () => {
  /** What the stage hands the driver: `live` is true until the moment has reached the galaxy. */
  const runOf = (state: { live: boolean }) => ({
    systemId: 'g',
    at: () => undefined,
    cut: () => false,
    live: () => state.live,
  });

  it('hands the driver the moment’s clock, and takes it away again', () => {
    const galaxy = stageAt(at('galaxy'));
    expect(mockControl!.galaxyMoment).toBeNull();
    const run = runOf({ live: true });
    galaxy.controller.setGalaxyMoment(run);
    expect(mockControl!.galaxyMoment).toBe(run);
    galaxy.controller.setGalaxyMoment(null);
    expect(mockControl!.galaxyMoment).toBeNull();
  });

  it('leaves the keys alone for the moment while it is live (Escape is Back’s, which skips it), and works as before after', () => {
    const galaxy = stageAt(at('galaxy'));
    galaxy.controller.setGalaxyMoment(runOf({ live: true }));
    expect(galaxy.controller.key('+')).toBe(false);
    expect(galaxy.controller.key('ArrowLeft')).toBe(false);
    expect(galaxy.calls).toEqual([]);
    galaxy.controller.setGalaxyMoment(null);
    expect(galaxy.controller.key('+')).toBe(true);
    expect(galaxy.calls).toEqual(['focus t1']);
  });

  it('takes its keys back the moment it reaches the galaxy, while its last sentence is still up', () => {
    const galaxy = stageAt(at('galaxy'));
    const state = { live: true };
    galaxy.controller.setGalaxyMoment(runOf(state));
    expect(galaxy.controller.key('+')).toBe(false);
    // It has reached the galaxy: the run is still set (the sentence is up), but it is no longer live.
    state.live = false;
    expect(mockControl!.galaxyMoment).not.toBeNull();
    expect(galaxy.controller.key('+')).toBe(true);
    expect(galaxy.calls).toEqual(['focus t1']);
  });
});

describe('the fall into a black hole, as the controller holds it', () => {
  const runOf = (state: { live: boolean; taken: string[] }): GalaxyFallRun => ({
    systemId: 'g',
    at: () => null,
    drawn: () => undefined,
    snapshot: () => undefined,
    key: (name) => (state.taken.push(name), name.startsWith('Arrow')),
    live: () => state.live,
  });

  it('hands the driver the fall, and takes it away again', () => {
    const heart = stageAt(at('galaxy', { heart: true }), true);
    expect(mockControl!.galaxyFall).toBeNull();
    const run = runOf({ live: true, taken: [] });
    heart.controller.setGalaxyFall(run);
    expect(mockControl!.galaxyFall).toBe(run);
    heart.controller.setGalaxyFall(null);
    expect(mockControl!.galaxyFall).toBeNull();
  });

  it('asks for a still frame as the run changes, under reduced motion only: the fall begins from a drawn frame', () => {
    const run = runOf({ live: false, taken: [] });
    const still = stageAt(at('galaxy', { heart: true }), true, true);
    expect(still.controller.stillRedraws()).toBe(0);
    still.controller.setGalaxyFall(run);
    expect(still.controller.stillRedraws()).toBe(1);
    // The same run handed over again is no change.
    still.controller.setGalaxyFall(run);
    expect(still.controller.stillRedraws()).toBe(1);
    still.controller.setGalaxyFall(null);
    expect(still.controller.stillRedraws()).toBe(2);
    // With motion the loop draws every frame anyway.
    const moving = stageAt(at('galaxy', { heart: true }), true);
    moving.controller.setGalaxyFall(run);
    expect(moving.controller.stillRedraws()).toBe(0);
  });

  it('gives the keys to the fall while it runs (the arrows look round inside) and to nobody else, and takes them back after', () => {
    const heart = stageAt(at('galaxy', { heart: true }), true);
    const state = { live: true, taken: [] as string[] };
    heart.controller.setGalaxyFall(runOf(state));
    expect(heart.controller.key('ArrowLeft')).toBe(true);
    // `-` would leave the heart, `+` go in: neither is the stage’s while the fall runs.
    expect(heart.controller.key('-')).toBe(false);
    expect(heart.controller.key('+')).toBe(false);
    expect(state.taken).toEqual(['ArrowLeft', '-', '+']);
    expect(heart.outer.getState().heart).toBe(true);
    expect(heart.calls).toEqual([]);
    // Over: the stage is live again.
    state.live = false;
    expect(heart.controller.key('-')).toBe(true);
    expect(heart.outer.getState().heart).toBe(false);
  });
});

describe('the wheel and a trackpad’s pinch, while a fall runs or the moment plays', () => {
  const fall = (live: () => boolean): GalaxyFallRun => ({
    systemId: 'g',
    at: () => null,
    drawn: () => undefined,
    snapshot: () => undefined,
    key: () => false,
    live,
  });

  it('are the stage’s no more during a fall: a notch does not leave the heart and drop the fall, and one that comes after it does', () => {
    const heart = stageAt(at('galaxy', { heart: true }), true);
    const state = { live: true };
    heart.controller.setGalaxyFall(fall(() => state.live));
    heart.controller.wheel(100);
    // A trackpad's pinch is the wheel with Ctrl held.
    heart.controller.wheel(-100, 0, true);
    heart.controller.wheel(100, 0, true);
    expect(heart.outer.getState().heart).toBe(true);
    expect(heart.calls).toEqual([]);
    state.live = false;
    heart.controller.wheel(100);
    expect(heart.outer.getState().heart).toBe(false);
  });

  it('are the stage’s no more while the moment plays, and are again once it has reached the galaxy', () => {
    const galaxy = stageAt(at('galaxy'));
    const state = { live: true };
    galaxy.controller.setGalaxyMoment({ systemId: 'g', at: () => undefined, cut: () => false, live: () => state.live });
    galaxy.controller.wheel(-100);
    expect(galaxy.calls).toEqual([]);
    state.live = false;
    galaxy.controller.wheel(-100);
    expect(galaxy.calls).toEqual(['focus t1']);
  });

  it('are not the stage’s under reduced motion either, during a fall', () => {
    const heart = stageAt(at('galaxy', { heart: true }), true, true);
    heart.controller.setGalaxyFall(fall(() => true));
    heart.controller.wheel(100);
    expect(heart.outer.getState().heart).toBe(true);
  });
});

describe('the black hole as the stage is told of it', () => {
  const heart: HeartOnScreen = {
    systemId: 'g',
    name: 'The heart of Machine learning',
    x: 195,
    y: 380,
    radiusPx: 7,
    visible: true,
    nameShare: 0.9,
    disc: { axisX: 0, axisY: -1, axisLength: 0.8 },
  };

  it('tells the screen where it stands, once for a move that shows, never for one that does not, and says when it goes', () => {
    const { controller, frame } = stageAt(at('galaxy'));
    const heard = jest.fn();
    controller.subscribe(heard);
    expect(controller.heart()).toBeNull();
    frame(heart);
    expect(controller.heart()).toEqual(heart);
    expect(heard).toHaveBeenCalledTimes(1);
    frame({ ...heart, x: heart.x + 0.2 });
    expect(heard).toHaveBeenCalledTimes(1);
    frame({ ...heart, x: heart.x + 3 });
    expect(heard).toHaveBeenCalledTimes(2);
    frame(null);
    expect(controller.heart()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(3);
  });
});
