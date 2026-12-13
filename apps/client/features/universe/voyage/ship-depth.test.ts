import {
  APPROACH_STRETCH,
  DOLLY_SHARE,
  depthLook,
  depthOf,
  dollyOf,
  easeDolly,
  FAR_LIGHT,
  FAR_SCALE,
  flatLook,
  NEAR_SCALE,
  RECEDE_FULL_SPEED,
  RECEDE_SQUASH,
} from './ship-depth';

/** A ship that parks low: 420 points of room above it and 70 below, as on a 390 x 844 phone. */
const ROOM = { homeY: 570, up: 420, down: 70 };

describe('the ship’s depth from where it is on the screen', () => {
  it('is 0 at the parking spot, 1 at the top of its room (far) and -1 at the bottom (near), and held to those', () => {
    expect(depthOf(570, ROOM)).toBe(0);
    expect(depthOf(150, ROOM)).toBe(1);
    expect(depthOf(640, ROOM)).toBe(-1);
    expect(depthOf(0, ROOM)).toBe(1);
    expect(depthOf(2000, ROOM)).toBe(-1);
    expect(depthOf(360, ROOM)).toBeCloseTo(0.5);
    expect(depthOf(605, ROOM)).toBeCloseTo(-0.5);
  });

  it('reaches the full look at both edges of a room that is lopsided, each side measured on its own', () => {
    expect(depthLook(depthOf(150, ROOM), 0, flatLook()).scale).toBeCloseTo(FAR_SCALE);
    expect(depthLook(depthOf(640, ROOM), 0, flatLook()).scale).toBeCloseTo(NEAR_SCALE);
  });

  it('is 0 on a side of the room with no height', () => {
    expect(depthOf(50, { homeY: 100, up: 0, down: 40 })).toBe(0);
    expect(depthOf(150, { homeY: 100, up: 40, down: 0 })).toBe(0);
  });
});

describe('how the ship looks at a depth', () => {
  it('is the art itself at the parking spot, at rest', () => {
    expect(depthLook(0, 0, flatLook())).toEqual({ scale: 1, light: 1, squash: 1 });
  });

  it('is smaller and dimmer far off and larger toward you, and never brighter than the art', () => {
    const far = depthLook(1, 0, flatLook());
    const near = depthLook(-1, 0, flatLook());
    expect(far.scale).toBeCloseTo(FAR_SCALE);
    expect(far.light).toBeCloseTo(FAR_LIGHT);
    expect(near.scale).toBeCloseTo(NEAR_SCALE);
    expect(near.light).toBe(1);
    for (let depth = -1; depth <= 1; depth += 0.05) {
      const look = depthLook(depth, 0, flatLook());
      expect(look.light).toBeLessThanOrEqual(1);
      expect(look.scale).toBeGreaterThanOrEqual(FAR_SCALE - 1e-9);
      expect(look.scale).toBeLessThanOrEqual(NEAR_SCALE + 1e-9);
    }
  });

  it('changes smoothly: no step as the depth crosses the parking spot, and a monotone fall as it goes up', () => {
    let last = depthLook(-1, 0, flatLook()).scale;
    for (let depth = -0.95; depth <= 1; depth += 0.05) {
      const scale = depthLook(depth, 0, flatLook()).scale;
      expect(scale).toBeLessThanOrEqual(last + 1e-9);
      expect(last - scale).toBeLessThan(0.02);
      last = scale;
    }
  });

  it('foreshortens its length as it goes up the screen at speed, and stretches a little coming down', () => {
    expect(depthLook(0, -RECEDE_FULL_SPEED, flatLook()).squash).toBeCloseTo(1 - RECEDE_SQUASH);
    expect(depthLook(0, -RECEDE_FULL_SPEED * 3, flatLook()).squash).toBeCloseTo(1 - RECEDE_SQUASH);
    expect(depthLook(0, RECEDE_FULL_SPEED, flatLook()).squash).toBeCloseTo(1 + APPROACH_STRETCH);
    expect(depthLook(0, -RECEDE_FULL_SPEED / 2, flatLook()).squash).toBeCloseTo(1 - RECEDE_SQUASH / 2);
  });

  it('fills the object it is given and returns it, so a frame makes none', () => {
    const into = flatLook();
    expect(depthLook(0.3, -40, into)).toBe(into);
    expect(into.scale).toBeLessThan(1);
  });
});

describe('the camera’s move with the ship’s depth', () => {
  it('is none at the parking spot, forward for a ship gone into the sky and back for one brought toward you', () => {
    expect(dollyOf(0)).toBe(1);
    expect(dollyOf(1)).toBeCloseTo(1 - DOLLY_SHARE);
    expect(dollyOf(-1)).toBeCloseTo(1 + DOLLY_SHARE);
  });

  it('is only a few per cent, so no body is moved far by it', () => {
    expect(DOLLY_SHARE).toBeLessThanOrEqual(0.05);
  });

  it('follows the depth by easing, the same at 30 and 60 frames a second, and never overshoots', () => {
    let slow = 1;
    for (let frame = 0; frame < 30; frame += 1) slow = easeDolly(slow, 1, 1 / 30);
    let quick = 1;
    for (let frame = 0; frame < 60; frame += 1) quick = easeDolly(quick, 1, 1 / 60);
    expect(Math.abs(slow - quick)).toBeLessThan(0.002);
    expect(slow).toBeGreaterThanOrEqual(dollyOf(1));
    expect(easeDolly(1, 1, 0)).toBe(1);
    expect(easeDolly(0.97, 0, 10)).toBeCloseTo(1);
  });

  it('never lets a number that is not a number into the camera', () => {
    expect(easeDolly(Number.NaN, 0.5, 1 / 30)).toBeGreaterThan(0.9);
    expect(Number.isFinite(easeDolly(Number.NaN, 0.5, 1 / 30))).toBe(true);
    expect(easeDolly(0.97, Number.NaN, 1 / 30)).toBeGreaterThan(0.97);
    expect(easeDolly(0.97, Number.NaN, 1 / 30)).toBeLessThanOrEqual(1);
    expect(easeDolly(0.97, 1, Number.NaN)).toBe(0.97);
    expect(easeDolly(Number.POSITIVE_INFINITY, 0, 1 / 30)).toBeLessThanOrEqual(1);
  });
});
