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

function ship(options: { handled?: boolean } = {}) {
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
    reducedMotion: false,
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
  /** Draws `count` frames and says where the ship was drawn in the last. */
  const frames = (count: number) => {
    let drawnShip: { readonly x: number; readonly y: number } | null | undefined;
    for (let step = 0; step < count; step++)
      drawnShip = mockControl!.afterFrame?.({
        dt: 1 / 30,
        flying: false,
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
