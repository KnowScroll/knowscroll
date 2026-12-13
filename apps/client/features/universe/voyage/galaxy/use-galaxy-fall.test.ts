import { act, renderHook } from '@testing-library/react-native';
import {
  EDGE_SECONDS,
  FLIGHT_IN_SLOWDOWN,
  HEART,
  JET_SECONDS,
  PLUNGE_SECONDS,
  PULL_SECONDS,
  DIVE_SECONDS,
  startFall,
} from './fall-run';
import { galaxyDistances, SCALE_A, type GalaxyPlaces, type GalaxyTarget } from './galaxy-stops';
import { FIRST_LOOK } from './inside-field';
import { useGalaxyFall, type FallExit, type GalaxyFallInput } from './use-galaxy-fall';

const SIZE = { width: 390, height: 844 };
const DISTANCES = galaxyDistances(SCALE_A, SIZE);
const PLACES: GalaxyPlaces = { cluster: [0, 0, 0], galaxy: [3, 0, 4], stars: [[3, 0, 5]], planets: [[[3, 0, 5.2]]] };
const GALAXY: GalaxyTarget = { stop: 'galaxy', star: null };

interface Harness {
  readonly exits: FallExit[];
  readonly begun: number[];
  /** Where the camera is, and the time of the frame last drawn. */
  camera: { t: number; focus: readonly [number, number, number]; distance: number };
}

async function setup(overrides: Partial<GalaxyFallInput> = {}) {
  const harness: Harness = {
    exits: [],
    begun: [],
    camera: { t: 10, focus: PLACES.galaxy, distance: DISTANCES.galaxy },
  };
  const base = (t: number): GalaxyFallInput => ({
    fixed: null,
    firstLook: FIRST_LOOK,
    mode: 'auto',
    motion: true,
    distances: DISTANCES,
    placesAt: () => PLACES,
    camera: () => harness.camera,
    t,
    seen: () => false,
    onBegin: () => harness.begun.push(harness.camera.t),
    onExit: (exit) => harness.exits.push(exit),
    ...overrides,
  });
  const hook = await renderHook(({ t }: { t: number }) => useGalaxyFall(base(t)), { initialProps: { t: 10 } });
  /** The scene moves on: the camera is where it is at `t`, and a frame is drawn at `t`. */
  const at = async (t: number, distance = harness.camera.distance) => {
    harness.camera = { ...harness.camera, t, distance };
    await hook.rerender({ t });
    // The frame was drawn: the screen tells the hook so.
    await act(() => hook.result.current.tick(t));
  };
  return { harness, hook, at };
}

describe('falling in', () => {
  it('begins from the galaxy stop with a flight in that is 1.6 times the usual, and tells the screen', async () => {
    const { harness, hook } = await setup();
    await act(() => hook.result.current.begin(GALAXY));
    const run = hook.result.current.run!;
    expect(harness.begun).toEqual([10]);
    expect(run.startedAt).toBe(10);
    expect(run.from).toEqual(GALAXY);
    expect(run.plan!.seconds).toBeGreaterThan(3.5);
    expect(run.plan!.seconds / FLIGHT_IN_SLOWDOWN).toBeGreaterThan(2.2);
    expect(hook.result.current.moment!.step).toBe('in');
  });

  it('holds the camera while it falls: the flight in, then the hole stop, then the dive', async () => {
    const { hook, at } = await setup();
    await act(() => hook.result.current.begin(GALAXY));
    const held = (t: number) => hook.result.current.cameraAt(t, PLACES);
    expect(held(10)!.camera.distance).toBeCloseTo(DISTANCES.galaxy);
    const flight = hook.result.current.run!.plan!.seconds;
    expect(held(10 + flight + 0.5)!.camera.distance).toBeCloseTo(DISTANCES.heart);
    expect(held(10 + flight + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS)!.camera.distance).toBeLessThan(
      DISTANCES.heart / 5,
    );
    await at(10 + flight + 0.5);
    expect(hook.result.current.moment!.step).toBe('edge');
  });

  it('starts at the edge from the hole stop, where a tap on the hole flies', async () => {
    const { harness, hook } = await setup();
    harness.camera = { t: 10, focus: PLACES.galaxy, distance: DISTANCES.heart };
    await act(() => hook.result.current.begin(HEART));
    expect(hook.result.current.run!.plan).toBeNull();
    expect(hook.result.current.moment!.step).toBe('edge');
  });

  it('is inside at once under reduced motion, with no steps', async () => {
    const { hook } = await setup({ motion: false });
    await act(() => hook.result.current.begin(GALAXY));
    expect(hook.result.current.moment!.step).toBe('inside');
  });

  it('has no camera to hold when there is no fall', async () => {
    const { hook } = await setup();
    expect(hook.result.current.cameraAt(10, PLACES)).toBeNull();
    expect(hook.result.current.run).toBeNull();
  });
});

describe('a tap', () => {
  it('goes ahead to the next step', async () => {
    const { hook, at } = await setup();
    await act(() => hook.result.current.begin(GALAXY));
    await at(11);
    await act(() => hook.result.current.skip());
    await at(11.01);
    expect(hook.result.current.moment!.step).toBe('edge');
    await act(() => hook.result.current.skip());
    await at(11.02);
    expect(hook.result.current.moment!.step).toBe('pull');
  });
});

describe('Back and Escape', () => {
  it('flies back to where you were during the flight in, from the camera as it is', async () => {
    const { harness, hook, at } = await setup();
    await act(() => hook.result.current.begin(GALAXY));
    await at(12);
    let handled = false;
    await act(() => {
      handled = hook.result.current.back();
    });
    expect(handled).toBe(true);
    expect(harness.exits).toHaveLength(1);
    const exit = harness.exits[0]!;
    expect(exit.to).toEqual(GALAXY);
    expect(exit.flash).toBe(false);
    expect(exit.startedAt).toBe(12);
    expect(exit.turn).toBeGreaterThan(0);
    expect(hook.result.current.run).toBeNull();
  });

  it('flies back out to the hole stop from the edge, the pull and the dive', async () => {
    // One second into the edge, 0.7 into the pull, 0.4 into the dive.
    for (const seconds of [1, EDGE_SECONDS + 0.7, EDGE_SECONDS + PULL_SECONDS + 0.4]) {
      const { harness, hook, at } = await setup();
      await act(() => hook.result.current.begin(GALAXY));
      const flight = hook.result.current.run!.plan!.seconds;
      await at(10 + flight + seconds);
      await act(() => void hook.result.current.back());
      expect(harness.exits[0]!.to).toEqual(HEART);
      expect(harness.exits[0]!.plan.toDistance).toBe(DISTANCES.heart);
    }
  });

  it('goes ahead from the plunge: there is no turning back past the horizon', async () => {
    const { harness, hook, at } = await setup();
    await act(() => hook.result.current.begin(GALAXY));
    const flight = hook.result.current.run!.plan!.seconds;
    await at(10 + flight + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS + 0.3);
    expect(hook.result.current.moment!.step).toBe('plunge');
    await act(() => void hook.result.current.back());
    await at(10 + flight + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS + 0.31);
    expect(hook.result.current.moment!.step).toBe('inside');
    expect(harness.exits).toEqual([]);
  });

  it('ends once when Back and the jet end it in the same frame, before the screen has taken either', async () => {
    const { harness, hook, at } = await setup();
    await act(() => hook.result.current.begin(GALAXY));
    const flight = hook.result.current.run!.plan!.seconds;
    await at(10 + flight + 1);
    await act(() => {
      hook.result.current.back();
      hook.result.current.back();
    });
    expect(harness.exits).toHaveLength(1);
  });

  it("is not the fall's when there is no fall", async () => {
    const { hook } = await setup();
    expect(hook.result.current.back()).toBe(false);
  });
});

describe('inside', () => {
  const inside = async (overrides: Partial<GalaxyFallInput> = {}) => {
    const harness = await setup({ fixed: startFall(GALAXY, 10, null, false), ...overrides });
    const done = 10 + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS + PLUNGE_SECONDS + 2;
    await harness.at(done);
    return { ...harness, done };
  };

  it('looks round with the arrow keys and J L I K, and takes no other key', async () => {
    const { hook } = await inside();
    expect(hook.result.current.moment!.step).toBe('inside');
    const before = hook.result.current.look;
    await act(() => void hook.result.current.key('ArrowRight'));
    expect(hook.result.current.look.yaw).toBeGreaterThan(before.yaw);
    await act(() => void hook.result.current.key('K'));
    expect(hook.result.current.look.pitch).toBeLessThan(before.pitch);
    expect(hook.result.current.key('+')).toBe(false);
    let taken = false;
    await act(() => {
      taken = hook.result.current.key('ArrowRight');
    });
    expect(taken).toBe(true);
  });

  it('takes no key before it is inside', async () => {
    const { hook } = await setup({ fixed: startFall(GALAXY, 10, null, false) });
    expect(hook.result.current.key('ArrowRight')).toBe(false);
  });

  it('leaves overhead on Back: a jet of 1.5 seconds, then a flash and a flight out to the galaxy stop', async () => {
    const { harness, hook, at, done } = await inside();
    await act(() => void hook.result.current.back());
    await at(done + 0.5);
    expect(hook.result.current.moment!.step).toBe('jet');
    expect(harness.exits).toEqual([]);
    await at(done + JET_SECONDS + 0.05);
    expect(harness.exits).toHaveLength(1);
    const exit = harness.exits[0]!;
    expect(exit.to).toEqual(GALAXY);
    expect(exit.flash).toBe(true);
    expect(exit.plan.fromDistance).toBeCloseTo(DISTANCES.heart * Math.exp(-2.1));
    expect(exit.plan.toDistance).toBe(DISTANCES.galaxy);
    expect(hook.result.current.flashSince).toBe(done + JET_SECONDS + 0.05);
    expect(hook.result.current.run).toBeNull();
  });

  it('leaves to the star of a question: through the jet, then a flight that climbs over the galaxy', async () => {
    const { harness, hook, at, done } = await inside();
    await act(() => hook.result.current.leave(0));
    await at(done + JET_SECONDS + 0.05);
    expect(harness.exits[0]!.to).toEqual({ stop: 'star', star: 0 });
    expect(harness.exits[0]!.plan.hump).toBeGreaterThan(0);
  });

  it('flashes and flies out at once under reduced motion: no jet, no flash', async () => {
    const { harness, hook, at } = await setup({ motion: false });
    await act(() => hook.result.current.begin(GALAXY));
    await at(11);
    await act(() => hook.result.current.leave('out'));
    await at(11.01);
    expect(harness.exits).toHaveLength(1);
    expect(hook.result.current.flashSince).toBeNull();
  });

  it('says its words in the header: the question and where you are', async () => {
    const { hook } = await inside();
    expect(
      hook.result.current.wordsFor({ name: 'Machine learning', question: 'Can a machine come to understand?' }),
    ).toEqual({
      title: 'Can a machine come to understand?',
      line: 'Inside the black hole of Machine learning · drag to look round',
      back: 'Machine learning',
    });
  });
});

describe('the flat stand-in', () => {
  it('is drawn when asked for, when WebGL is lost, and when the frames have been slow', async () => {
    const { hook } = await setup();
    expect(hook.result.current.flat).toBe(false);
    await act(() => hook.result.current.onShaderFailure('context-lost'));
    expect(hook.result.current.flat).toBe(true);
    const slow = await setup();
    await act(() => {
      for (let index = 0; index < 8; index += 1) slow.hook.result.current.noteGap(150);
    });
    expect(slow.hook.result.current.flat).toBe(true);
    const asked = await setup({ mode: 'flat' });
    expect(asked.hook.result.current.flat).toBe(true);
  });

  it('is never drawn when the shader is insisted on and nothing is lost, however slow', async () => {
    const { hook } = await setup({ mode: 'shader' });
    await act(() => {
      for (let index = 0; index < 8; index += 1) hook.result.current.noteGap(500);
    });
    expect(hook.result.current.flat).toBe(false);
  });

  it('starts fresh with each fall', async () => {
    const { hook } = await setup();
    await act(() => hook.result.current.onShaderFailure('context-lost'));
    await act(() => hook.result.current.begin(GALAXY));
    expect(hook.result.current.flat).toBe(false);
  });
});
