import type { SpaceAnchor } from '../space/space-surface';
import type { UniverseMapSession } from '../universe-session';
import type { VoyageControl } from './voyage-control';
import { createVoyageController, type VoyageInputs } from './voyage-controller';

/**
 * Docking at a station: a press on a station flies the ship to its side and then opens the room (`onStation`); at once
 * under reduced motion, on a second press, or where no ship is there; and after 1.1 seconds whatever happens.
 */
let mockControl: VoyageControl | undefined;
jest.mock('./voyage-loader', () => ({
  loadVoyageRenderer: (control: VoyageControl) => {
    mockControl = control;
    return () => Promise.reject(new Error('no renderer in a unit test'));
  },
}));

const SIZE = { width: 390, height: 844 };
const anchor = (id: string, kind: SpaceAnchor['kind'], x: number, y: number): SpaceAnchor => ({
  id,
  kind,
  name: id,
  systemId: null,
  x,
  y,
  radiusPx: 12,
  visible: true,
});
/** A station the ship can reach in a second: its side is a little way from the parking spot. */
const STATION = anchor('station-1', 'station', 150, 500);
/** One it cannot: well up the screen. */
const FAR_STATION = anchor('station-far', 'station', 120, 300);
const STAR = anchor('star', 'system', 280, 200);
const UNIVERSE: VoyageInputs['target'] = { stop: 'universe', systemId: null, planetId: null, regionId: null };

function rig(options: { reducedMotion?: boolean; handled?: boolean; anchors?: SpaceAnchor[]; play?: boolean } = {}) {
  const calls: string[] = [];
  const opened: string[] = [];
  const lines: string[] = [];
  const session = {
    focus: (id: string) => {
      calls.push(`focus ${id}`);
      return true;
    },
    up: () => true,
    land: () => true,
    camera: () => undefined,
  } as unknown as UniverseMapSession;
  const first: VoyageInputs = {
    session,
    view: { kind: 'universe' },
    target: UNIVERSE,
    size: SIZE,
    turn: { x: 0, y: 0 },
    planet: null,
    siblings: [],
    reducedMotion: options.reducedMotion === true,
    universeFocus: {} as VoyageInputs['universeFocus'],
    systemFocus: () => undefined,
    onGesture: (line) => lines.push(line),
    // Docking is part of the play: your own Universe only.
    play: options.play !== false,
    ...(options.handled === false ? {} : { onStation: (id: string) => opened.push(id) }),
  };
  const controller = createVoyageController(first);
  controller.setAnchors(options.anchors ?? [STAR, STATION]);
  const frames = (count: number, dt = 1 / 30, flying = false) => {
    for (let step = 0; step < count; step += 1)
      mockControl!.afterFrame?.({ dt, flying, globe: null, size: SIZE, programs: 0 });
  };
  return { controller, first, calls, opened, lines, frames };
}

describe('docking at a station', () => {
  it('does not open the room at once, and opens it once with the station’s id when the ship has arrived', () => {
    const { controller, opened, lines, frames } = rig();
    frames(3);
    controller.dock('station-1');
    expect(opened).toEqual([]);
    frames(30);
    expect(opened).toEqual(['station-1']);
    // The ship got there: the room was not opened by the time running out.
    expect(lines).toContain('ship docked → opens station-1');
    expect(lines).not.toContain('ship docking ran out → opens station-1');
    frames(60);
    expect(opened).toEqual(['station-1']);
  });

  it('flies the ship to the station’s side while the room waits', () => {
    const { controller, opened, frames } = rig();
    frames(3);
    controller.dock('station-1');
    frames(2);
    expect(opened).toEqual([]);
    const drawn = mockControl!.afterFrame?.({ dt: 1 / 30, flying: false, globe: null, size: SIZE, programs: 0 });
    // It leaves its parking spot (195, 570) for the station's side, up and to the right of (120, 300).
    expect(drawn!.y).toBeLessThan(560);
  });

  it('opens the room at once where play is not offered (a friend’s Universe, the gallery), as it always did', () => {
    const { controller, opened, frames } = rig({ play: false });
    frames(3);
    controller.dock('station-1');
    expect(opened).toEqual(['station-1']);
    const drawn = mockControl!.afterFrame?.({ dt: 1 / 30, flying: false, globe: null, size: SIZE, programs: 0 });
    expect(drawn!.y).toBeGreaterThan(540);
  });

  it('leaves no ship falling at the station after a second press opens the room', () => {
    const { controller, opened, frames } = rig();
    frames(3);
    controller.dock('station-1');
    frames(2);
    controller.dock('station-1');
    expect(opened).toEqual(['station-1']);
    frames(60);
    // It has gone home to its parking spot, low in the sky, rather than hovering at the station.
    const drawn = mockControl!.afterFrame?.({ dt: 1 / 30, flying: false, globe: null, size: SIZE, programs: 0 });
    expect(drawn!.y).toBeGreaterThan(540);
  });

  it('opens the room at once under reduced motion, with no frame', () => {
    const { controller, opened } = rig({ reducedMotion: true });
    controller.dock('station-1');
    expect(opened).toEqual(['station-1']);
  });

  it('opens the room at once on a second press while the ship is docking, and only once more', () => {
    const { controller, opened, frames } = rig();
    frames(3);
    controller.dock('station-1');
    frames(2);
    expect(opened).toEqual([]);
    controller.dock('station-1');
    expect(opened).toEqual(['station-1']);
    // The ship's arrival is not a second opening.
    frames(60);
    expect(opened).toEqual(['station-1']);
  });

  it('opens the room at once while a flight has the ship hidden, since there is no ship to fly', () => {
    const { controller, opened, frames } = rig();
    frames(3);
    frames(10, 1 / 30, true);
    controller.dock('station-1');
    expect(opened).toEqual(['station-1']);
  });

  it('does nothing without a way to open a room, now or later', () => {
    const { controller, calls, opened, frames } = rig({ handled: false });
    frames(3);
    expect(() => controller.dock('station-1')).not.toThrow();
    frames(120);
    expect(opened).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('opens the room after 1.1 seconds of frames when the ship has not got there, once', () => {
    const { controller, opened, lines, frames } = rig({ anchors: [STAR, FAR_STATION] });
    frames(3);
    controller.dock('station-far');
    // The ship cannot get there in a second, but the clock runs on the frames' own time.
    frames(1, 0.5);
    frames(1, 0.5);
    expect(opened).toEqual([]);
    frames(1, 0.2);
    expect(opened).toEqual(['station-far']);
    expect(lines).toContain('ship docking ran out → opens station-far');
    frames(10, 0.5);
    expect(opened).toEqual(['station-far']);
  });

  it('counts the 1.1 seconds in the time the frames carry, not in how many there are', () => {
    const { controller, opened, frames } = rig({ anchors: [STAR, FAR_STATION] });
    frames(3);
    controller.dock('station-far');
    frames(32, 1 / 30);
    expect(opened).toEqual([]);
    frames(3, 1 / 30);
    expect(opened).toEqual(['station-far']);
  });

  it('opens the room when a flight takes the ship away, at once', () => {
    const { controller, opened, frames } = rig();
    frames(3);
    controller.dock('station-1');
    frames(1, 1 / 30, true);
    expect(opened).toEqual(['station-1']);
  });

  it('never opens the room when the place changes while the ship is docking', () => {
    const { controller, first, opened, frames } = rig();
    frames(3);
    controller.dock('station-1');
    frames(2);
    controller.sync({
      ...first,
      target: { stop: 'star', systemId: 'star', planetId: null, regionId: null },
      view: { kind: 'universe' },
    });
    frames(120);
    expect(opened).toEqual([]);
  });

  it('can dock again after the room has opened', () => {
    const { controller, opened, frames } = rig();
    frames(3);
    controller.dock('station-1');
    frames(60);
    expect(opened).toEqual(['station-1']);
    controller.dock('station-1');
    frames(60);
    expect(opened).toEqual(['station-1', 'station-1']);
  });

  it('opens nothing after the stage has gone', () => {
    const { controller, opened, frames } = rig();
    frames(3);
    controller.dock('station-1');
    controller.dispose();
    frames(120);
    expect(opened).toEqual([]);
  });
});
