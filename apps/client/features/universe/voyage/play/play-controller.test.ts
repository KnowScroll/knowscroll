import type { SpaceAnchor } from '../../space/space-surface';
import type { BirthHolder } from '../birth/birth-holder';
import type { Stop } from '../ladder';
import type { GlobeOnScreen, VoyageControl } from '../voyage-control';
import { createPlayController, STIR_HOLD_MS, type PlayInputs } from './play-controller';

const SIZE = { width: 390, height: 844 };
const MIDDLE = { x: SIZE.width / 2, y: SIZE.height / 2 };
/** The sun of the star in view, as the frame reports it. */
const SUN: GlobeOnScreen = { x: 195, y: 600, radiusPx: 40 };
const FRAME = 1 / 60;

const anchor = (
  id: string,
  kind: SpaceAnchor['kind'],
  x: number,
  y: number,
  extra: Partial<SpaceAnchor> = {},
): SpaceAnchor => ({ id, kind, name: id, systemId: 's1', x, y, radiusPx: 10, visible: true, ...extra });

/** A star with two planets, innermost first, far from the sun and from the middle of the screen. */
const STAR_ANCHORS: SpaceAnchor[] = [
  anchor('s1', 'system', SUN.x, SUN.y, { radiusPx: SUN.radiusPx }),
  anchor('p1', 'planet', 100, 200),
  anchor('p2', 'planet', 300, 200),
];

interface Options {
  readonly stop?: Stop;
  readonly systemId?: string | null;
  readonly play?: boolean;
  readonly reducedMotion?: boolean;
  readonly anchors?: SpaceAnchor[];
  readonly birth?: BirthHolder | null;
}

function rig(options: Options = {}) {
  const stop = options.stop ?? 'star';
  const control: Pick<VoyageControl, 'starPlay' | 'motes'> = { starPlay: null, motes: null };
  let anchors = options.anchors ?? STAR_ANCHORS;
  let inputs: PlayInputs = {
    play: options.play ?? true,
    stop,
    systemId: options.systemId === undefined ? (stop === 'star' ? 's1' : null) : options.systemId,
    size: SIZE,
    reducedMotion: options.reducedMotion === true,
    planetsOf: () => anchors.filter((candidate) => candidate.kind === 'planet').map((planet) => planet.id),
    birth: options.birth ?? null,
  };
  const told: string[] = [];
  let redraws = 0;
  const play = createPlayController(
    control,
    () => inputs,
    () => anchors,
    () => {
      redraws += 1;
    },
    (line) => told.push(line),
  );
  return {
    play,
    control,
    told,
    redraws: () => redraws,
    set: (changes: Partial<PlayInputs>) => {
      inputs = { ...inputs, ...changes };
    },
    setAnchors: (next: SpaceAnchor[]) => {
      anchors = next;
    },
    /** Draws `count` frames of `dt` seconds with the sun where it is. */
    frames: (count: number, dt = FRAME, flying = false, sun: GlobeOnScreen | null = SUN) => {
      for (let step = 0; step < count; step += 1) play.frame(dt, flying, sun);
    },
  };
}

/** A birth that holds back the named places. */
const holding = (...ids: string[]) => ({ unnamed: (id: string) => ids.includes(id) }) as unknown as BirthHolder;

describe('what a finger takes at a star', () => {
  it('takes the sun when it is on the sun, and nothing from sky between the sun and the planets', () => {
    const { play, frames } = rig();
    frames(1);
    expect(play.grab({ x: 195, y: 620 }, 0)).toEqual({ kind: 'sun' });
    expect(play.grab({ x: 195, y: 600 + 40 * 1.1 - 1 }, 0)).toEqual({ kind: 'sun' });
    expect(play.grab({ x: 195, y: 600 + 40 * 1.1 + 5 }, 0)).toBeNull();
    expect(play.grab({ x: 195, y: 400 }, 0)).toBeNull();
  });

  it('takes a small sun from a finger a thumb’s width away, never from a finger far from it', () => {
    const { play, frames } = rig();
    frames(1, FRAME, false, { x: 195, y: 600, radiusPx: 4 });
    expect(play.grab({ x: 195 + 23, y: 600 }, 0)).toEqual({ kind: 'sun' });
    expect(play.grab({ x: 195 + 30, y: 600 }, 0)).toBeNull();
  });

  it('takes nothing of the sun before a frame has said where it is', () => {
    const { play } = rig();
    expect(play.grab({ x: 195, y: 600 }, 0)).toBeNull();
  });

  it('takes the planet whose anchor the finger is on', () => {
    const { play, frames } = rig();
    frames(1);
    expect(play.grab({ x: 100, y: 200 }, 0)).toEqual({ kind: 'planet', id: 'p1' });
    expect(play.grab({ x: 300, y: 195 }, 0)).toEqual({ kind: 'planet', id: 'p2' });
  });

  it('takes a planet from a finger a little way beyond its disc, as the prototype does, and not from one far away', () => {
    const { play, frames } = rig();
    frames(1);
    // The disc is 10 points across its radius; the reach is at least 24 points.
    expect(play.grab({ x: 100 + 23, y: 200 }, 0)).toEqual({ kind: 'planet', id: 'p1' });
    expect(play.grab({ x: 100 + 40, y: 200 }, 0)).toBeNull();
  });

  it('takes a big planet from beyond its radius, within 8 points of its edge', () => {
    const { play, frames, setAnchors } = rig();
    setAnchors([anchor('s1', 'system', SUN.x, SUN.y), anchor('big', 'planet', 100, 200, { radiusPx: 60 })]);
    frames(1);
    expect(play.grab({ x: 100 + 67, y: 200 }, 0)).toEqual({ kind: 'planet', id: 'big' });
    expect(play.grab({ x: 100 + 70, y: 200 }, 0)).toBeNull();
  });

  it('takes the planet, not the sun, when both are near the finger', () => {
    const { play, frames, setAnchors } = rig();
    setAnchors([...STAR_ANCHORS, anchor('p3', 'planet', 190, 590)]);
    frames(1);
    expect(play.grab({ x: 192, y: 595 }, 0)).toEqual({ kind: 'planet', id: 'p3' });
  });

  it('takes the nearest of two planets that are both in reach', () => {
    const { play, frames, setAnchors } = rig();
    setAnchors([
      anchor('s1', 'system', SUN.x, SUN.y),
      anchor('a', 'planet', 100, 200),
      anchor('b', 'planet', 120, 200),
    ]);
    frames(1);
    expect(play.grab({ x: 114, y: 200 }, 0)).toEqual({ kind: 'planet', id: 'b' });
    expect(play.grab({ x: 106, y: 200 }, 0)).toEqual({ kind: 'planet', id: 'a' });
  });

  it('does not take a planet of another star, one that is not drawn, or one a birth holds back', () => {
    const { play, frames, setAnchors, set } = rig();
    setAnchors([
      anchor('s1', 'system', SUN.x, SUN.y),
      anchor('elsewhere', 'planet', 100, 200, { systemId: 's2' }),
      anchor('behind', 'planet', 200, 300, { visible: false }),
      anchor('unborn', 'planet', 300, 400),
    ]);
    set({ birth: holding('unborn') });
    frames(1);
    expect(play.grab({ x: 100, y: 200 }, 0)).toBeNull();
    expect(play.grab({ x: 200, y: 300 }, 0)).toBeNull();
    expect(play.grab({ x: 300, y: 400 }, 0)).toBeNull();
  });

  it('takes nothing at a planet or a ground stop, even on a sun or a planet’s anchor', () => {
    for (const stop of ['planet', 'ground'] as const) {
      const { play, frames } = rig({ stop });
      frames(1);
      expect(play.grab({ x: 195, y: 600 }, 0)).toBeNull();
      expect(play.grab({ x: 100, y: 200 }, 0)).toBeNull();
      expect(play.grab({ x: 20, y: 800 }, 2000)).toBeNull();
    }
  });

  it('takes nothing when play is not offered, as in a friend’s Universe', () => {
    const { play, frames } = rig({ play: false });
    frames(1);
    expect(play.grab({ x: 195, y: 600 }, 0)).toBeNull();
    expect(play.grab({ x: 100, y: 200 }, 0)).toBeNull();
    expect(play.grab({ x: 20, y: 800 }, 2000)).toBeNull();
  });

  it('takes nothing while a flight is under way, and takes again once it has landed', () => {
    const { play, frames } = rig();
    frames(1, FRAME, true);
    expect(play.grab({ x: 195, y: 600 }, 0)).toBeNull();
    expect(play.grab({ x: 20, y: 800 }, 2000)).toBeNull();
    frames(1);
    expect(play.grab({ x: 195, y: 600 }, 0)).toEqual({ kind: 'sun' });
  });

  it('takes the sun under reduced motion too: it is a still frame, not a spring', () => {
    const { play, frames } = rig({ reducedMotion: true });
    frames(1, 0);
    expect(play.grab({ x: 195, y: 600 }, 0)).toEqual({ kind: 'sun' });
  });
});

describe('a finger held still on empty sky', () => {
  const EMPTY = { x: 300, y: 700 };
  const universeAnchors = [
    anchor('s1', 'system', 100, 100, { systemId: null }),
    anchor('s2', 'system', 250, 300, { systemId: null }),
  ];

  it('takes the dust at the universe stop once it has rested for 280 ms', () => {
    const { play, frames } = rig({ stop: 'universe', anchors: universeAnchors });
    frames(1);
    expect(STIR_HOLD_MS).toBe(280);
    expect(play.grab(EMPTY, 280)).toEqual({ kind: 'stir' });
    expect(play.grab(EMPTY, 1500)).toEqual({ kind: 'stir' });
  });

  it('takes nothing when it has rested for less than 280 ms', () => {
    const { play, frames } = rig({ stop: 'universe', anchors: universeAnchors });
    frames(1);
    expect(play.grab(EMPTY, 279)).toBeNull();
    expect(play.grab(EMPTY, 0)).toBeNull();
  });

  it('takes the dust at a cluster stop and at a star stop too', () => {
    for (const stop of ['cluster', 'star'] as const) {
      const { play, frames } = rig({ stop, anchors: universeAnchors });
      frames(1);
      expect(play.grab(EMPTY, 400)).toEqual({ kind: 'stir' });
    }
  });

  it('takes nothing near a drawn anchor: a finger there is on a button, not on the sky', () => {
    const { play, frames } = rig({ stop: 'universe', anchors: universeAnchors });
    frames(1);
    expect(play.grab({ x: 105, y: 105 }, 400)).toBeNull();
    expect(play.grab({ x: 250 + 20, y: 300 }, 400)).toBeNull();
    expect(play.grab({ x: 250 + 40, y: 300 }, 400)).toEqual({ kind: 'stir' });
  });

  it('is not stopped by an anchor that is not drawn', () => {
    const { play, frames } = rig({
      stop: 'universe',
      anchors: [anchor('gone', 'system', 300, 700, { systemId: null, visible: false })],
    });
    frames(1);
    expect(play.grab(EMPTY, 400)).toEqual({ kind: 'stir' });
  });

  it('takes nothing at the web stop, the outer stop, the groups’ stops, a planet or the ground', () => {
    for (const stop of ['web', 'outer', 'supercluster', 'planet', 'ground'] as const) {
      const { play, frames } = rig({ stop, anchors: universeAnchors });
      frames(1);
      expect(play.grab(EMPTY, 2000)).toBeNull();
    }
  });

  it('takes nothing under reduced motion, where there is no stirring', () => {
    const { play, frames } = rig({ stop: 'universe', anchors: universeAnchors, reducedMotion: true });
    frames(1, 0);
    expect(play.grab(EMPTY, 2000)).toBeNull();
  });

  it('takes nothing when play is not offered', () => {
    const { play, frames } = rig({ stop: 'universe', anchors: universeAnchors, play: false });
    frames(1);
    expect(play.grab(EMPTY, 2000)).toBeNull();
  });
});

describe('dragging the sun', () => {
  it('draws the sun at the hand, and each planet trailing it, as frames go by', () => {
    const { play, control, frames } = rig();
    frames(1);
    play.begin({ kind: 'sun' });
    play.move(30, -10, { x: 225, y: 590 });
    frames(12);
    const frame = control.starPlay!;
    expect(frame.systemId).toBe('s1');
    expect(frame.sun.x).toBeGreaterThan(5);
    expect(frame.sun.y).toBeLessThan(-1);
    expect([...frame.planets.keys()].sort()).toEqual(['p1', 'p2']);
    // The outer planet trails further behind the hand than the inner one.
    expect(Math.abs(frame.planets.get('p1')!.x)).toBeGreaterThan(0);
    expect(Math.abs(frame.planets.get('p2')!.x)).toBeLessThan(Math.abs(frame.planets.get('p1')!.x));
  });

  it('settles the sun on the hand while it is held, and adds each move to the last', () => {
    const { play, control, frames } = rig();
    frames(1);
    play.begin({ kind: 'sun' });
    play.move(30, 0, { x: 225, y: 600 });
    play.move(10, -20, { x: 235, y: 580 });
    frames(240);
    expect(control.starPlay!.sun.x).toBeCloseTo(40, 0);
    expect(control.starPlay!.sun.y).toBeCloseTo(-20, 0);
  });

  it('brings everything home on a let-go, and drops the play to null once it is at rest', () => {
    const { play, control, frames } = rig();
    frames(1);
    play.begin({ kind: 'sun' });
    play.move(60, 40, { x: 255, y: 640 });
    frames(30);
    expect(control.starPlay).not.toBeNull();
    play.letGo();
    frames(1);
    // Not at once: the sun glides back on its spring.
    expect(control.starPlay).not.toBeNull();
    frames(600);
    expect(control.starPlay).toBeNull();
  });

  it('draws the sun at the hand and its planets with it under reduced motion, and home at once on a let-go', () => {
    const { play, control, redraws } = rig({ reducedMotion: true });
    play.frame(0, false, SUN);
    play.begin({ kind: 'sun' });
    play.move(30, -10, { x: 225, y: 590 });
    expect(control.starPlay!.sun).toEqual({ x: 30, y: -10 });
    expect(control.starPlay!.planets.get('p1')).toEqual({ x: 30, y: -10 });
    expect(control.starPlay!.planets.get('p2')).toEqual({ x: 30, y: -10 });
    expect(redraws()).toBe(2);
    play.letGo();
    expect(control.starPlay).toBeNull();
    expect(redraws()).toBe(3);
  });

  it('does not redraw a still frame when motion is on, because the frame loop draws it', () => {
    const { play, redraws, frames } = rig();
    frames(1);
    play.begin({ kind: 'sun' });
    play.move(30, 0, { x: 225, y: 600 });
    play.letGo();
    expect(redraws()).toBe(0);
  });

  it('moves nothing for a move that comes with no finger taken', () => {
    const { play, control, frames } = rig();
    frames(1);
    play.move(30, 0, { x: 225, y: 600 });
    frames(5);
    expect(control.starPlay).toBeNull();
    play.letGo();
    expect(control.starPlay).toBeNull();
  });

  it('plays nothing where there is no star in view', () => {
    const { play, control, frames } = rig({ stop: 'planet' });
    frames(1);
    play.begin({ kind: 'sun' });
    play.move(30, 0, { x: 225, y: 600 });
    frames(5);
    expect(control.starPlay).toBeNull();
  });

  it('says what the hand did, in a line for the readout', () => {
    const { play, told, frames } = rig();
    frames(1);
    play.begin({ kind: 'sun' });
    play.letGo();
    expect(told).toEqual(['sun held', 'sun let go → home']);
  });
});

describe('pulling a planet', () => {
  it('pulls the planet on a rubber band, the pull giving less the further it goes', () => {
    const { play, control, frames } = rig({ reducedMotion: true });
    frames(1, 0);
    play.begin({ kind: 'planet', id: 'p1' });
    play.move(40, 0, { x: 140, y: 200 });
    expect(control.starPlay!.planets.get('p1')).toEqual({ x: 40, y: 0 });
    play.move(40, 0, { x: 180, y: 200 });
    // The second 40 points of finger pull the planet only 1 / (1 + 40 / 50) as far.
    expect(control.starPlay!.planets.get('p1')!.x).toBeCloseTo(40 + 40 / 1.8, 5);
    expect(control.starPlay!.sun).toEqual({ x: 0, y: 0 });
    expect(control.starPlay!.planets.has('p2')).toBe(false);
  });

  it('snaps the band back on a let-go, and under reduced motion at once', () => {
    const still = rig({ reducedMotion: true });
    still.frames(1, 0);
    still.play.begin({ kind: 'planet', id: 'p1' });
    still.play.move(40, 0, { x: 140, y: 200 });
    still.play.letGo();
    expect(still.control.starPlay).toBeNull();

    const moving = rig();
    moving.frames(1);
    moving.play.begin({ kind: 'planet', id: 'p1' });
    moving.play.move(40, 0, { x: 140, y: 200 });
    moving.frames(5);
    expect(moving.control.starPlay!.planets.get('p1')!.x).toBeCloseTo(40, 0);
    moving.play.letGo();
    moving.frames(1);
    expect(moving.control.starPlay).not.toBeNull();
    moving.frames(600);
    expect(moving.control.starPlay).toBeNull();
    expect(moving.told).toEqual(['planet pulled', 'planet let go → home']);
  });
});

describe('stirring the dust with a finger', () => {
  it('sets the stir to where the finger is as it moves, and clears it on a let-go', () => {
    const { play, control, told } = rig({ stop: 'universe', anchors: [] });
    play.frame(FRAME, false, null);
    expect(control.motes).toEqual({ stir: null });
    play.begin({ kind: 'stir' });
    play.move(5, 5, { x: 50, y: 60 });
    expect(control.motes).toEqual({ stir: { x: 50, y: 60 } });
    play.move(5, 5, { x: 55, y: 65 });
    expect(control.motes).toEqual({ stir: { x: 55, y: 65 } });
    play.letGo();
    expect(control.motes).toEqual({ stir: null });
    expect(told).toEqual(['stirring the dust', 'dust let go']);
  });

  it('moves no star while it stirs', () => {
    const { play, control } = rig({ stop: 'star', anchors: [] });
    play.frame(FRAME, false, SUN);
    play.begin({ kind: 'stir' });
    play.move(5, 5, { x: 50, y: 60 });
    play.frame(FRAME, false, SUN);
    expect(control.starPlay).toBeNull();
  });

  it('draws no motes where there is no play', () => {
    const { control, frames } = rig({ play: false, stop: 'universe' });
    expect(control.motes).toBeNull();
    frames(2);
    expect(control.motes).toBeNull();
  });

  it('gives the motes a stir of none each frame where there is play', () => {
    const { control, frames } = rig({ stop: 'universe' });
    frames(1);
    expect(control.motes).toEqual({ stir: null });
  });

  it('takes the motes away when play stops being offered', () => {
    const { control, frames, set } = rig({ stop: 'universe' });
    frames(1);
    set({ play: false });
    frames(1);
    expect(control.motes).toBeNull();
  });
});

describe('the keys', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('moves the sun with I J K L, and says it was a key of the play', () => {
    const directions: [string, number, number][] = [
      ['i', 0, -1],
      ['j', -1, 0],
      ['k', 0, 1],
      ['l', 1, 0],
    ];
    for (const [name, dx, dy] of directions) {
      const { play, control, frames } = rig({ reducedMotion: true });
      frames(1, 0);
      expect(play.key(name)).toBe(true);
      expect(control.starPlay).not.toBeNull();
      expect(control.starPlay!.sun.x === 0 ? 0 : Math.sign(control.starPlay!.sun.x)).toBe(dx);
      expect(control.starPlay!.sun.y === 0 ? 0 : Math.sign(control.starPlay!.sun.y)).toBe(dy);
      play.dispose();
    }
  });

  it('moves the sun by one step a press, and by more for each further press', () => {
    const { play, control, frames } = rig({ reducedMotion: true });
    frames(1, 0);
    play.key('l');
    expect(control.starPlay!.sun).toEqual({ x: 22, y: 0 });
    play.key('L');
    expect(control.starPlay!.sun).toEqual({ x: 44, y: 0 });
    play.key('k');
    expect(control.starPlay!.sun).toEqual({ x: 44, y: 22 });
  });

  it('draws the key’s sun move with its planets trailing, once frames go by', () => {
    const { play, control, frames } = rig();
    frames(1);
    expect(play.key('l')).toBe(true);
    expect(control.starPlay).not.toBeNull();
    frames(20);
    expect(control.starPlay!.sun.x).toBeGreaterThan(5);
    expect(control.starPlay!.planets.get('p1')!.x).toBeGreaterThan(0);
  });

  it('lets go of the sun 700 ms after the last press, and the sun goes home', () => {
    const { play, control, frames } = rig({ reducedMotion: true });
    frames(1, 0);
    play.key('l');
    jest.advanceTimersByTime(699);
    expect(control.starPlay!.sun.x).toBe(22);
    jest.advanceTimersByTime(1);
    expect(control.starPlay).toBeNull();

    const moving = rig();
    moving.frames(1);
    moving.play.key('l');
    moving.frames(30);
    jest.advanceTimersByTime(700);
    moving.frames(600);
    expect(moving.control.starPlay).toBeNull();
  });

  it('puts the let-go off with each press', () => {
    const { play, control, frames } = rig({ reducedMotion: true });
    frames(1, 0);
    play.key('l');
    jest.advanceTimersByTime(500);
    play.key('l');
    jest.advanceTimersByTime(500);
    expect(control.starPlay!.sun.x).toBe(44);
    jest.advanceTimersByTime(200);
    expect(control.starPlay).toBeNull();
  });

  it('is not the play’s anywhere but a star: I J K L are left for the stage’s own keys', () => {
    for (const stop of ['universe', 'planet', 'ground', 'web', 'outer'] as const) {
      const { play, control, frames } = rig({ stop });
      frames(1);
      for (const name of ['i', 'j', 'k', 'l', 'p']) expect(play.key(name)).toBe(false);
      expect(control.starPlay).toBeNull();
    }
  });

  it('is not the play’s for other keys, for named keys, or when play is not offered or a flight is under way', () => {
    const { play, frames, set } = rig();
    frames(1);
    expect(play.key('x')).toBe(false);
    expect(play.key('Shift')).toBe(false);
    expect(play.key('ArrowUp')).toBe(false);
    expect(play.key('')).toBe(false);
    set({ play: false });
    expect(play.key('l')).toBe(false);
    expect(play.key('t')).toBe(false);
    set({ play: true });
    frames(1, FRAME, true);
    expect(play.key('l')).toBe(false);
    expect(play.key('p')).toBe(false);
    expect(play.key('t')).toBe(false);
  });

  it('pulls the planet nearest the middle of the screen with P, straight out from its sun', () => {
    const anchors = [
      anchor('s1', 'system', SUN.x, SUN.y, { radiusPx: SUN.radiusPx }),
      anchor('far', 'planet', 60, 100),
      anchor('near', 'planet', 200, 430),
    ];
    const { play, control, frames } = rig({ reducedMotion: true, anchors });
    frames(1, 0);
    expect(play.key('p')).toBe(true);
    const pulled = control.starPlay!.planets;
    expect([...pulled.keys()]).toEqual(['near']);
    // From the sun at (195, 600) to the planet at (200, 430): 70 points of pull along that line.
    const length = Math.hypot(5, -170);
    expect(pulled.get('near')!.x).toBeCloseTo((5 / length) * 70, 5);
    expect(pulled.get('near')!.y).toBeCloseTo((-170 / length) * 70, 5);
    jest.advanceTimersByTime(700);
    expect(control.starPlay).toBeNull();
  });

  it('pulls from the middle of the screen when the sun has not been seen', () => {
    const anchors = [anchor('only', 'planet', MIDDLE.x + 30, MIDDLE.y)];
    const { play, control } = rig({ reducedMotion: true, anchors });
    expect(play.key('p')).toBe(true);
    expect(control.starPlay!.planets.get('only')).toEqual({ x: 70, y: 0 });
  });

  it('is not the play’s P when the star has no planet drawn', () => {
    const { play, control, frames } = rig({ anchors: [anchor('s1', 'system', SUN.x, SUN.y)] });
    frames(1);
    expect(play.key('p')).toBe(false);
    expect(control.starPlay).toBeNull();
  });

  it('leaves a planet that is not drawn, or is held back by a birth, out of P’s reach', () => {
    const anchors = [
      anchor('hidden', 'planet', MIDDLE.x, MIDDLE.y, { visible: false }),
      anchor('unborn', 'planet', MIDDLE.x + 1, MIDDLE.y),
      anchor('shown', 'planet', 10, 10),
    ];
    const { play, control, frames } = rig({ reducedMotion: true, anchors, birth: holding('unborn') });
    frames(1, 0);
    expect(play.key('p')).toBe(true);
    expect([...control.starPlay!.planets.keys()]).toEqual(['shown']);
  });

  it('stirs the dust with T wherever dust floats, and not where it does not', () => {
    for (const stop of ['universe', 'cluster', 'star'] as const) {
      const { play, frames } = rig({ stop });
      frames(1);
      expect(play.key('t')).toBe(true);
      expect(play.key('T')).toBe(true);
    }
    for (const stop of ['web', 'outer', 'supercluster', 'planet', 'ground'] as const) {
      const { play, frames } = rig({ stop });
      frames(1);
      expect(play.key('t')).toBe(false);
    }
  });

  it('sends a finger round the middle of the screen on the frames after T, then takes it away', () => {
    const { play, control, frames } = rig({ stop: 'universe' });
    frames(1);
    expect(play.key('t')).toBe(true);
    expect(control.motes).toEqual({ stir: null });
    for (let step = 0; step < 4; step += 1) {
      frames(1, 0.25);
      const stir = control.motes!.stir!;
      expect(stir).not.toBeNull();
      expect(Math.hypot(stir.x - MIDDLE.x, stir.y - MIDDLE.y)).toBeCloseTo(70, 5);
    }
    // 1.2 seconds in all.
    frames(1, 0.25);
    expect(control.motes).toEqual({ stir: null });
    frames(1, 0.25);
    expect(control.motes).toEqual({ stir: null });
  });

  it('moves the stirring finger round with time, not to the same place twice', () => {
    const { play, control, frames } = rig({ stop: 'universe' });
    frames(1);
    play.key('t');
    frames(1, 0.1);
    const first = control.motes!.stir!;
    frames(1, 0.1);
    const second = control.motes!.stir!;
    expect(Math.hypot(first.x - second.x, first.y - second.y)).toBeGreaterThan(10);
  });

  it('hears T under reduced motion but swirls nothing', () => {
    const { play, control, frames, told } = rig({ stop: 'universe', reducedMotion: true });
    frames(1, 0);
    expect(play.key('t')).toBe(true);
    frames(3, 0.25);
    expect(control.motes).toEqual({ stir: null });
    expect(told).toEqual(['dust stirred by the key']);
  });

  it('lets a finger that takes the dust replace the key’s stirring', () => {
    const { play, control, frames } = rig({ stop: 'universe' });
    frames(1);
    play.key('t');
    frames(1, 0.1);
    play.begin({ kind: 'stir' });
    play.move(1, 1, { x: 5, y: 5 });
    frames(1, 0.1);
    expect(control.motes).toEqual({ stir: { x: 5, y: 5 } });
  });

  it('draws a still frame for each key under reduced motion', () => {
    const { play, redraws, frames } = rig({ reducedMotion: true });
    frames(1, 0);
    play.key('l');
    expect(redraws()).toBe(1);
    play.key('k');
    expect(redraws()).toBe(2);
    jest.advanceTimersByTime(700);
    // The let-go is drawn too.
    expect(redraws()).toBe(3);
  });

  it('says what the keys did, in a line for the readout', () => {
    const { play, told, frames } = rig();
    frames(1);
    play.key('l');
    play.key('p');
    play.key('t');
    expect(told).toEqual(['sun moved by the keys', 'planet pulled by the key', 'dust stirred by the key']);
  });
});

describe('a change of place', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('lets go of a held sun and draws everything where it was built', () => {
    const { play, control, frames } = rig();
    frames(1);
    play.begin({ kind: 'sun' });
    play.move(50, 50, { x: 245, y: 650 });
    frames(10);
    expect(control.starPlay).not.toBeNull();
    play.placeChanged();
    expect(control.starPlay).toBeNull();
    // The finger that was holding it lifts or moves later: nothing comes back.
    play.move(10, 10, { x: 255, y: 660 });
    frames(5);
    expect(control.starPlay).toBeNull();
    play.letGo();
    expect(control.starPlay).toBeNull();
  });

  it('drops a stir under way, and the key’s stirring with it', () => {
    const { play, control, frames } = rig({ stop: 'universe' });
    frames(1);
    play.begin({ kind: 'stir' });
    play.move(5, 5, { x: 50, y: 60 });
    expect(control.motes).toEqual({ stir: { x: 50, y: 60 } });
    play.placeChanged();
    expect(control.motes).toEqual({ stir: null });

    play.key('t');
    frames(1, 0.1);
    expect(control.motes!.stir).not.toBeNull();
    play.placeChanged();
    expect(control.motes).toEqual({ stir: null });
    frames(2, 0.1);
    expect(control.motes).toEqual({ stir: null });
  });

  it('stops the let-go a key was waiting to make', () => {
    const { play, control, frames } = rig({ reducedMotion: true });
    frames(1, 0);
    play.key('l');
    expect(jest.getTimerCount()).toBe(1);
    play.placeChanged();
    expect(jest.getTimerCount()).toBe(0);
    expect(control.starPlay).toBeNull();
    jest.advanceTimersByTime(2000);
    expect(control.starPlay).toBeNull();
  });

  it('stops the timers of the keys when the stage goes', () => {
    const { play, frames } = rig();
    frames(1);
    play.key('l');
    expect(jest.getTimerCount()).toBe(1);
    play.dispose();
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('the keys and a finger together', () => {
  it('ignores the play keys while a finger holds the sun, so their pause never lets go of it under the finger', () => {
    jest.useFakeTimers();
    try {
      const { play, control, frames } = rig();
      frames(1);
      play.begin({ kind: 'sun' });
      play.move(30, 0, { x: SUN.x + 30, y: SUN.y });
      expect(play.key('l')).toBe(false);
      jest.advanceTimersByTime(1000);
      play.move(30, 0, { x: SUN.x + 60, y: SUN.y });
      frames(60);
      expect(control.starPlay?.sun.x ?? 0).toBeGreaterThan(50);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('a stir after the keys', () => {
  it('lets go of the sun the keys held when a finger starts to stir, so it glides home', () => {
    jest.useFakeTimers();
    try {
      const { play, control, frames } = rig({ stop: 'star' });
      frames(1);
      expect(play.key('l')).toBe(true);
      frames(10);
      expect(control.starPlay?.sun.x ?? 0).toBeGreaterThan(5);
      play.begin({ kind: 'stir' });
      play.move(10, 0, { x: 20, y: 20 });
      play.letGo();
      frames(300);
      expect(control.starPlay).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});
