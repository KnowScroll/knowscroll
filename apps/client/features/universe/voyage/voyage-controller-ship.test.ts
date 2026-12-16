import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseMapSession } from '../universe-session';
import type { VoyageControl } from './voyage-control';
import { createVoyageController, type VoyageInputs } from './voyage-controller';

/**
 * The ship's tap and its loose state (Round 7.3, "MV 2.6"): a tap opens the screen's sheet instead of calling the ship
 * home, the screen is told when the ship becomes loose and when it stops being, and a press of "Recentre" puts it back.
 */
let mockControl: VoyageControl | undefined;
jest.mock('./voyage-loader', () => ({
  loadVoyageRenderer: (control: VoyageControl) => {
    mockControl = control;
    return () => Promise.reject(new Error('no renderer in a unit test'));
  },
}));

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

const star: SpaceAnchor = {
  id: 'star',
  kind: 'system',
  name: 'star',
  systemId: null,
  x: 200,
  y: 180,
  radiusPx: 10,
  visible: true,
};

/** The ship parks at the middle, 0.675 of the way down a 390 x 844 phone. */
const SHIP = { x: 195, y: 570 };
const shipAt = { id: 0, ...SHIP };
/** Empty sky, far from the one star. */
const EMPTY = { x: 60, y: 700 };

function ship(options: { handled?: boolean; reducedMotion?: boolean } = {}) {
  const calls: string[] = [];
  const session = {
    focus: (id: string) => {
      calls.push(`focus ${id}`);
      return true;
    },
    up: () => true,
    land: () => true,
    camera: () => undefined,
  } as unknown as UniverseMapSession;
  const lines: string[] = [];
  const told = { tapped: 0, loose: [] as boolean[] };
  const first: VoyageInputs = {
    session,
    view: { kind: 'universe' },
    target: { stop: 'universe', systemId: null, planetId: null, regionId: null },
    size: { width: 390, height: 844 },
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: options.reducedMotion === true,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
    onGesture: (line) => lines.push(line),
    ...(options.handled === false
      ? {}
      : {
          onShipTapped: () => {
            told.tapped += 1;
          },
          onShipLoose: (loose: boolean) => told.loose.push(loose),
          recentreRun: 0,
        }),
  };
  const controller = createVoyageController(first);
  controller.setAnchors([star]);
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
  /**
   * Draws `count` frames and says where the ship was drawn in the last. With reduced motion a frame is the still one, which
   * comes with no time; `flying` is a flight's frames, in which the ship is hidden.
   */
  const frames = (count: number, flying = false) => {
    let drawnShip: { readonly x: number; readonly y: number } | null | undefined;
    for (let step = 0; step < count; step++)
      drawnShip = mockControl!.afterFrame?.({
        dt: options.reducedMotion === true ? 0 : 1 / 30,
        flying,
        globe: null,
        size: { width: 390, height: 844 },
        programs: 0,
      });
    return drawnShip;
  };
  /** Takes the ship, carries it to empty sky and lets go. */
  const flyOut = () => {
    fingers('start', [shipAt]);
    frames(3);
    for (let step = 1; step <= 6; step++) {
      fingers('move', [
        { id: 0, x: SHIP.x + ((EMPTY.x - SHIP.x) * step) / 6, y: SHIP.y + ((EMPTY.y - SHIP.y) * step) / 6 },
      ]);
      frames(2);
    }
    frames(8);
    fingers('end', []);
    frames(10);
  };
  return { controller, first, calls, lines, told, fingers, frames, flyOut };
}

describe('a tap on the ship', () => {
  it('opens the screen’s sheet and leaves the ship where it is, not loose', () => {
    const { told, lines, fingers, frames, calls } = ship();
    frames(2);
    fingers('start', [shipAt]);
    frames(3);
    fingers('move', [{ id: 0, x: SHIP.x + 2, y: SHIP.y + 2 }]);
    fingers('end', []);
    frames(10);
    expect(told.tapped).toBe(1);
    expect(lines.at(-1)).toBe('ship tapped → its sheet');
    // The hand held the ship a moment: that did not leave it loose, and it was never offered a "Recentre".
    expect(told.loose).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('calls the ship home, as it did, when the screen has no sheet for it', () => {
    const { told, lines, fingers, frames } = ship({ handled: false });
    frames(2);
    fingers('start', [shipAt]);
    fingers('end', []);
    expect(lines.at(-1)).toBe('ship tapped → home');
    expect(told.tapped).toBe(0);
  });
});

describe('a ship let go in empty sky', () => {
  it('is loose from the moment the hand lets go, told once, never while it is held, and never every frame', () => {
    const { told, fingers, frames, flyOut } = ship();
    frames(2);
    flyOut();
    expect(told.loose).toEqual([true]);
    frames(60);
    expect(told.loose).toEqual([true]);
    // A hand takes it again: it is held, so not loose, until it is let go once more.
    const where = frames(1)!;
    fingers('start', [{ id: 0, x: where.x, y: where.y }]);
    frames(3);
    expect(told.loose).toEqual([true, false]);
    fingers('move', [{ id: 0, x: where.x + 80, y: where.y - 20 }]);
    frames(8);
    fingers('end', []);
    frames(10);
    expect(told.loose).toEqual([true, false, true]);
  });

  it('is still loose after a tap on it: the sheet opens and Recentre stays', () => {
    const { told, fingers, frames, flyOut } = ship();
    frames(2);
    flyOut();
    expect(told.loose).toEqual([true]);
    const where = frames(1)!;
    fingers('start', [{ id: 0, x: where.x, y: where.y }]);
    frames(2);
    fingers('end', []);
    frames(10);
    expect(told.tapped).toBe(1);
    expect(told.loose.at(-1)).toBe(true);
  });

  it('goes home when "Recentre" is pressed, and the screen is told it is no longer loose', () => {
    const { controller, first, told, lines, frames, flyOut } = ship();
    frames(2);
    flyOut();
    controller.sync({ ...first, recentreRun: 1 });
    expect(told.loose).toEqual([true, false]);
    expect(lines.at(-1)).toBe('ship → home: Recentre');
    // The same press is not answered twice.
    controller.sync({ ...first, recentreRun: 1 });
    frames(20);
    expect(told.loose).toEqual([true, false]);
  });

  it('is not loose on the next stage: it is taken back when this stage goes', () => {
    const { controller, told, frames, flyOut } = ship();
    frames(2);
    flyOut();
    controller.dispose();
    expect(told.loose).toEqual([true, false]);
  });

  it('is called home by a flight, as it was, and the screen is told', () => {
    const { controller, first, told, frames, flyOut } = ship();
    frames(2);
    flyOut();
    controller.sync({ ...first, target: { stop: 'star', systemId: 'star', planetId: null, regionId: null } });
    expect(told.loose).toEqual([true, false]);
  });
});

/** The ship was drawn within half a point of (`x`, `y`): a parked ship stands at 0.675 of the height, 569.7, and bobs a little with motion. */
function sits(drawnShip: { readonly x: number; readonly y: number } | null | undefined, x: number, y: number) {
  expect(drawnShip).not.toBeNull();
  expect(drawnShip!.x).toBeCloseTo(x, 0);
  expect(drawnShip!.y).toBeCloseTo(y, 0);
}

describe('with reduced motion', () => {
  it('draws the ship under the hand after each move, and asks for the still frame each time', () => {
    const { controller, told, lines, fingers, frames } = ship({ reducedMotion: true });
    let heard = 0;
    controller.subscribe(() => (heard += 1));
    frames(1);
    expect(controller.stillRedraws()).toBe(0);
    fingers('start', [shipAt]);
    expect(controller.stillRedraws()).toBe(1);
    fingers('move', [{ id: 0, x: 120, y: 600 }]);
    expect(controller.stillRedraws()).toBe(2);
    // No spring, no capture and no waiting: the ship is where the hand is, in the very next frame, which has no time.
    sits(frames(1), 120, 600);
    fingers('move', [{ id: 0, x: 90, y: 560 }]);
    sits(frames(1), 90, 560);
    expect(controller.stillRedraws()).toBe(3);
    fingers('end', []);
    expect(controller.stillRedraws()).toBe(4);
    expect(heard).toBe(4);
    // Let go in empty sky it stays where it was put, and is loose.
    expect(lines.at(-1)).toBe('ship let go in empty sky → stays');
    sits(frames(1), 90, 560);
    expect(told.loose).toEqual([true]);
  });

  it('asks for nothing with motion on: the frame loop draws every frame', () => {
    const { controller, fingers, frames } = ship();
    let heard = 0;
    controller.subscribe(() => (heard += 1));
    frames(2);
    fingers('start', [shipAt]);
    fingers('move', [{ id: 0, x: 120, y: 600 }]);
    frames(3);
    fingers('end', []);
    controller.key('d');
    expect(controller.stillRedraws()).toBe(0);
    expect(heard).toBe(0);
    controller.dispose();
  });

  it('lets go near a place at once, never taking the ship from the hand on the way', () => {
    const { controller, calls, fingers, frames } = ship({ reducedMotion: true });
    frames(1);
    fingers('start', [shipAt]);
    fingers('move', [{ id: 0, x: star.x, y: star.y }]);
    for (let held = 0; held < 20; held++) frames(1);
    // Held on the star, as long as the hand likes, it is still the hand's.
    expect(calls).toEqual([]);
    fingers('end', []);
    expect(calls).toEqual(['focus star']);
    expect(controller.stillRedraws()).toBeGreaterThan(0);
  });

  it('moves a fixed step a press with a ship key, never past where the ship can go, and lets go once the keys rest', () => {
    jest.useFakeTimers();
    try {
      const { controller, told, frames } = ship({ reducedMotion: true });
      frames(1);
      for (let press = 0; press < 3; press++) expect(controller.key('d')).toBe(true);
      expect(controller.stillRedraws()).toBe(3);
      sits(frames(1), SHIP.x + 66, SHIP.y);
      expect(controller.key('s')).toBe(true);
      sits(frames(1), SHIP.x + 66, SHIP.y + 22);
      expect(told.loose).toEqual([]);
      // The keys rest: the ship is let go where it is, loose, and drawn again as it is.
      jest.advanceTimersByTime(800);
      expect(told.loose).toEqual([true]);
      expect(controller.stillRedraws()).toBe(5);
      sits(frames(1), SHIP.x + 66, SHIP.y + 22);
      // At the edge of the room it stops there: the next key does not first spend its step coming back.
      for (let press = 0; press < 30; press++) controller.key('a');
      expect(frames(1)!.x).toBeCloseTo(26, 0);
      controller.key('d');
      expect(frames(1)!.x).toBeCloseTo(48, 0);
      controller.dispose();
    } finally {
      jest.useRealTimers();
    }
  });

  it('draws the ship home again when "Recentre" is pressed', () => {
    const { controller, first, told, frames, flyOut } = ship({ reducedMotion: true });
    frames(1);
    flyOut();
    expect(told.loose).toEqual([true]);
    sits(frames(1), EMPTY.x, 640);
    const before = controller.stillRedraws();
    controller.sync({ ...first, recentreRun: 1 });
    expect(controller.stillRedraws()).toBeGreaterThan(before);
    sits(frames(1), SHIP.x, SHIP.y);
    expect(told.loose).toEqual([true, false]);
  });
});

describe('the key for the ship’s sheet', () => {
  it('opens the sheet as a tap on the ship does, and leaves the ship where it is', () => {
    const { controller, told, lines, frames } = ship();
    frames(2);
    expect(controller.key('y')).toBe(true);
    expect(controller.key('Y')).toBe(true);
    expect(told.tapped).toBe(2);
    expect(lines.at(-1)).toBe('ship key → its sheet');
    // Not carried, not loosened, and no part of the ship's own flying.
    expect(told.loose).toEqual([]);
    sits(frames(10), SHIP.x, SHIP.y);
    controller.dispose();
  });

  it('leaves a loose ship loose', () => {
    const { controller, told, frames, flyOut } = ship();
    frames(2);
    flyOut();
    expect(controller.key('y')).toBe(true);
    expect(told.tapped).toBe(1);
    expect(told.loose).toEqual([true]);
  });

  it('does nothing, and says it did nothing, where a tap calls the ship home', () => {
    const { controller, told, lines, frames } = ship({ handled: false });
    frames(2);
    expect(controller.key('y')).toBe(false);
    expect(told.tapped).toBe(0);
    expect(lines).toEqual([]);
  });

  it('does nothing while a finger or the keys hold the ship, or a flight has hidden it', () => {
    jest.useFakeTimers();
    try {
      const { controller, told, fingers, frames } = ship();
      frames(2);
      fingers('start', [shipAt]);
      frames(2);
      expect(controller.key('y')).toBe(false);
      fingers('end', []);
      frames(30);
      told.tapped = 0;
      expect(controller.key('d')).toBe(true);
      expect(controller.key('y')).toBe(false);
      jest.advanceTimersByTime(800);
      frames(30, true);
      expect(controller.key('y')).toBe(false);
      expect(told.tapped).toBe(0);
      controller.dispose();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('the moment a star becomes a galaxy', () => {
  it('moves the parked ship out of the way of its sentences, and brings it back once the last has gone', () => {
    const { controller, frames } = ship();
    const alpha = (count: number) => (frames(count) as unknown as { readonly alpha: number } | null)?.alpha ?? 0;
    expect(alpha(30)).toBeGreaterThan(0.9);
    // The run stays set through the last sentence, though it is no longer live: the ship stays away until it is cleared.
    controller.setGalaxyMoment({ systemId: 'g', at: () => undefined, cut: () => false, live: () => false });
    expect(alpha(60)).toBeLessThan(0.02);
    controller.setGalaxyMoment(null);
    expect(alpha(90)).toBeGreaterThan(0.9);
  });
});

describe('the fall into a black hole', () => {
  it('moves the parked ship out of the way while it runs, and brings it back once it is let go', () => {
    const { controller, frames } = ship();
    const alpha = (count: number) => (frames(count) as unknown as { readonly alpha: number } | null)?.alpha ?? 0;
    expect(alpha(30)).toBeGreaterThan(0.9);
    controller.setGalaxyFall({
      systemId: 'g',
      at: () => null,
      drawn: () => undefined,
      snapshot: () => undefined,
      key: () => false,
      live: () => true,
    });
    expect(alpha(60)).toBeLessThan(0.02);
    controller.setGalaxyFall(null);
    expect(alpha(90)).toBeGreaterThan(0.9);
  });
});
