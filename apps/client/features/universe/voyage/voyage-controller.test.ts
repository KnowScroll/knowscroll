import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseView } from '../universe-layout';
import type { UniverseMapSession } from '../universe-session';
import { climbOneStop } from './ladder';
import type { VoyageControl } from './voyage-control';
import { createVoyageController, descend, homeOf, shipLayoutOf, type VoyageInputs } from './voyage-controller';

/** The control the controller hands its renderer: the tests step its frames by hand. */
let mockControl: VoyageControl | undefined;
jest.mock('./voyage-loader', () => ({
  loadVoyageRenderer: (control: VoyageControl) => {
    mockControl = control;
    return () => Promise.reject(new Error('no renderer in a unit test'));
  },
}));

const descriptor = (objectId: string, parentId = 'system') => ({ objectId, parentId }) as never;

/** A session that only records where it was sent. */
function recordingSession() {
  const calls: string[] = [];
  const session = {
    focus: (id: string) => {
      calls.push(`focus ${id}`);
      return true;
    },
    up: () => {
      calls.push('up');
      return true;
    },
    land: () => {
      calls.push('land');
      return true;
    },
    camera: () => undefined,
  } as unknown as UniverseMapSession;
  return { session, calls };
}

const anchor = (id: string, kind: SpaceAnchor['kind'], x: number, y: number, visible = true): SpaceAnchor => ({
  id,
  kind,
  name: id,
  systemId: null,
  x,
  y,
  radiusPx: 10,
  visible,
});

describe('one stop down', () => {
  it('goes from the whole universe to the visible system nearest the fingers', () => {
    const { session, calls } = recordingSession();
    const anchors = [
      anchor('far', 'system', 10, 10),
      anchor('near', 'system', 200, 300),
      anchor('hidden', 'system', 201, 301, false),
    ];
    descend(session, { kind: 'universe' }, anchors, 205, 305);
    expect(calls).toEqual(['focus near']);
  });

  it('goes from a star to its planet nearest the fingers, and from a planet to its ground', () => {
    const { session, calls } = recordingSession();
    descend(session, { kind: 'system', system: descriptor('s') }, [anchor('p', 'planet', 0, 0)], 0, 0);
    descend(session, { kind: 'planet', planet: descriptor('p'), landed: false }, [], 0, 0);
    descend(session, { kind: 'planet', planet: descriptor('p'), landed: true }, [], 0, 0);
    expect(calls).toEqual(['focus p', 'land']);
  });
});

describe('one stop up', () => {
  it('climbs from the ground to its planet’s globe, not past it to the star', () => {
    const { session, calls } = recordingSession();
    climbOneStop(session, { kind: 'planet', planet: descriptor('p'), landed: true });
    expect(calls).toEqual(['focus p']);
  });

  it('leaves a chosen region for the ground, a planet for its star and a star for the universe, as the pill always did', () => {
    const { session, calls } = recordingSession();
    const views: UniverseView[] = [
      { kind: 'planet', planet: descriptor('p'), landed: true, selectedRegion: descriptor('r', 'p') },
      { kind: 'planet', planet: descriptor('p'), landed: false },
      { kind: 'system', system: descriptor('s') },
    ];
    for (const view of views) climbOneStop(session, view);
    expect(calls).toEqual(['up', 'up', 'up']);
  });
});

describe('where the ship parks', () => {
  const size = { width: 390, height: 844 };

  it('stands just above the region the camera came down over', () => {
    const home = homeOf({ size, globe: null }, [anchor('r', 'region', 120, 400)], 'r', 0);
    expect(home).toMatchObject({ x: 120, y: 378 });
  });

  it('berths beside its sun at a star, up and to the right of it and sized by it, whatever the bob', () => {
    const sun = { x: 195, y: 420, radiusPx: 30 };
    const home = homeOf({ size, globe: null, sun }, [], null, 0.7);
    expect(home.x).toBeGreaterThan(sun.x + sun.radiusPx);
    expect(home.y).toBeLessThan(sun.y - sun.radiusPx * 0.5);
    expect(home.size).toBeGreaterThanOrEqual(15);
    expect(home.size).toBeLessThanOrEqual(44);
    expect(homeOf({ size, globe: null, sun }, [], null, 1.4)).toEqual(home);
    // A planet passing through the berth moves the ship to the next corner round the sun, tilted the other way.
    const passing = homeOf({ size, globe: null, sun }, [anchor('p', 'planet', home.x, home.y)], null, 0);
    expect(passing.x).toBeLessThan(sun.x - sun.radiusPx);
    expect(passing.heading).toBeLessThan(0);
    // A far smaller sun keeps the ship at its smallest; with no sun it waits low in the sky as ever.
    expect(homeOf({ size, globe: null, sun: { ...sun, radiusPx: 4 } }, [], null, 0).size).toBe(15);
    expect(homeOf({ size, globe: null, sun: null }, [], null, 0)).toMatchObject({ x: 195, y: 844 * 0.675 });
  });

  it('circles a globe seen from orbit', () => {
    const home = homeOf({ size, globe: { x: 195, y: 350, radiusPx: 140 } }, [], null, 0);
    expect(home.x).toBeCloseTo(195 + 140 * 1.34);
    expect(home.size).toBe(26);
  });

  it('waits low in the sky, never on top of something you could tap', () => {
    const free = homeOf({ size, globe: null }, [], null, 0);
    expect(free).toMatchObject({ x: 195, y: 844 * 0.675 });
    const crowded = homeOf({ size, globe: null }, [anchor('s', 'system', 195, 844 * 0.675)], null, 0);
    expect(crowded.x).not.toBe(195);
  });

  it('hovers gently while parked in the sky, and holds still with reduced motion', () => {
    const heights = [0, 0.4, 0.8, 1.2, 1.6, 2.0].map((seconds) => homeOf({ size, globe: null }, [], null, seconds).y);
    const park = 844 * 0.675;
    expect(Math.max(...heights) - park).toBeCloseTo(2.5, 0);
    expect(Math.max(...heights.map((y) => Math.abs(y - park)))).toBeLessThanOrEqual(2.5);
    for (const seconds of [0.4, 1.2, 2.0]) expect(homeOf({ size, globe: null }, [], null, seconds, true).y).toBe(park);
  });
});

describe('where the ship parks on a desktop', () => {
  const size = { width: 1352, height: 900 };

  it('uses the prototype’s desktop numbers: parked at 0.8 of the height, leaning from 0.6, free from 70 to H - 60', () => {
    expect(shipLayoutOf(true)).toEqual({ parkAt: 0.8, leanCentre: 0.6, margins: { side: 26, top: 70, bottom: 60 } });
    expect(shipLayoutOf(false)).toEqual({
      parkAt: 0.675,
      leanCentre: 0.56,
      margins: { side: 26, top: 150, bottom: 204 },
    });
  });

  it('waits at 0.8 of the height on a desktop and at 0.675 on a phone, on the same view', () => {
    expect(homeOf({ size, globe: null }, [], null, 0, true, true)).toMatchObject({ x: 676, y: 900 * 0.8 });
    expect(homeOf({ size, globe: null }, [], null, 0, true)).toMatchObject({ x: 676, y: 900 * 0.675 });
  });

  it('is where a finger takes it: the ship drawn at 0.8 of the height is picked up, an empty 0.675 is not', () => {
    const { session } = recordingSession();
    const lines: string[] = [];
    const controller = createVoyageController({
      session,
      view: { kind: 'universe' },
      target: { stop: 'universe', systemId: null, planetId: null, regionId: null },
      size,
      desktop: true,
      turn: { x: 0, y: 0 },
      planet: null,
      siblings: [],
      reducedMotion: false,
      universeFocus: {} as VoyageInputs['universeFocus'],
      systemFocus: () => undefined,
      onGesture: (line) => lines.push(line),
    });
    const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
    const grant = (x: number, y: number) =>
      handlers['onStartShouldSetResponderCapture']!(touchEvent([{ id: 0, x, y }], 16));
    expect(grant(676, 900 * 0.675)).toBe(false);
    expect(grant(676, 900 * 0.8)).toBe(true);
  });

  it('is not taken by a finger while the moment a star becomes a galaxy plays: its Skip chip stands over the parked ship', () => {
    const { session } = recordingSession();
    const controller = createVoyageController({
      session,
      view: { kind: 'universe' },
      target: { stop: 'universe', systemId: null, planetId: null, regionId: null },
      size,
      desktop: true,
      turn: { x: 0, y: 0 },
      planet: null,
      siblings: [],
      reducedMotion: false,
      universeFocus: {} as VoyageInputs['universeFocus'],
      systemFocus: () => undefined,
    });
    const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
    const grant = (x: number, y: number) =>
      handlers['onStartShouldSetResponderCapture']!(touchEvent([{ id: 0, x, y }], 16));
    const pinch = () =>
      handlers['onStartShouldSetResponderCapture']!(
        touchEvent(
          [
            { id: 0, x: 10, y: 10 },
            { id: 1, x: 90, y: 90 },
          ],
          17,
        ),
      );
    const state = { live: true };
    expect(grant(676, 900 * 0.8)).toBe(true);
    controller.setGalaxyMoment({ systemId: 'g', at: () => undefined, cut: () => false, live: () => state.live });
    expect(grant(676, 900 * 0.8)).toBe(false);
    // Two fingers and a drag are not the stage's either: they could not turn the view or step a stop under the moment.
    expect(pinch()).toBe(false);
    // The moment has reached the galaxy and its last sentence is up: the stage is the person's again, ship and pinch too.
    state.live = false;
    expect(grant(676, 900 * 0.8)).toBe(true);
    expect(pinch()).toBe(true);
    controller.setGalaxyMoment(null);
    expect(grant(676, 900 * 0.8)).toBe(true);
  });
});

describe('the fall into a black hole', () => {
  const size = { width: 1352, height: 900 };
  it('takes the touch away from the stage while it runs (the layer over the sky has it), and gives it back when it is over', () => {
    const { session } = recordingSession();
    const controller = createVoyageController({
      session,
      view: { kind: 'universe' },
      target: { stop: 'universe', systemId: null, planetId: null, regionId: null },
      size,
      desktop: true,
      turn: { x: 0, y: 0 },
      planet: null,
      siblings: [],
      reducedMotion: false,
      universeFocus: {} as VoyageInputs['universeFocus'],
      systemFocus: () => undefined,
    });
    const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
    const grant = (x: number, y: number) =>
      handlers['onStartShouldSetResponderCapture']!(touchEvent([{ id: 0, x, y }], 18));
    const pinch = () =>
      handlers['onStartShouldSetResponderCapture']!(
        touchEvent(
          [
            { id: 0, x: 10, y: 10 },
            { id: 1, x: 90, y: 90 },
          ],
          19,
        ),
      );
    const state = { live: true };
    const run = {
      systemId: 'g',
      at: () => null,
      drawn: () => undefined,
      snapshot: () => undefined,
      key: () => false,
      live: () => state.live,
    };
    expect(grant(676, 900 * 0.8)).toBe(true);
    controller.setGalaxyFall(run);
    // Neither the ship, a drag nor a pinch is the stage's while it runs.
    expect(grant(676, 900 * 0.8)).toBe(false);
    expect(pinch()).toBe(false);
    // Over: the stage is the person's again, touch and pinch and the ship, though the run object may stay set a moment.
    state.live = false;
    expect(grant(676, 900 * 0.8)).toBe(true);
    expect(pinch()).toBe(true);
    controller.setGalaxyFall(null);
    expect(grant(676, 900 * 0.8)).toBe(true);
  });
});

describe('keys', () => {
  it('turns by every arrow press, even several before the screen renders again', () => {
    const turns: { x: number; y: number }[] = [];
    const session = {
      camera: (frame: { x: number; y: number }) => {
        turns.push({ x: frame.x, y: frame.y });
        return true;
      },
    } as unknown as UniverseMapSession;
    const controller = createVoyageController({
      session,
      view: { kind: 'system' } as never,
      target: { stop: 'star', systemId: 'system', planetId: null, regionId: null } as never,
      size: { width: 390, height: 844 },
      turn: { x: 0, y: 0 },
      planet: null,
      siblings: [],
      reducedMotion: false,
      universeFocus: { kind: 'universe' } as never,
      systemFocus: () => undefined,
    });
    controller.key('ArrowRight');
    controller.key('ArrowRight');
    controller.key('ArrowUp');
    expect(turns).toEqual([
      { x: 60, y: 0 },
      { x: 120, y: 0 },
      { x: 120, y: -60 },
    ]);
  });
});

describe('one stop by key, the same as the wheel and the Back pill', () => {
  const universe: UniverseView = { kind: 'universe' };
  const inputsFor = (session: UniverseMapSession, view: UniverseView): VoyageInputs => ({
    session,
    view,
    target: { stop: 'universe', systemId: null, planetId: null, regionId: null },
    size: { width: 1352, height: 900 },
    desktop: true,
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: false,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
  });

  it('goes one stop in on + and = toward what is in the middle, and one stop out on -', () => {
    const { session, calls } = recordingSession();
    const controller = createVoyageController(inputsFor(session, universe));
    controller.setAnchors([anchor('far', 'system', 20, 20), anchor('middle', 'system', 700, 440)]);
    expect(controller.key('+')).toBe(true);
    expect(controller.key('=')).toBe(true);
    expect(controller.key('-')).toBe(true);
    expect(calls).toEqual(['focus middle', 'focus middle', 'up']);
  });
});

describe('the key that opens the planet’s map', () => {
  const ground: UniverseView = { kind: 'planet', planet: descriptor('p'), landed: true };
  const inputsFor = (session: UniverseMapSession, onMap?: () => void): VoyageInputs => ({
    session,
    view: ground,
    target: { stop: 'ground', systemId: 's', planetId: 'p', regionId: null },
    size: { width: 1352, height: 900 },
    desktop: true,
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: false,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
    ...(onMap ? { onMap } : {}),
  });

  it('opens it on M in either case, and says it acted', () => {
    const { session, calls } = recordingSession();
    const onMap = jest.fn();
    const controller = createVoyageController(inputsFor(session, onMap));
    expect(controller.key('m')).toBe(true);
    expect(controller.key('M')).toBe(true);
    expect(onMap).toHaveBeenCalledTimes(2);
    expect(calls).toEqual([]);
  });

  it('does nothing where no map can open', () => {
    const { session, calls } = recordingSession();
    const controller = createVoyageController(inputsFor(session));
    expect(controller.key('m')).toBe(false);
    expect(controller.key('M')).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe('the wheel', () => {
  const landed: UniverseView = { kind: 'planet', planet: descriptor('p'), landed: true };
  const inputsFor = (session: UniverseMapSession): VoyageInputs => ({
    session,
    view: landed,
    target: { stop: 'ground', systemId: 's', planetId: 'p', regionId: null },
    size: { width: 390, height: 844 },
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: false,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
  });

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('moves one stop for a notch, and the next notch moves the next stop once the screen has taken the first', () => {
    const { session, calls } = recordingSession();
    const first = inputsFor(session);
    const controller = createVoyageController(first);
    controller.wheel(100);
    controller.wheel(100);
    // The second notch waits: the screen has not shown the planet yet.
    expect(calls).toEqual(['focus p']);
    controller.sync({ ...first, target: { stop: 'planet', systemId: 's', planetId: 'p', regionId: null } });
    mockControl!.afterFrame?.({ dt: 1 / 30, flying: true, globe: null, size: first.size, programs: 0 });
    expect(calls).toEqual(['focus p', 'focus p']);
  });

  it('has the camera follow a trackpad’s turn short of a step, and lets go of it once the wheel rests', () => {
    const { session, calls } = recordingSession();
    const controller = createVoyageController(inputsFor(session));
    controller.wheel(30);
    controller.wheel(30);
    expect(calls).toEqual([]);
    expect(mockControl!.zoom?.scale).toBeCloseTo(Math.exp(60 * 0.0022));
    jest.advanceTimersByTime(300);
    expect(mockControl!.zoom).toBeNull();
    // What was turned short of a step is forgotten at rest: another short turn does not add up with it.
    controller.wheel(30);
    controller.wheel(30);
    expect(calls).toEqual([]);
  });

  it('moves a stop once a trackpad has turned a step, and the next only after a further span', () => {
    const { session, calls } = recordingSession();
    const first = inputsFor(session);
    const controller = createVoyageController(first);
    for (let event = 0; event < 8; event += 1) controller.wheel(20);
    expect(calls).toEqual(['focus p']);
    controller.sync({ ...first, target: { stop: 'planet', systemId: 's', planetId: 'p', regionId: null } });
    // Another 300 pixels: well short of the span of four times that the next stop asks for.
    for (let event = 0; event < 15; event += 1) controller.wheel(20);
    expect(calls).toEqual(['focus p']);
    // The camera follows it meanwhile, farther than its new stop.
    expect(mockControl!.zoom?.scale ?? 1).toBeGreaterThan(1.8);
  });

  it('moves again from the stop it left, once Back has brought the view there', () => {
    const { session, calls } = recordingSession();
    const first = inputsFor(session);
    const controller = createVoyageController(first);
    controller.wheel(100);
    expect(calls).toEqual(['focus p']);
    controller.sync({ ...first, target: { stop: 'planet', systemId: 's', planetId: 'p', regionId: null } });
    // Back, by the pill: the view is where the notch left from, and a notch moves from there at once.
    controller.sync(first);
    controller.wheel(100);
    expect(calls).toEqual(['focus p', 'focus p']);
  });

  it('never leaves the camera off its stop for what a turn had left after a stop the screen was slow to take', () => {
    const { session, calls } = recordingSession();
    const first = inputsFor(session);
    const controller = createVoyageController(first);
    // A hard fling: a stop now and more than another stop's worth, waiting for the screen.
    for (let event = 0; event < 46; event += 1) controller.wheel(20);
    expect(calls).toEqual(['focus p']);
    jest.advanceTimersByTime(300);
    controller.sync({ ...first, target: { stop: 'planet', systemId: 's', planetId: 'p', regionId: null } });
    mockControl!.afterFrame?.({ dt: 1 / 30, flying: true, globe: null, size: first.size, programs: 0 });
    expect(calls).toEqual(['focus p', 'focus p']);
    expect(mockControl!.zoom).not.toBeNull();
    jest.advanceTimersByTime(300);
    expect(mockControl!.zoom).toBeNull();
  });

  it('moves a stop for each notch of a quick turn, one each time the screen has taken the last', () => {
    const { session, calls } = recordingSession();
    const first = inputsFor(session);
    const controller = createVoyageController(first);
    for (let notch = 0; notch < 3; notch += 1) controller.wheel(100);
    // Three notches: the first stop now; the other two wait, each for the screen to take the stop before it.
    expect(calls).toEqual(['focus p']);
    controller.sync({ ...first, target: { stop: 'planet', systemId: 's', planetId: 'p', regionId: null } });
    mockControl!.afterFrame?.({ dt: 1 / 30, flying: true, globe: null, size: first.size, programs: 0 });
    expect(calls).toEqual(['focus p', 'focus p']);
    controller.sync({ ...first, target: { stop: 'star', systemId: 's', planetId: null, regionId: null } });
    mockControl!.afterFrame?.({ dt: 1 / 30, flying: true, globe: null, size: first.size, programs: 0 });
    expect(calls).toEqual(['focus p', 'focus p', 'focus p']);
    // Three notches, three stops: nothing is left.
    controller.sync({ ...first, target: { stop: 'universe', systemId: null, planetId: null, regionId: null } });
    mockControl!.afterFrame?.({ dt: 1 / 30, flying: true, globe: null, size: first.size, programs: 0 });
    expect(calls).toHaveLength(3);
  });

  it('under reduced motion moves one stop for a notch, then rests before it moves another', () => {
    const { session, calls } = recordingSession();
    const controller = createVoyageController({ ...inputsFor(session), reducedMotion: true });
    controller.wheel(100);
    controller.wheel(100);
    expect(calls).toEqual(['focus p']);
    jest.advanceTimersByTime(300);
    controller.wheel(100);
    expect(calls).toEqual(['focus p', 'focus p']);
  });

  it('leaves no timer behind when the stage goes, and is ready again if the stage stays', () => {
    const { session, calls } = recordingSession();
    const controller = createVoyageController(inputsFor(session));
    controller.wheel(30);
    expect(jest.getTimerCount()).toBe(1);
    controller.dispose();
    expect(jest.getTimerCount()).toBe(0);
    controller.wheel(100);
    expect(calls).toEqual(['focus p']);
  });
});

/** A finger as React Native reports it: its identifier and where it is on the page. */
type Touch = { readonly id: number; readonly x: number; readonly y: number };

/** The responder event of fingers `down`, with the touch history PanResponder reads its deltas from. */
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

describe('the fingers on the stage', () => {
  const universe: UniverseView = { kind: 'universe' };
  const inputsFor = (session: UniverseMapSession, onGesture: (line: string) => void): VoyageInputs => ({
    session,
    view: universe,
    target: { stop: 'universe', systemId: null, planetId: null, regionId: null },
    size: { width: 390, height: 844 },
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: false,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
    onGesture,
  });
  /** A stage over the whole universe with one star at (200, 380), driven through its responder as touches arrive. */
  function stage() {
    const { session, calls } = recordingSession();
    const lines: string[] = [];
    const controller = createVoyageController(inputsFor(session, (line) => lines.push(line)));
    controller.setAnchors([anchor('star', 'system', 200, 380)]);
    const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
    let time = 0;
    const fingers = (phase: 'start' | 'move' | 'end', down: readonly Touch[]) => {
      time += 16;
      const event = touchEvent(down, time);
      if (phase === 'start' && handlers['onResponderGrant'] && !granted) {
        granted = true;
        handlers['onResponderGrant'](event);
      } else if (phase === 'start') handlers['onResponderStart']!(event);
      else if (phase === 'move') handlers['onResponderMove']!(event);
      else {
        handlers['onResponderEnd']!(event);
        if (down.length === 0) {
          handlers['onResponderRelease']!(event);
          granted = false;
        }
      }
    };
    let granted = false;
    const inputsNow = () => inputsFor(session, (line) => lines.push(line));
    return { controller, calls, lines, fingers, inputsNow };
  }

  it('says a gesture has just been made, for a moment, so a click after a drag is not a tap on bare ground', () => {
    const now = jest.spyOn(performance, 'now').mockReturnValue(1000);
    const { controller, fingers } = stage();
    expect(controller.justGestured()).toBe(false);
    fingers('start', [
      { id: 0, x: 170, y: 380 },
      { id: 1, x: 230, y: 380 },
    ]);
    expect(controller.justGestured()).toBe(true);
    now.mockReturnValue(1349);
    expect(controller.justGestured()).toBe(true);
    now.mockReturnValue(1351);
    expect(controller.justGestured()).toBe(false);
    now.mockRestore();
  });

  it('says so from the moment the finger lifts, so a drag held still before letting go is not a tap either', () => {
    const now = jest.spyOn(performance, 'now').mockReturnValue(1000);
    const { controller, fingers } = stage();
    fingers('start', [{ id: 0, x: 60, y: 600 }]);
    fingers('move', [{ id: 0, x: 60, y: 630 }]);
    // The finger rests where it is for longer than the moment, then lifts: the browser sends its click now.
    now.mockReturnValue(1800);
    fingers('end', []);
    expect(controller.justGestured()).toBe(true);
    now.mockReturnValue(2151);
    expect(controller.justGestured()).toBe(false);
    now.mockRestore();
  });

  it('pause a pinch when one finger lifts, carry it on when a finger lands again, and decide when the last one lifts', () => {
    const { calls, lines, fingers } = stage();
    fingers('start', [
      { id: 0, x: 170, y: 380 },
      { id: 1, x: 230, y: 380 },
    ]);
    fingers('move', [
      { id: 0, x: 155, y: 380 },
      { id: 1, x: 245, y: 380 },
    ]);
    // One finger lifts: nothing moves a stop yet, and the name under the other finger stays where it is.
    fingers('end', [{ id: 0, x: 155, y: 380 }]);
    expect(lines.at(-1)).toBe('pinch ×1.50 · a finger lifted');
    expect(calls).toEqual([]);
    // It lands again close to the other: the pinch goes on from ×1.50, it does not jump back to ×1.
    fingers('start', [
      { id: 0, x: 155, y: 380 },
      { id: 2, x: 215, y: 380 },
    ]);
    expect(lines.at(-1)).toBe('pinch ×1.50');
    fingers('move', [
      { id: 0, x: 155, y: 380 },
      { id: 2, x: 245, y: 380 },
    ]);
    expect(lines.at(-1)).toBe('pinch ×2.25');
    fingers('end', [{ id: 2, x: 245, y: 380 }]);
    fingers('end', []);
    expect(calls).toEqual(['focus star']);
    expect(lines.at(-1)).toBe('pinch ×2.25 → in (a stop is ×1.40)');
  });

  it('crosses two stops for a long pinch, the second once the screen has taken the first and the camera has landed', () => {
    const { controller, calls, lines, fingers, inputsNow } = stage();
    fingers('start', [
      { id: 0, x: 180, y: 380 },
      { id: 1, x: 220, y: 380 },
    ]);
    fingers('move', [
      { id: 0, x: 80, y: 380 },
      { id: 1, x: 320, y: 380 },
    ]);
    fingers('end', [{ id: 1, x: 320, y: 380 }]);
    fingers('end', []);
    // ×6 is a step and a span: the star now, a planet of it next.
    expect(calls).toEqual(['focus star']);
    expect(lines.at(-1)).toBe('pinch ×6.00 → in, 2 stops (a stop is ×1.40)');
    controller.sync({
      ...inputsNow(),
      view: { kind: 'system', system: { objectId: 'star' } } as unknown as UniverseView,
      target: { stop: 'star', systemId: 'star', planetId: null, regionId: null },
    });
    controller.setAnchors([anchor('planet', 'planet', 200, 380)]);
    const frame = (flying: boolean) =>
      mockControl!.afterFrame?.({ dt: 1 / 30, flying, globe: null, size: { width: 390, height: 844 }, programs: 0 });
    frame(true);
    expect(calls).toEqual(['focus star']);
    frame(false);
    expect(calls).toEqual(['focus star', 'focus planet']);
    controller.sync({
      ...inputsNow(),
      target: { stop: 'planet', systemId: 'star', planetId: 'planet', regionId: null },
    });
    frame(false);
    expect(calls).toEqual(['focus star', 'focus planet']);
  });

  it('moves nothing more when the person goes somewhere else (Back) while the stops are still being crossed', () => {
    const { controller, calls, fingers, inputsNow } = stage();
    fingers('start', [
      { id: 0, x: 180, y: 380 },
      { id: 1, x: 220, y: 380 },
    ]);
    fingers('move', [
      { id: 0, x: 80, y: 380 },
      { id: 1, x: 320, y: 380 },
    ]);
    fingers('end', [{ id: 1, x: 320, y: 380 }]);
    fingers('end', []);
    controller.sync({ ...inputsNow(), target: { stop: 'star', systemId: 'star', planetId: null, regionId: null } });
    // Back, before the second stop: the view is the whole universe again, and nothing more is moved.
    controller.sync(inputsNow());
    controller.setAnchors([anchor('planet', 'planet', 200, 380)]);
    mockControl!.afterFrame?.({
      dt: 1 / 30,
      flying: false,
      globe: null,
      size: { width: 390, height: 844 },
      programs: 0,
    });
    expect(calls).toEqual(['focus star']);
  });

  it('moves nothing more once a finger lands anywhere on the stage, a button’s included, so no stop changes under it', () => {
    const { controller, calls, fingers, inputsNow } = stage();
    fingers('start', [
      { id: 0, x: 180, y: 380 },
      { id: 1, x: 220, y: 380 },
    ]);
    fingers('move', [
      { id: 0, x: 80, y: 380 },
      { id: 1, x: 320, y: 380 },
    ]);
    fingers('end', [{ id: 1, x: 320, y: 380 }]);
    fingers('end', []);
    controller.sync({ ...inputsNow(), target: { stop: 'star', systemId: 'star', planetId: null, regionId: null } });
    const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
    handlers['onStartShouldSetResponderCapture']!(touchEvent([{ id: 7, x: 300, y: 600 }], 9000));
    controller.setAnchors([anchor('planet', 'planet', 200, 380)]);
    mockControl!.afterFrame?.({
      dt: 1 / 30,
      flying: false,
      globe: null,
      size: { width: 390, height: 844 },
      programs: 0,
    });
    expect(calls).toEqual(['focus star']);
  });

  it('moves nothing more once a new touch comes while the stops are still being crossed', () => {
    const { controller, calls, fingers, inputsNow } = stage();
    fingers('start', [
      { id: 0, x: 180, y: 380 },
      { id: 1, x: 220, y: 380 },
    ]);
    fingers('move', [
      { id: 0, x: 80, y: 380 },
      { id: 1, x: 320, y: 380 },
    ]);
    fingers('end', [{ id: 1, x: 320, y: 380 }]);
    fingers('end', []);
    expect(calls).toEqual(['focus star']);
    // A finger turning the view takes over: the second stop is not moved.
    fingers('start', [{ id: 3, x: 100, y: 600 }]);
    fingers('move', [{ id: 3, x: 160, y: 600 }]);
    fingers('end', []);
    controller.sync({ ...inputsNow(), target: { stop: 'star', systemId: 'star', planetId: null, regionId: null } });
    controller.setAnchors([anchor('planet', 'planet', 200, 380)]);
    mockControl!.afterFrame?.({
      dt: 1 / 30,
      flying: false,
      globe: null,
      size: { width: 390, height: 844 },
      programs: 0,
    });
    expect(calls).toEqual(['focus star']);
  });

  it('let go of the ship when a second finger comes, so the ship is not left held after the pinch', () => {
    const { calls, lines, fingers } = stage();
    // The ship parks at the middle, 0.675 of the way down.
    fingers('start', [{ id: 0, x: 195, y: 570 }]);
    expect(lines.at(-1)).toBe('ship held');
    fingers('move', [{ id: 0, x: 195, y: 540 }]);
    fingers('start', [
      { id: 0, x: 195, y: 540 },
      { id: 1, x: 195, y: 470 },
    ]);
    expect(lines).toContain('ship → home: a second finger came');
    fingers('end', []);
    expect(lines.at(-1)).toBe('pinch ×1.00 → back (a stop is ×1.40)');
    expect(calls).toEqual([]);
  });

  /** A finger held left of the star at (200, 380) moves 100 pt nearer and lifts, all within a fifth of a second. */
  const flickIn = (fingers: ReturnType<typeof stage>['fingers'], frame: () => unknown) => {
    for (let step = 1; step <= 6; step++) {
      fingers('move', [{ id: 0, x: 45 + (100 * step) / 6, y: 380 }]);
      frame();
    }
    fingers('end', []);
  };

  it('a star takes a ship held inside its ring, flies there, and the finger then neither moves nor drops it', () => {
    const { calls, lines, fingers } = stage();
    const frame = () =>
      mockControl!.afterFrame?.({
        dt: 1 / 30,
        flying: false,
        globe: null,
        size: { width: 390, height: 844 },
        programs: 0,
      });
    fingers('start', [{ id: 0, x: 195, y: 570 }]);
    for (let step = 1; step <= 20; step++) {
      fingers('move', [{ id: 0, x: 195 - (90 * step) / 20, y: 570 - (190 * step) / 20 }]);
      frame();
    }
    for (let step = 0; step < 30 && !lines.includes('ship held → taken by star'); step++) frame();
    expect(lines).toContain('ship held → taken by star');
    // The finger is still down: moving it away does not take the ship back.
    fingers('move', [{ id: 0, x: 40, y: 700 }]);
    for (let step = 0; step < 60 && calls.length === 0; step++) frame();
    expect(calls).toEqual(['focus star']);
    fingers('end', []);
    expect(lines.at(-1)).not.toMatch(/let go/);
    for (let step = 0; step < 30; step++) frame();
    expect(calls).toEqual(['focus star']);
  });

  it('a star does not take a ship held inside its ring for less than a quarter of a second', () => {
    const { calls, lines, fingers } = stage();
    const frame = () =>
      mockControl!.afterFrame?.({
        dt: 1 / 30,
        flying: false,
        globe: null,
        size: { width: 390, height: 844 },
        programs: 0,
      });
    fingers('start', [{ id: 0, x: 195, y: 570 }]);
    for (let step = 1; step <= 20; step++) {
      fingers('move', [{ id: 0, x: 195 - (150 * step) / 20, y: 570 - (190 * step) / 20 }]);
      frame();
    }
    for (let step = 0; step < 30; step++) frame();
    // Into the ring for a few frames and out again: the ship stays in the hand.
    for (let step = 0; step < 4; step++) {
      fingers('move', [{ id: 0, x: 100, y: 380 }]);
      frame();
    }
    for (let step = 0; step < 20; step++) {
      fingers('move', [{ id: 0, x: 20, y: 600 }]);
      frame();
    }
    expect(lines).not.toContain('ship held → taken by star');
    expect(calls).toEqual([]);
  });

  it('draw a ship let go near a star into it, then fly there', () => {
    const { calls, lines, fingers } = stage();
    const frame = () =>
      mockControl!.afterFrame?.({
        dt: 1 / 30,
        flying: false,
        globe: null,
        size: { width: 390, height: 844 },
        programs: 0,
      });
    fingers('start', [{ id: 0, x: 195, y: 570 }]);
    // Held 155 pt left of the star, outside the ring it takes a held ship from: today's pull never reached this far.
    for (let step = 1; step <= 20; step++) {
      fingers('move', [{ id: 0, x: 195 - (150 * step) / 20, y: 570 - (190 * step) / 20 }]);
      frame();
    }
    for (let step = 0; step < 30; step++) frame();
    expect(lines.at(-1)).toMatch(/^ship held · pulled to star \((gently|firmly|strongly)\)$/);
    // Then a flick toward it, let go before the star has had time to take it.
    flickIn(fingers, frame);
    expect(lines.at(-1)).toBe('ship let go → drawn into star');
    expect(calls).toEqual([]);
    for (let step = 0; step < 60 && calls.length === 0; step++) frame();
    expect(calls).toEqual(['focus star']);
    expect(lines.at(-1)).toBe('ship drawn in → star');
  });

  it('stop drawing the ship in when a pinch begins: nothing flies but what the pinch asks for', () => {
    const { calls, lines, fingers } = stage();
    const frame = () =>
      mockControl!.afterFrame?.({
        dt: 1 / 30,
        flying: false,
        globe: null,
        size: { width: 390, height: 844 },
        programs: 0,
      });
    fingers('start', [{ id: 0, x: 195, y: 570 }]);
    for (let step = 1; step <= 20; step++) {
      fingers('move', [{ id: 0, x: 195 - (150 * step) / 20, y: 570 - (190 * step) / 20 }]);
      frame();
    }
    for (let step = 0; step < 30; step++) frame();
    flickIn(fingers, frame);
    expect(lines.at(-1)).toBe('ship let go → drawn into star');
    frame();
    fingers('start', [
      { id: 1, x: 170, y: 600 },
      { id: 2, x: 230, y: 600 },
    ]);
    for (let step = 0; step < 60; step++) frame();
    fingers('end', [{ id: 2, x: 230, y: 600 }]);
    fingers('end', []);
    for (let step = 0; step < 60; step++) frame();
    expect(calls).toEqual([]);
  });

  it('fly the ship by W A S D, pulled as a finger would pull it, and let it go where it is when the keys rest', () => {
    jest.useFakeTimers();
    try {
      const { controller, calls, lines } = stage();
      const frame = () =>
        mockControl!.afterFrame?.({
          dt: 1 / 30,
          flying: false,
          globe: null,
          size: { width: 390, height: 844 },
          programs: 0,
        });
      frame();
      // The ship parks at (195, 570) and the star is at (200, 380): one press of W brings it within the star's pull,
      // still outside the ring the star takes it from.
      expect(controller.key('w')).toBe(true);
      for (let step = 0; step < 30; step++) frame();
      expect(lines).toContain('ship flown by keys');
      expect(lines.at(-1)).toMatch(/^ship held · pulled to star/);
      jest.advanceTimersByTime(700);
      for (let step = 0; step < 30; step++) frame();
      expect(lines.at(-1)).toMatch(/^ship let go .* → stays$/);
      expect(calls).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a key held down does not take back a ship a star has just taken from it', () => {
    jest.useFakeTimers();
    try {
      const { controller, calls, lines } = stage();
      const frame = () =>
        mockControl!.afterFrame?.({
          dt: 1 / 30,
          flying: false,
          globe: null,
          size: { width: 390, height: 844 },
          programs: 0,
        });
      frame();
      // Pressed toward the star until it takes the ship...
      for (let press = 0; press < 8 && !lines.includes('ship held → taken by star'); press++) {
        controller.key('w');
        for (let step = 0; step < 4; step++) frame();
      }
      for (let step = 0; step < 60 && !lines.includes('ship held → taken by star'); step++) frame();
      expect(lines).toContain('ship held → taken by star');
      // ... then W, still down, repeats every frame while the ship falls in: none of it takes the ship back.
      for (let step = 0; step < 60 && calls.length === 0; step++) {
        expect(controller.key('w')).toBe(false);
        frame();
      }
      expect(calls).toEqual(['focus star']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a star takes a ship held near it from the keys, and their rest then drops nothing', () => {
    jest.useFakeTimers();
    try {
      const { controller, calls, lines } = stage();
      const frame = () =>
        mockControl!.afterFrame?.({
          dt: 1 / 30,
          flying: false,
          globe: null,
          size: { width: 390, height: 844 },
          programs: 0,
        });
      frame();
      // Presses of W take the ship most of the way to the star, well inside its ring, until the star takes it.
      expect(controller.key('w')).toBe(true);
      for (let press = 1; press < 8; press++) {
        controller.key(press % 2 === 0 ? 'w' : 'W');
        for (let step = 0; step < 4; step++) frame();
      }
      for (let step = 0; step < 60 && calls.length === 0; step++) frame();
      expect(lines).toContain('ship held → taken by star');
      expect(calls).toEqual(['focus star']);
      jest.advanceTimersByTime(700);
      for (let step = 0; step < 30; step++) frame();
      expect(calls).toEqual(['focus star']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('let go of a ship the keys hold, with no drop, when a flight starts before the keys rest', () => {
    jest.useFakeTimers();
    try {
      const { session, calls } = recordingSession();
      const first = inputsFor(session, () => undefined);
      const controller = createVoyageController(first);
      controller.setAnchors([anchor('star', 'system', 200, 380)]);
      const frame = () =>
        mockControl!.afterFrame?.({
          dt: 1 / 30,
          flying: false,
          globe: null,
          size: { width: 390, height: 844 },
          programs: 0,
        });
      frame();
      for (let press = 0; press < 8; press++) {
        controller.key('w');
        for (let step = 0; step < 4; step++) frame();
      }
      // A tap on a place flies there: the screen hands the controller a new target.
      controller.sync({ ...first, target: { stop: 'star', systemId: 'star', planetId: null, regionId: null } });
      jest.advanceTimersByTime(700);
      for (let step = 0; step < 30; step++) frame();
      expect(calls).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  describe('the ship keys, against everything else', () => {
    const keysStage = () => {
      const { session, calls } = recordingSession();
      const camera = jest.fn();
      (session as unknown as { camera: typeof camera }).camera = camera;
      const lines: string[] = [];
      const controller = createVoyageController(inputsFor(session, (line) => lines.push(line)));
      controller.setAnchors([anchor('star', 'system', 200, 380)]);
      const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
      let time = 0;
      const touchAt = (phase: 'grant' | 'start' | 'move' | 'end' | 'release', down: readonly Touch[]) => {
        time += 16;
        const name = {
          grant: 'onResponderGrant',
          start: 'onResponderStart',
          move: 'onResponderMove',
          end: 'onResponderEnd',
          release: 'onResponderRelease',
        }[phase];
        handlers[name]!(touchEvent(down, time));
      };
      const frame = (flying = false) =>
        mockControl!.afterFrame?.({ dt: 1 / 30, flying, globe: null, size: { width: 390, height: 844 }, programs: 0 });
      const pressW = (times: number) => {
        for (let press = 0; press < times; press++) {
          controller.key('w');
          for (let step = 0; step < 4; step++) frame();
        }
      };
      return { controller, calls, lines, camera, touchAt, frame, pressW };
    };
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('never turn the view', () => {
      const { pressW, camera, frame } = keysStage();
      frame();
      pressW(3);
      expect(camera).not.toHaveBeenCalled();
    });

    it('leave nothing behind when the stage goes: no let-go after it', () => {
      const { controller, calls, frame, pressW } = keysStage();
      frame();
      // Into the star's ring but not yet taken: the keys' rest would drop the ship there, and it would be drawn in.
      pressW(3);
      controller.dispose();
      jest.advanceTimersByTime(2000);
      for (let step = 0; step < 30; step++) frame();
      expect(calls).toEqual([]);
    });

    it('do nothing while the ship is hidden for a flight, even once they hold it', () => {
      const { controller, frame, pressW } = keysStage();
      frame();
      pressW(2);
      for (let step = 0; step < 20; step++) frame(true);
      expect(controller.key('w')).toBe(false);
    });

    it('give the ship up, with no drop, when two fingers begin a pinch', () => {
      const { controller, calls, touchAt, frame, pressW } = keysStage();
      frame();
      pressW(8);
      touchAt('grant', [
        { id: 1, x: 120, y: 650 },
        { id: 2, x: 260, y: 650 },
      ]);
      expect(controller.key('w')).toBe(false);
      jest.advanceTimersByTime(2000);
      for (let step = 0; step < 30; step++) frame();
      touchAt('end', []);
      touchAt('release', []);
      expect(calls).toEqual([]);
    });

    it('give the ship to a finger that takes it: the keys no longer let it go', () => {
      const { calls, touchAt, frame, pressW, lines } = keysStage();
      frame();
      pressW(2);
      const at = { id: 0, x: 195, y: 526 };
      touchAt('grant', [at]);
      expect(lines.at(-1)).toBe('ship held');
      jest.advanceTimersByTime(2000);
      for (let step = 0; step < 10; step++) frame();
      expect(calls).toEqual([]);
      expect(lines.at(-1)).not.toMatch(/let go/);
    });
  });

  it('leave the ship keys to the ship: they never turn the view, and do nothing while a finger holds it', () => {
    const { controller, fingers } = stage();
    fingers('start', [{ id: 0, x: 195, y: 570 }]);
    expect(controller.key('d')).toBe(false);
    fingers('end', []);
    expect(controller.key('x')).toBe(false);
  });

  it('take a shaking finger on the ship for a tap, not a drop', () => {
    const { calls, lines, fingers } = stage();
    fingers('start', [{ id: 0, x: 195, y: 570 }]);
    fingers('move', [{ id: 0, x: 197, y: 572 }]);
    fingers('end', []);
    expect(lines.at(-1)).toBe('ship tapped → home');
    expect(calls).toEqual([]);
  });
});

describe('the ship on the ground', () => {
  const size = { width: 390, height: 844 };
  const landedView: UniverseView = { kind: 'planet', planet: descriptor('p'), landed: true };
  /** Regions: `home` is the one the camera comes down over; `east` is another, opened one. */
  const planet = {
    labels: [
      { objectId: 'home', x: 0, lat: 0 },
      { objectId: 'east', x: 100, lat: 0 },
    ],
  } as unknown as VoyageInputs['planet'];

  function ground(options: { reducedMotion?: boolean } = {}) {
    const { session } = recordingSession();
    const told: { id: string | null; at: { x: number; y: number } | null }[] = [];
    const first: VoyageInputs = {
      session,
      view: landedView,
      target: { stop: 'ground', systemId: 's', planetId: 'p', regionId: null },
      size,
      turn: { x: 0, y: 0 },
      planet,
      siblings: [],
      reducedMotion: options.reducedMotion === true,
      universeFocus: {} as VoyageInputs['universeFocus'],
      systemFocus: () => undefined,
      onStands: (stands) => told.push(stands),
    };
    const controller = createVoyageController(first);
    /** What the land under a point of the screen is, set by the test. */
    let under: string | null = null;
    const frame = (seconds = 1 / 30, flying = false) => {
      let drawnShip = null as ReturnType<NonNullable<VoyageControl['afterFrame']>>;
      for (let step = 0; step < Math.round(seconds * 30); step++)
        drawnShip =
          mockControl!.afterFrame?.({
            dt: 1 / 30,
            flying,
            globe: null,
            size,
            programs: 0,
            regionAt: () => under,
          }) ?? null;
      return drawnShip;
    };
    const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
    let granted = false;
    const finger = (phase: 'start' | 'move' | 'end', x: number, y: number) => {
      const event = touchEvent(phase === 'end' ? [] : [{ id: 0, x, y }], 16);
      if (phase === 'start') {
        if (!granted) {
          granted = true;
          handlers['onResponderGrant']!(event);
        } else handlers['onResponderStart']!(event);
      } else if (phase === 'move') handlers['onResponderMove']!(event);
      else {
        handlers['onResponderEnd']!(event);
        handlers['onResponderRelease']!(event);
        granted = false;
      }
    };
    return { controller, told, frame, finger, setUnder: (id: string | null) => (under = id) };
  }

  it('stands on the region the camera came down over, upright, with a shadow and no flame, and says its name', () => {
    const { controller, told, frame } = ground();
    controller.setAnchors([anchor('home', 'region', 195, 380), anchor('east', 'region', 300, 380)]);
    const ship = frame(1.5)!;
    expect(ship.x).toBeCloseTo(195, 0);
    expect(ship.y).toBeCloseTo(380 - 14, 0);
    expect(ship.heading).toBe(0);
    expect(ship.flame).toBe(0);
    expect(ship.shadow).toBeDefined();
    expect(told.at(-1)).toEqual({ id: 'home', at: null });
  });

  it('stays landed at its spot on screen, not in the sky, when the view turns away from its region', () => {
    const { controller, told, frame, setUnder } = ground();
    controller.setAnchors([anchor('home', 'region', 195, 380)]);
    frame(1);
    // The view turns: the region leaves the screen (it is no longer facing the camera).
    controller.setAnchors([anchor('home', 'region', 195, 380, false)]);
    setUnder(null);
    const ship = frame(2)!;
    expect(ship.x).toBeCloseTo(195, 0);
    expect(ship.y).toBeCloseTo(844 * 0.675, 0);
    expect(ship.flame).toBe(0);
    expect(ship.heading).toBe(0);
    expect(ship.shadow!.opacity).toBeGreaterThan(0.3);
    // Over the sea or land not reached, no name.
    expect(told.at(-1)).toEqual({ id: null, at: null });
  });

  it('stands on its region again after a flight, not at the spot it parked at before it', () => {
    const { controller, frame } = ground();
    controller.setAnchors([anchor('home', 'region', 195, 380, false)]);
    frame(1);
    frame(1, true);
    controller.setAnchors([anchor('home', 'region', 195, 380)]);
    const ship = frame(3)!;
    expect(ship.y).toBeCloseTo(380 - 14, 0);
  });

  it('names another opened region once the ship stands over it, hung under the ship, and never closed land', () => {
    const { controller, told, frame, setUnder } = ground();
    controller.setAnchors([anchor('home', 'region', 195, 380, false), anchor('east', 'region', 195, 700, true)]);
    setUnder('east');
    frame(2);
    expect(told.at(-1)?.id).toBe('east');
    expect(told.at(-1)?.at?.x).toBeCloseTo(195, 0);
    expect(told.at(-1)?.at?.y).toBeGreaterThan(844 * 0.675);
    setUnder(null);
    frame(0.2);
    expect(told.at(-1)).toEqual({ id: null, at: null });
  });

  it('lifts off when taken, flame on, and settles when let go, saying nothing while it is up', () => {
    const { controller, told, frame, finger } = ground();
    controller.setAnchors([anchor('home', 'region', 195, 380)]);
    const rest = frame(1.5)!;
    finger('start', rest.x, rest.y);
    finger('move', 150, 300);
    finger('move', 120, 300);
    const up = frame(0.6)!;
    expect(up.flame).toBeGreaterThanOrEqual(0.16);
    // It has risen off the ground: the gap between it and its shadow is wider than when it stood.
    expect(up.shadow!.y - up.y).toBeGreaterThan(rest.shadow!.y - rest.y + 8);
    expect(up.shadow!.opacity).toBeLessThan(rest.shadow!.opacity);
    expect(told.at(-1)).toEqual({ id: null, at: null });
    finger('end', 120, 300);
    const down = frame(0.5)!;
    expect(down.flame).toBe(0);
    expect(down.shadow!.opacity).toBeCloseTo(rest.shadow!.opacity, 1);
  });

  it('is lifted while held and still when let go, with no tween, under reduced motion', () => {
    const { controller, frame, finger } = ground({ reducedMotion: true });
    controller.setAnchors([anchor('home', 'region', 195, 380)]);
    const rest = frame(0.1)!;
    finger('start', rest.x, rest.y);
    finger('move', 120, 300);
    finger('move', 119, 300);
    const up = frame(0.04)!;
    expect(up.flame).toBeGreaterThanOrEqual(0.16);
    expect(up.y).toBeLessThan(300);
    finger('end', 119, 300);
    const down = frame(0.04)!;
    expect(down.flame).toBe(0);
    expect(down.y).toBeCloseTo(300, 0);
  });

  it('says nothing, and has no shadow, at any other stop', () => {
    const { session } = recordingSession();
    const told: unknown[] = [];
    createVoyageController({
      session,
      view: { kind: 'system', system: descriptor('s') },
      target: { stop: 'star', systemId: 's', planetId: null, regionId: null },
      size,
      turn: { x: 0, y: 0 },
      planet: null,
      siblings: [],
      reducedMotion: false,
      universeFocus: {} as VoyageInputs['universeFocus'],
      systemFocus: () => undefined,
      onStands: (stands) => told.push(stands),
    });
    const ship = mockControl!.afterFrame!({ dt: 1 / 30, flying: false, globe: null, size, programs: 0 });
    expect(ship?.shadow).toBeUndefined();
    expect(told).toEqual([]);
  });
});

describe('a fall into the stop (a friend’s Universe after the crossing film)', () => {
  it('shows no flight line for it, and times it as a leg of its own', () => {
    const { session } = recordingSession();
    const told: boolean[] = [];
    const legs: string[] = [];
    createVoyageController({
      session,
      view: { kind: 'universe' },
      target: { stop: 'universe', systemId: null, planetId: null, regionId: null },
      size: { width: 390, height: 844 },
      turn: { x: 0, y: 0 },
      planet: null,
      siblings: [],
      reducedMotion: false,
      universeFocus: {} as VoyageInputs['universeFocus'],
      systemFocus: () => undefined,
      onFlying: (flying) => told.push(flying),
      onFlight: (leg) => legs.push(leg.label),
    });
    const frame = (flying: boolean, falling = false) =>
      mockControl!.afterFrame?.({
        dt: 1 / 30,
        flying,
        falling,
        globe: null,
        size: { width: 390, height: 844 },
        programs: 0,
      });
    frame(true, true);
    frame(true, true);
    frame(false);
    expect(told).toEqual([]);
    expect(legs).toEqual(['fall']);
    // A flight that is not a fall is said as ever.
    frame(true);
    frame(false);
    expect(told).toEqual([true, false]);
  });
});

describe('a press on the land that no name took', () => {
  const size = { width: 390, height: 844 };
  const planet = { labels: [{ objectId: 'home', x: 0, lat: 0 }] } as unknown as VoyageInputs['planet'];

  /** A controller at `stop` of planet `p`, with `onMap` where the map opens, and the land under a press set by the test. */
  function atStop(stop: 'planet' | 'ground', mapOpens: boolean) {
    const { session, calls } = recordingSession();
    const onMap = jest.fn();
    const controller = createVoyageController({
      session,
      view: { kind: 'planet', planet: descriptor('p'), landed: stop === 'ground' },
      target: { stop, systemId: 's', planetId: 'p', regionId: null },
      size,
      turn: { x: 0, y: 0 },
      planet,
      siblings: [],
      reducedMotion: true,
      universeFocus: {} as VoyageInputs['universeFocus'],
      systemFocus: () => undefined,
      ...(mapOpens ? { onMap } : {}),
    });
    controller.setOrigin(10, 20);
    const asked: { x: number; y: number }[] = [];
    /** One frame, with the opened region under any point `under` says (the sea and land not reached: null). */
    const frame = (under: string | null, withHit = true) =>
      mockControl!.afterFrame?.({
        dt: 1 / 30,
        flying: false,
        // The globe's disc: a press at stage (100, 200) is inside it, one at (10, 10) is in the sky round it.
        globe: { x: 195, y: 350, radiusPx: 200 },
        size,
        programs: 0,
        ...(withHit
          ? {
              regionAt: (x: number, y: number) => {
                asked.push({ x, y });
                return under;
              },
            }
          : {}),
      });
    const press = (pageX: number, pageY: number) =>
      controller.tapBare({ nativeEvent: { pageX, pageY } } as unknown as Parameters<typeof controller.tapBare>[0]);
    return { controller, calls, onMap, frame, press, asked };
  }

  it.each(['planet', 'ground'] as const)(
    'focuses the region under it at the %s stop, in the stage’s own points',
    (stop) => {
      const { calls, onMap, frame, press, asked } = atStop(stop, true);
      frame('east');
      press(110, 220);
      // The press is turned into the stage's points with the origin the stage reported.
      expect(asked).toEqual([{ x: 100, y: 200 }]);
      expect(calls).toEqual(['focus east']);
      expect(onMap).not.toHaveBeenCalled();
    },
  );

  it('opens the map from bare ground, and lands on the planet from its bare globe', () => {
    const ground = atStop('ground', true);
    ground.frame(null);
    ground.press(110, 220);
    expect(ground.onMap).toHaveBeenCalledTimes(1);
    expect(ground.calls).toEqual([]);

    const orbit = atStop('planet', true);
    orbit.frame(null);
    orbit.press(110, 220);
    expect(orbit.calls).toEqual(['land']);
    expect(orbit.onMap).not.toHaveBeenCalled();
  });

  it('does nothing at the planet stop in the sky round the globe', () => {
    const orbit = atStop('planet', true);
    orbit.frame(null);
    orbit.press(20, 30);
    expect(orbit.calls).toEqual([]);
    expect(orbit.onMap).not.toHaveBeenCalled();
  });

  it('treats a press with no point, or before any frame has drawn the land, as bare ground', () => {
    const noPoint = atStop('ground', true);
    noPoint.frame('east');
    noPoint.controller.tapBare({ nativeEvent: {} } as unknown as Parameters<typeof noPoint.controller.tapBare>[0]);
    expect(noPoint.onMap).toHaveBeenCalledTimes(1);
    expect(noPoint.calls).toEqual([]);

    const early = atStop('ground', true);
    early.press(110, 220);
    expect(early.onMap).toHaveBeenCalledTimes(1);
    const unseen = atStop('ground', true);
    unseen.frame('east', false);
    unseen.press(110, 220);
    expect(unseen.onMap).toHaveBeenCalledTimes(1);
  });

  it('does not open a map that cannot open, but still focuses a region', () => {
    const { calls, frame, press } = atStop('ground', false);
    frame(null);
    press(110, 220);
    expect(calls).toEqual([]);
    frame('east');
    press(110, 220);
    expect(calls).toEqual(['focus east']);
  });

  it('is not a tap while a gesture has only just ended', () => {
    const now = jest.spyOn(performance, 'now').mockReturnValue(1000);
    const { controller, calls, onMap, frame, press } = atStop('ground', true);
    frame('east');
    const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
    // One finger that turns the land: its end is not a press on whatever lies under it.
    handlers['onResponderGrant']!(touchEvent([{ id: 0, x: 100, y: 400 }], 1));
    handlers['onResponderMove']!(touchEvent([{ id: 0, x: 160, y: 400 }], 2));
    handlers['onResponderEnd']!(touchEvent([], 3));
    handlers['onResponderRelease']!(touchEvent([], 3));
    press(110, 220);
    expect(calls).toEqual([]);
    expect(onMap).not.toHaveBeenCalled();
    // A real tap comes later than that.
    now.mockReturnValue(1351);
    press(110, 220);
    expect(calls).toEqual(['focus east']);
    now.mockRestore();
  });
});
