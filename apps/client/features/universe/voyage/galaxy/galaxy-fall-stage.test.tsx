import { act, fireEvent, render } from '@testing-library/react-native';
import { SAMPLE_SPACE } from '../../space/space-definition';
import type { FallHold, GalaxyFallRun, HeartOnScreen } from '../voyage-control';
import { galaxyWorldsOf } from './galaxy-data';
import { createFallDoor } from './galaxy-fall-door';
import { DIVE_SECONDS, EDGE_SECONDS, PLUNGE_SECONDS, PULL_SECONDS, JET_SECONDS, diveDistance } from './fall-run';
import { GalaxyFallStage } from './galaxy-fall-stage';
import { galaxyDistances, SCALE_A } from './galaxy-stops';

// The real stage with the real hook and layer. The crossing's stage (the GPU) is a stand-in, and so are the 2D canvases (the web's
// own, proved in the browser). The driver is the test's: it draws frames by calling the run it was handed, as the driver does.
jest.mock('../../crossing/crossing-stage', () => ({ CrossingStage: () => null }));

// Time is the test's: the scene clock is the `t` of each frame, and the real clock is only what the frame-gap count reads.
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

const SIZE = { width: 390, height: 844 };
const DISTANCES = galaxyDistances(SCALE_A, SIZE);
const system = { ...SAMPLE_SPACE.systems[0]!, id: 'g1', name: 'Machine learning' };
const worlds = galaxyWorldsOf(['g1'], [system], new Map()).worlds;
const HEART: HeartOnScreen = {
  systemId: 'g1',
  name: 'The heart of Machine learning',
  x: 195,
  y: 380,
  radiusPx: 62,
  visible: true,
  nameShare: 0,
  disc: { axisX: 0, axisY: -1, axisLength: 0.8 },
};

/** Scene time the camera rests at the heart, and where each step then begins (no flight in: the card already flew there). */
const T0 = 10;
const PULL_AT = T0 + EDGE_SECONDS;
const DIVE_AT = PULL_AT + PULL_SECONDS;
const PLUNGE_AT = DIVE_AT + DIVE_SECONDS;
const INSIDE_AT = PLUNGE_AT + PLUNGE_SECONDS;

interface Props {
  at?: string | null;
  resting?: boolean;
  blocked?: boolean;
  momentUp?: boolean;
  reducedMotion?: boolean;
}

/** The stage as the voyage stage mounts it, and the runs it hands the driver (null as each goes). */
async function mount(initial: Props = {}) {
  const door = createFallDoor();
  const runs: (GalaxyFallRun | null)[] = [];
  const onRun = (run: GalaxyFallRun | null) => runs.push(run);
  const left = jest.fn();
  const focusBack = jest.fn();
  const element = (next: Props) => (
    <GalaxyFallStage
      door={door}
      at={next.at === undefined ? 'g1' : next.at}
      resting={next.resting ?? true}
      blocked={next.blocked ?? false}
      momentUp={next.momentUp ?? false}
      worlds={worlds}
      size={SIZE}
      desktop={false}
      reducedMotion={next.reducedMotion ?? false}
      lift={0}
      onFocusBack={focusBack}
      onRun={onRun}
      onLeaveHeart={left}
    />
  );
  const view = await render(element(initial));
  const run = (): GalaxyFallRun => {
    const latest = runs.at(-1);
    if (!latest) throw new Error('The driver was handed no fall');
    return latest;
  };
  return {
    view,
    door,
    left,
    focusBack,
    run,
    rerender: (next: Props) => view.rerender(element(next)),
    /** The driver draws a frame at scene time `t`, the hole standing where it does at the heart. */
    frame: async (t: number, heart: HeartOnScreen | null = HEART) => {
      await act(() => {
        run().drawn(t, heart);
      });
    },
    /** What the fall holds of the camera at `t`. */
    hold: (t: number): FallHold | null => run().at(t),
    /** The last thing the driver was handed: null once the stage has gone. */
    runsEnd: (): GalaxyFallRun | null => runs.at(-1) ?? null,
  };
}
type Mounted = Awaited<ReturnType<typeof mount>>;

/** "Fall in" pressed at the card, and the first frame after it. */
async function begin(m: Mounted): Promise<void> {
  await m.frame(T0);
  await act(() => {
    m.door.begin();
  });
  await m.frame(T0 + 0.05);
}
/** Whether the screen is told a fall runs. */
const running = (m: Mounted): boolean => m.door.getState().running;

describe('"Fall in", from the black hole’s card', () => {
  it('starts the fall where the camera rests at the heart, and tells the screen it runs', async () => {
    const m = await mount();
    await m.frame(T0);
    expect(m.run().live()).toBe(false);
    expect(m.hold(T0)).toBeNull();
    await act(() => {
      m.door.begin();
    });
    await m.frame(T0 + 0.05);
    expect(m.run().systemId).toBe('g1');
    expect(m.run().live()).toBe(true);
    expect(running(m)).toBe(true);
    // The first step is the edge: the camera holds at the hole stop, nothing covers the galaxy, no frame is kept.
    expect(m.hold(T0 + 0.5)).toEqual({
      distance: DISTANCES.heart,
      turn: expect.any(Number) as number,
      flying: false,
      covered: false,
      snapshot: false,
    });
    expect(m.view.getByTestId('galaxy-fall')).toBeTruthy();
    expect(m.view.getByTestId('galaxy-fall-skip')).toBeTruthy();
    // The header says where you are, and the stage takes no touch and no key of its own.
    expect(m.door.getState().words).toEqual({
      title: 'The heart of Machine learning',
      line: 'At the event horizon',
      back: 'Machine learning',
    });
  });

  it('holds the camera step by step as the gallery does: the dive goes in and wants the frame, the plunge and the inside cover the galaxy', async () => {
    const m = await mount();
    await begin(m);
    expect(m.hold(PULL_AT + 0.5)).toMatchObject({ distance: DISTANCES.heart, flying: false, covered: false });
    const dive = m.hold(DIVE_AT + DIVE_SECONDS / 2)!;
    expect(dive.distance).toBeCloseTo(diveDistance(DISTANCES.heart, 0.5), 6);
    expect(dive.distance).toBeLessThan(DISTANCES.heart);
    expect(dive).toMatchObject({ flying: true, covered: false, snapshot: true });
    expect(m.hold(PLUNGE_AT + 0.5)).toMatchObject({ covered: true, snapshot: false, flying: false });
    expect(m.hold(INSIDE_AT + 3)).toMatchObject({ covered: true, snapshot: false });
    expect(m.hold(INSIDE_AT + 3)!.distance).toBeCloseTo(diveDistance(DISTANCES.heart, 1), 6);
    // The galaxy has been turned by the fall, faster and then slower, and never backward.
    expect(m.hold(DIVE_AT + 0.5)!.turn).toBeGreaterThan(m.hold(PULL_AT + 0.5)!.turn);
  });

  it('waits for the camera to come to rest if the flight to the heart is still under way, then begins on its own', async () => {
    const m = await mount({ resting: false });
    await m.frame(T0);
    await act(() => {
      m.door.begin();
    });
    await m.frame(T0 + 0.1);
    expect(m.run().live()).toBe(false);
    expect(running(m)).toBe(false);
    await m.rerender({ resting: true });
    await m.frame(T0 + 0.2);
    expect(m.run().live()).toBe(true);
    expect(running(m)).toBe(true);
  });

  it('does nothing before any frame has shown the hole, and a second press while it runs is turned away', async () => {
    const m = await mount();
    await act(() => {
      m.door.begin();
    });
    await m.frame(T0, null);
    expect(m.run().live()).toBe(false);
    await m.frame(T0 + 0.1);
    expect(m.run().live()).toBe(true);
    await act(() => {
      m.door.begin();
    });
    await m.frame(T0 + 0.2);
    // Still the first fall: its edge, not a new one.
    expect(m.hold(T0 + 0.3)).toMatchObject({ covered: false, flying: false });
  });
});

describe('Skip and a tap, at each step', () => {
  const stepsAfter: readonly [string, number, (m: Mounted, now: number) => void][] = [
    [
      'the edge',
      T0 + 0.5,
      (m) => expect(m.view.getByText('GRAVITY WINS.', { includeHiddenElements: true })).toBeTruthy(),
    ],
    [
      'the pull',
      PULL_AT + 0.5,
      (m, now) => expect(m.hold(now)).toMatchObject({ flying: true, snapshot: true, covered: false }),
    ],
    ['the dive', DIVE_AT + 0.5, (m, now) => expect(m.hold(now)).toMatchObject({ covered: true, flying: false })],
    [
      'the plunge',
      PLUNGE_AT + 0.5,
      (m) => {
        expect(m.view.getByTestId('galaxy-fall-leave')).toBeTruthy();
        expect(m.view.queryByTestId('galaxy-fall-skip')).toBeNull();
      },
    ],
  ];

  it.each(stepsAfter)(
    '"Skip" at %s goes ahead to the next step, and does not end the fall',
    async (_name, now, then) => {
      const m = await mount();
      await begin(m);
      await m.frame(now);
      await fireEvent.press(m.view.getByTestId('galaxy-fall-skip'));
      // The next step began at the press; a moment into it, it is what the screen shows and the camera holds.
      await m.frame(now + 0.9);
      then(m, now + 0.9);
      expect(m.run().live()).toBe(true);
      expect(m.left).not.toHaveBeenCalled();
    },
  );

  it('a tap anywhere goes ahead as Skip does, from the edge through to the inside, and there is nothing to skip inside', async () => {
    const m = await mount();
    await begin(m);
    const tap = () => fireEvent.press(m.view.getByTestId('galaxy-fall-tap', { includeHiddenElements: true }));
    let now = T0 + 0.5;
    await m.frame(now);
    // Each tap is one step ahead: the pull (its caption), then the dive (the camera goes in), then the plunge (covered), then inside.
    await tap();
    await m.frame((now += 0.9));
    expect(m.view.getByText('GRAVITY WINS.', { includeHiddenElements: true })).toBeTruthy();
    await tap();
    await m.frame((now += 0.5));
    expect(m.hold(now)).toMatchObject({ flying: true, snapshot: true });
    await tap();
    await m.frame((now += 0.5));
    expect(m.hold(now)).toMatchObject({ covered: true });
    expect(m.view.queryByTestId('galaxy-fall-leave')).toBeNull();
    await tap();
    await m.frame(now + 0.5);
    expect(m.view.getByTestId('galaxy-fall-leave')).toBeTruthy();
    expect(m.view.queryByTestId('galaxy-fall-tap', { includeHiddenElements: true })).toBeNull();
    expect(m.view.queryByTestId('galaxy-fall-skip')).toBeNull();
  });
});

describe('Back and Escape (the door’s `close`), at each step', () => {
  it.each([
    ['the edge', T0 + 0.5],
    ['the pull', PULL_AT + 0.5],
    ['the dive', DIVE_AT + 0.5],
  ])(
    'before the plunge, at %s, they end the fall at the hole stop: the person stays at the heart, and the camera is let go',
    async (_name, now) => {
      const m = await mount();
      await begin(m);
      await m.frame(now);
      expect(m.door.close()).toBe(true);
      await m.frame(now + 0.01);
      // No way out is flown: the person is where they were (the card comes back), and the driver flies the camera to the stop.
      expect(m.left).not.toHaveBeenCalled();
      expect(m.run().live()).toBe(false);
      expect(m.hold(now + 0.02)).toBeNull();
      expect(running(m)).toBe(false);
      expect(m.view.queryByTestId('galaxy-fall')).toBeNull();
      // Nothing is left over: the stage takes no more of what Back is for.
      expect(m.door.close()).toBe(false);
    },
  );

  it('in the plunge they go ahead, since there is no turning back past the horizon', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(PLUNGE_AT + 0.5);
    expect(m.door.close()).toBe(true);
    await m.frame(PLUNGE_AT + 0.51);
    expect(m.run().live()).toBe(true);
    expect(m.view.getByTestId('galaxy-fall-leave')).toBeTruthy();
    expect(m.left).not.toHaveBeenCalled();
  });

  it('inside they leave by the jet, and the person comes out at the galaxy with a white flash that fades', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(INSIDE_AT + 3);
    expect(m.door.close()).toBe(true);
    // The jet runs (1.5 s): the galaxy is still covered, the fall still holds the camera, nobody has left yet.
    await m.frame(INSIDE_AT + 3.5);
    expect(m.hold(INSIDE_AT + 3.5)).toMatchObject({ covered: true });
    expect(m.left).not.toHaveBeenCalled();
    // The jet is over: the way out leaves the heart, once, and the fall is gone.
    await m.frame(INSIDE_AT + 3 + JET_SECONDS + 0.05);
    expect(m.left).toHaveBeenCalledTimes(1);
    expect(m.run().live()).toBe(false);
    expect(running(m)).toBe(false);
    expect(m.view.getByTestId('galaxy-flash')).toBeTruthy();
    // The flash fades, and the screen draws nothing of the fall after it.
    await m.frame(INSIDE_AT + 3 + JET_SECONDS + 1.6);
    expect(m.view.queryByTestId('galaxy-flash')).toBeNull();
    expect(m.view.queryByTestId('galaxy-fall')).toBeNull();
  });

  it('in the jet they go ahead to its end, and the way out is taken once however many frames and presses follow', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(INSIDE_AT + 3);
    await fireEvent.press(m.view.getByTestId('galaxy-fall-leave'));
    await m.frame(INSIDE_AT + 3.2);
    expect(m.door.close()).toBe(true);
    await m.frame(INSIDE_AT + 3.21);
    await m.frame(INSIDE_AT + 3.22);
    await act(() => {
      m.door.close();
    });
    expect(m.left).toHaveBeenCalledTimes(1);
  });

  it('are not the fall’s when none runs', async () => {
    const m = await mount();
    await m.frame(T0);
    expect(m.door.close()).toBe(false);
  });
});

describe('looking round inside', () => {
  it('takes the arrow keys and J, L, I, K inside, and no key before it, and keeps the others for nobody while it runs', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(T0 + 0.5);
    expect(m.run().key('ArrowLeft')).toBe(false);
    await m.frame(INSIDE_AT + 3);
    expect(m.run().key('ArrowLeft')).toBe(true);
    expect(m.run().key('j')).toBe(true);
    expect(m.run().key('+')).toBe(false);
  });
});

describe('leaving mid-fall, an unfocused screen and an overlay', () => {
  it.each([
    ['the person is no longer at the heart', { at: null }],
    ['the screen is not in front, or an overlay or a map covers the sky', { blocked: true }],
    ['the moment a star becomes a galaxy comes up', { momentUp: true }],
  ])(
    'cut the fall short where it stands when %s: nothing is flown by it and the screen is told it is over',
    async (_name, change) => {
      const m = await mount();
      await begin(m);
      await m.frame(DIVE_AT + 0.5);
      expect(m.run().live()).toBe(true);
      await m.rerender(change);
      expect(m.run().live()).toBe(false);
      expect(running(m)).toBe(false);
      expect(m.hold(DIVE_AT + 0.6)).toBeNull();
      expect(m.left).not.toHaveBeenCalled();
    },
  );

  it('forgets a "Fall in" that was waiting for the camera when the person goes away, so it never starts by itself later', async () => {
    const m = await mount({ resting: false });
    await m.frame(T0);
    await act(() => {
      m.door.begin();
    });
    await m.rerender({ resting: false, blocked: true });
    await m.rerender({ resting: true, blocked: false });
    await m.frame(T0 + 0.5);
    expect(m.run().live()).toBe(false);
  });

  it('is begun by nothing while the screen is covered or a moment is up', async () => {
    for (const change of [{ blocked: true }, { momentUp: true }] as const) {
      const m = await mount(change);
      await m.frame(T0);
      await act(() => {
        m.door.begin();
      });
      await m.frame(T0 + 0.1);
      expect(m.run().live()).toBe(false);
      expect(running(m)).toBe(false);
    }
  });

  it('leaves the stage live once it is over: no fall is held, the screen is told, and a new one can begin', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(T0 + 0.5);
    expect(m.door.close()).toBe(true);
    await m.frame(T0 + 0.6);
    expect(m.run().live()).toBe(false);
    expect(m.hold(T0 + 0.7)).toBeNull();
    // Pressed again at the card: it begins again, from its edge.
    await act(() => {
      m.door.begin();
    });
    await m.frame(T0 + 1);
    expect(m.run().live()).toBe(true);
    expect(m.hold(T0 + 1.5)).toMatchObject({ distance: DISTANCES.heart, covered: false });
  });

  it('says the fall is not there once the stage goes, so the screen is never left hidden behind it', async () => {
    const m = await mount();
    await begin(m);
    expect(running(m)).toBe(true);
    await m.view.unmount();
    expect(running(m)).toBe(false);
    expect(m.door.close()).toBe(false);
  });
});

describe('under reduced motion', () => {
  it('has no steps to watch: you are inside at once, in one still, and leaving is a cut with no jet and no flash', async () => {
    const m = await mount({ reducedMotion: true });
    await m.frame(T0);
    await act(() => {
      m.door.begin();
    });
    expect(m.run().live()).toBe(true);
    expect(m.view.getByTestId('galaxy-fall-leave')).toBeTruthy();
    expect(m.view.queryByTestId('galaxy-fall-skip')).toBeNull();
    expect(m.door.getState().words?.line).toBe('Inside the black hole of Machine learning · drag to look round');
    await fireEvent.press(m.view.getByTestId('galaxy-fall-leave'));
    expect(m.left).toHaveBeenCalledTimes(1);
    expect(running(m)).toBe(false);
    expect(m.view.queryByTestId('galaxy-flash')).toBeNull();
    expect(m.view.queryByTestId('galaxy-fall')).toBeNull();
  });

  it('does not wait for a flight: there are none, so "Fall in" begins at once', async () => {
    const m = await mount({ reducedMotion: true, resting: false });
    await m.frame(T0);
    await act(() => {
      m.door.begin();
    });
    expect(m.run().live()).toBe(true);
  });
});

describe('the inside, where the real data gives no question', () => {
  it('shows none, names the hole in the header, and makes no claim about questions in its note', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(INSIDE_AT + 3);
    expect(m.view.queryAllByTestId(/^galaxy-question-/)).toHaveLength(0);
    expect(m.door.getState().words).toEqual({
      title: 'The heart of Machine learning',
      line: 'Inside the black hole of Machine learning · drag to look round',
      back: 'Machine learning',
    });
    expect(m.view.queryByText(/only questions/i)).toBeNull();
    expect(m.view.getByText('Drag to look round; the way out is overhead.')).toBeTruthy();
    expect(m.view.getByTestId('galaxy-fall-way-out')).toBeTruthy();
  });
});

describe('the keyboard, after the fall', () => {
  it('goes back to the stage by the way out (the layer that had it is gone, and the keys are heard only from inside the screen), once', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(INSIDE_AT + 3);
    expect(m.door.close()).toBe(true);
    await m.frame(INSIDE_AT + 3.5);
    expect(m.focusBack).not.toHaveBeenCalled();
    await m.frame(INSIDE_AT + 3 + JET_SECONDS + 0.05);
    expect(m.left).toHaveBeenCalledTimes(1);
    expect(m.focusBack).toHaveBeenCalledTimes(1);
    await m.frame(INSIDE_AT + 3 + JET_SECONDS + 0.1);
    expect(m.focusBack).toHaveBeenCalledTimes(1);
  });

  it('is left to the card where Back brings it back: the stage does not take it, and nothing is left of the fall to hold the camera', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(PULL_AT + 0.5);
    expect(m.door.close()).toBe(true);
    await m.frame(PULL_AT + 0.6);
    expect(m.focusBack).not.toHaveBeenCalled();
    expect(m.left).not.toHaveBeenCalled();
    expect(m.run().live()).toBe(false);
    expect(m.hold(PULL_AT + 0.7)).toBeNull();
  });

  it('is not taken when the fall is cut short because the person went elsewhere', async () => {
    const m = await mount();
    await begin(m);
    await m.frame(DIVE_AT + 0.5);
    await m.rerender({ blocked: true });
    expect(m.focusBack).not.toHaveBeenCalled();
  });
});

describe('a press that cannot begin is not kept', () => {
  it('is dropped where the camera is not at a heart, so it never begins a fall by itself when the person comes back to one', async () => {
    const m = await mount();
    await m.frame(T0);
    await m.rerender({ at: null });
    await act(() => {
      m.door.begin();
    });
    await m.rerender({ at: 'g1' });
    await m.frame(T0 + 0.5);
    expect(m.run().live()).toBe(false);
    expect(running(m)).toBe(false);
  });
});

describe('what the fall leaves behind', () => {
  it('frees the smear’s canvas when the fall ends, and hands the driver no fall when the stage goes', async () => {
    const made: { width: number; height: number }[] = [];
    const globals = globalThis as { document?: unknown };
    const m = await mount();
    await begin(m);
    await m.frame(DIVE_AT + 0.5);
    globals.document = {
      createElement: () => {
        const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: jest.fn() }) };
        made.push(canvas);
        return canvas;
      },
    };
    try {
      await act(() => {
        m.run().snapshot({ width: 780, height: 1688 } as unknown as HTMLCanvasElement);
      });
    } finally {
      delete globals.document;
    }
    expect(made).toHaveLength(1);
    expect(made[0]!.width).toBe(780);
    expect(m.door.close()).toBe(true);
    await m.frame(DIVE_AT + 0.6);
    // The fall is over: the copy of the frame is no longer held at its size.
    expect(made[0]!.width).toBe(0);
    expect(made[0]!.height).toBe(0);
    await m.view.unmount();
    expect(m.runsEnd()).toBeNull();
  });
});
