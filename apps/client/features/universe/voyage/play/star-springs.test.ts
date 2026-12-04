import {
  BAND_GIVE_DISTANCE,
  createStarPlay,
  grabPlanet,
  grabSun,
  holding,
  letGoPlanet,
  letGoSun,
  moveSun,
  pullPlanet,
  starPlayAtRest,
  starPlayOffsets,
  stepStarPlay,
  type PlayOffset,
  type StarPlay,
} from './star-springs';

const FRAME = 1 / 60;
const planets = ['inner', 'middle', 'outer'];

const fresh = (): StarPlay => createStarPlay('sol', planets);

/** Step `count` frames of `dt`, calling `each` after every one. */
function run(play: StarPlay, count: number, dt = FRAME, each?: (next: StarPlay) => void): StarPlay {
  let next = play;
  for (let i = 0; i < count; i += 1) {
    next = stepStarPlay(next, dt, false);
    each?.(next);
  }
  return next;
}

const planetOffset = (play: StarPlay, id: string): PlayOffset =>
  starPlayOffsets(play).planets.get(id) ?? { x: 0, y: 0 };

describe('the sun in the hand', () => {
  it('starts at home with nothing held, and is at rest', () => {
    const play = fresh();
    expect(holding(play)).toBeNull();
    expect(starPlayAtRest(play)).toBe(true);
    expect(starPlayOffsets(play).sun).toEqual({ x: 0, y: 0 });
    expect(starPlayOffsets(play).planets.size).toBe(0);
  });

  it('adds every move to the hand one to one while the sun is held', () => {
    let play = grabSun(fresh());
    expect(holding(play)).toBe('sun');
    play = moveSun(play, 10, -4);
    play = moveSun(play, 5, 6);
    expect(play.hand).toEqual({ x: 15, y: 2 });
  });

  it('draws the sun behind the hand and lets planets lag more the further out they are', () => {
    let play = moveSun(grabSun(fresh()), 100, 0);
    play = run(play, 6);
    const { sun, planets: drawn } = starPlayOffsets(play);
    const inner = drawn.get('inner')?.x ?? 0;
    const middle = drawn.get('middle')?.x ?? 0;
    const outer = drawn.get('outer')?.x ?? 0;
    expect(sun.x).toBeGreaterThan(0);
    expect(sun.x).toBeLessThan(100);
    expect(inner).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(outer);
    expect(outer).toBeGreaterThan(0);
  });

  it('follows the hand home once the sun is let go: the hand glides to exactly 0 and everything comes to rest', () => {
    let play = run(moveSun(grabSun(fresh()), 80, 60), 30);
    play = letGoSun(play);
    expect(holding(play)).toBeNull();
    expect(starPlayAtRest(play)).toBe(false);

    const lengths: number[] = [];
    play = run(play, 600, FRAME, (next) => lengths.push(Math.hypot(next.hand.x, next.hand.y)));
    expect(lengths[0]).toBeLessThan(100);
    expect(lengths.every((value, i) => i === 0 || value <= (lengths[i - 1] ?? 0))).toBe(true);
    expect(play.hand).toEqual({ x: 0, y: 0 });
    expect(starPlayAtRest(play)).toBe(true);
  });

  it('does not move the sun when it is not held', () => {
    const play = fresh();
    expect(moveSun(play, 20, 20)).toBe(play);
    expect(moveSun(letGoSun(grabSun(play)), 20, 20).hand).toEqual({ x: 0, y: 0 });
  });
});

describe('a planet on a rubber band', () => {
  it('gives less the further it is pulled', () => {
    const once = pullPlanet(grabPlanet(fresh(), 'inner'), 100, 0);
    const twice = pullPlanet(pullPlanet(grabPlanet(fresh(), 'inner'), 50, 0), 50, 0);
    expect(planetOffset(once, 'inner').x).toBeCloseTo(100);
    expect(planetOffset(twice, 'inner').x).toBeCloseTo(50 + 50 / (1 + 50 / BAND_GIVE_DISTANCE));
    expect(planetOffset(twice, 'inner').x).toBeLessThan(100);
  });

  it('stays where it is pulled while held', () => {
    const play = run(pullPlanet(grabPlanet(fresh(), 'middle'), 0, 40), 60);
    expect(holding(play)).toBe('planet');
    expect(planetOffset(play, 'middle').y).toBeCloseTo(40);
  });

  it('snaps back past zero when let go, then comes to rest and is removed', () => {
    let play = letGoPlanet(pullPlanet(grabPlanet(fresh(), 'inner'), 60, 0));
    const signs: number[] = [];
    play = run(play, 600, FRAME, (next) => {
      const x = planetOffset(next, 'inner').x;
      if (x !== 0) signs.push(Math.sign(x));
    });
    expect(signs[0]).toBe(1);
    expect(signs).toContain(-1);
    expect(play.bands.size).toBe(0);
    expect(starPlayAtRest(play)).toBe(true);
    expect(starPlayOffsets(play).planets.size).toBe(0);
  });

  it('leaves the other planets alone while one is pulled', () => {
    const play = run(pullPlanet(grabPlanet(fresh(), 'middle'), 30, 0), 20);
    expect([...starPlayOffsets(play).planets.keys()]).toEqual(['middle']);
  });

  it('adds the band to the planet’s follower of the hand', () => {
    let play = moveSun(grabSun(fresh()), 50, 0);
    play = run(play, 6);
    const lagging = planetOffset(play, 'outer').x;
    play = pullPlanet(grabPlanet(play, 'outer'), 10, 0);
    expect(planetOffset(play, 'outer').x).toBeCloseTo(lagging + 10);
  });

  it('keeps a band snapping back when another planet is grabbed', () => {
    let play = letGoPlanet(pullPlanet(grabPlanet(fresh(), 'inner'), 60, 0));
    play = grabPlanet(play, 'outer');
    expect(play.bands.has('inner')).toBe(true);
    play = run(play, 10);
    expect(Math.abs(planetOffset(play, 'inner').x)).toBeLessThan(60);
  });
});

describe('what is held', () => {
  it('holds nothing when the planet id was not given at creation', () => {
    const play = grabPlanet(fresh(), 'nowhere');
    expect(holding(play)).toBeNull();
    expect(pullPlanet(play, 10, 10)).toBe(play);
  });

  it('lets go of the sun when a planet is grabbed, and of the planet when the sun is', () => {
    const sunHeld = grabSun(fresh());
    expect(holding(grabPlanet(sunHeld, 'inner'))).toBe('planet');
    expect(holding(grabSun(grabPlanet(fresh(), 'inner')))).toBe('sun');
  });

  it('does not pull a planet that is not held', () => {
    const play = fresh();
    expect(pullPlanet(play, 10, 10)).toBe(play);
  });
});

describe('long frames', () => {
  it('stays stable when a frame stalls for a whole second', () => {
    let play = moveSun(grabSun(fresh()), 300, -200);
    play = pullPlanet(grabPlanet(play, 'outer'), 250, 0);
    play = stepStarPlay(play, 1, false);
    play = letGoPlanet(letGoSun(play));
    play = stepStarPlay(play, 1, false);
    const { sun, planets: drawn } = starPlayOffsets(play);
    for (const offset of [sun, ...drawn.values()]) {
      expect(Number.isFinite(offset.x) && Number.isFinite(offset.y)).toBe(true);
      expect(Math.hypot(offset.x, offset.y)).toBeLessThan(2 * 360);
    }
  });

  it('gives the same result for one long frame as for the clamped frame of 0.1 s', () => {
    const start = moveSun(grabSun(fresh()), 100, 0);
    expect(stepStarPlay(start, 5, false)).toEqual(stepStarPlay(start, 0.1, false));
  });

  it('takes steps no longer than 1/60 s, so a slow frame and several quick ones agree', () => {
    const start = moveSun(grabSun(fresh()), 100, 0);
    const slow = stepStarPlay(start, 0.1, false);
    const quick = run(start, 6, 0.1 / 6);
    expect(slow.sun.x).toBeCloseTo(quick.sun.x, 9);
    expect(slow.follow[2]?.x).toBeCloseTo(quick.follow[2]?.x ?? NaN, 9);
  });

  it('does nothing for a step of no time, a negative one or one that is not a number', () => {
    const start = moveSun(grabSun(fresh()), 100, 0);
    for (const dt of [0, -1, Number.NaN]) expect(stepStarPlay(start, dt, false)).toBe(start);
  });
});

describe('reduced motion', () => {
  it('has no lag: the sun and every planet are under the hand at once', () => {
    let play = moveSun(grabSun(fresh()), 70, -30);
    play = stepStarPlay(play, 0, true);
    const { sun, planets: drawn } = starPlayOffsets(play);
    expect(sun).toEqual({ x: 70, y: -30 });
    for (const id of planets) expect(drawn.get(id)).toEqual({ x: 70, y: -30 });
    expect(play.sun.vx).toBe(0);
    expect(play.follow.every((body) => body.vx === 0 && body.vy === 0)).toBe(true);
  });

  it('is home at once when the sun is let go', () => {
    let play = stepStarPlay(moveSun(grabSun(fresh()), 70, -30), 0, true);
    play = stepStarPlay(letGoSun(play), 0, true);
    expect(play.hand).toEqual({ x: 0, y: 0 });
    expect(starPlayOffsets(play).sun).toEqual({ x: 0, y: 0 });
    expect(starPlayAtRest(play)).toBe(true);
  });

  it('keeps a held band as pulled and drops it at once when let go', () => {
    let play = stepStarPlay(pullPlanet(grabPlanet(fresh(), 'inner'), 40, 0), 0, true);
    expect(planetOffset(play, 'inner').x).toBeCloseTo(40);
    play = stepStarPlay(letGoPlanet(play), 0, true);
    expect(play.bands.size).toBe(0);
    expect(starPlayOffsets(play).planets.size).toBe(0);
    expect(starPlayAtRest(play)).toBe(true);
  });

  it('ignores the length of the frame', () => {
    const start = moveSun(grabSun(fresh()), 70, 0);
    expect(stepStarPlay(start, 5, true)).toEqual(stepStarPlay(start, 0, true));
  });
});
