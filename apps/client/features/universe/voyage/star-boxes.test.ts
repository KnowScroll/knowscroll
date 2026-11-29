import type { Vec3 } from '../space/camera-rig';
import type { BuiltSpace } from '../space/scene/build-scene';
import type { StarBoxFrame } from '../space/scene/sky-boxes';
import { STAR_BOX_VERTEX } from '../space/scene/shaders';
import { BOX_COUNT, boxSide } from '../space/scene/star-box-layout';
import {
  boxWeight,
  boxWeights,
  createStarBoxes,
  followVelocity,
  MOCK_STAR_STOP,
  MOCK_UNITS_PER_SCENE_UNIT,
  SCENE_STAR_STOP,
  starAlpha,
  starSize,
  STREAK_MAX,
  STREAK_MIN,
  STREAK_SECONDS,
  STREAK_SPEED,
  streakOf,
  wrapInBox,
  type StarBoxesInput,
} from './star-boxes';

/** The prototype's galaxy stop is far off the product's ladder; the weights' dimming is measured from a given one. */
const FAR = 1_000_000;

describe('the boxes the camera draws', () => {
  it('has five boxes of side 2,400 · 6^j', () => {
    expect(Array.from({ length: BOX_COUNT }, (_, index) => boxSide(index))).toEqual([
      2400, 14400, 86400, 518400, 3110400,
    ]);
  });

  it('draws only the nearest box, in full, from anywhere nearer than a third of its side', () => {
    expect(boxWeights(10, FAR)).toEqual([1, 0, 0, 0, 0]);
    // The star stop of the prototype (392 units): the nearest box alone, as the prototype's.
    expect(boxWeights(MOCK_STAR_STOP, FAR)).toEqual([1, 0, 0, 0, 0]);
  });

  it('falls off by the logarithm of distance in boxes, base 6, and is full where the side is three times the distance', () => {
    // 3D = side of box 1.
    expect(boxWeight(1, 4800, FAR)).toBeCloseTo(1, 9);
    // Half a box either way is half: 3D = L · 6^(0.5).
    expect(boxWeight(1, (14400 * Math.sqrt(6)) / 3, FAR)).toBeCloseTo(0.5, 9);
    expect(boxWeight(1, 14400 / Math.sqrt(6) / 3, FAR)).toBeCloseTo(0.5, 9);
    // Two neighbouring boxes together at a distance between them.
    const between = 3600;
    expect(boxWeight(0, between, FAR) + boxWeight(1, between, FAR)).toBeCloseTo(1, 9);
  });

  it('skips a box under 0.03, so about two boxes are live at most', () => {
    for (const distance of [5, 392, 1208, 4800, 28800, 200_000, 1_000_000]) {
      const weights = boxWeights(distance, FAR);
      expect(weights.filter((weight) => weight > 0).length).toBeLessThanOrEqual(2);
      for (const weight of weights) expect(weight === 0 || weight >= 0.03).toBe(true);
    }
    // 3D = 2400 · 6^1.97: just under the skip.
    expect(boxWeight(0, (2400 * 6 ** 0.98) / 3, FAR)).toBe(0);
  });

  it('dims every box toward 0.45 as the camera goes out past the universe stop', () => {
    const group = 1000;
    expect(boxWeight(0, 100, group)).toBeCloseTo(1, 9);
    // At the stop: smoothstep((1 - 0.4) / (2.5 - 0.4)) of the way.
    const t = 0.6 / 2.1;
    const dimmed = 1 - (1 - 0.45) * (t * t * (3 - 2 * t));
    const own = 1 - Math.abs(Math.log(3000 / 2400) / Math.log(6));
    expect(boxWeight(0, 1000, group)).toBeCloseTo(own * dimmed, 9);
    // Well past it, every box has 0.45 of its weight: 3D = 2 · 2400 is 0.61 of a box off.
    expect(boxWeight(0, 2800, group)).toBeCloseTo(0.45 * (1 - Math.abs(Math.log(8400 / 2400) / Math.log(6))), 9);
    expect(boxWeight(2, 28800, 10)).toBeCloseTo(0.45, 9);
  });
});

describe('a star in its box', () => {
  const side = 2400;
  /** A camera's forward vector that looks down at `degrees` from the plane, turned `turn` radians round the vertical. */
  const looking = (degrees: number, turn: number): Vec3 => {
    const down = (degrees * Math.PI) / 180;
    return [-Math.sin(turn) * Math.cos(down), -Math.sin(down), -Math.cos(turn) * Math.cos(down)];
  };
  const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  /** The depth of a star along the view: how far `rel` is ahead of the camera. */
  const depthOf = (rel: Vec3, forward: Vec3) => rel[0] * forward[0] + rel[1] * forward[1] + rel[2] * forward[2];
  /** A fixed handful of stars, spread through a box. */
  const STARS: Vec3[] = Array.from({ length: 300 }, (_, index): Vec3 => [
    (index * 7919) % side,
    (index * 104729) % side,
    (index * 1299709) % side,
  ]);

  it('wraps as the prototype does when the camera looks along an axis: across the view round zero, ahead into (0, side]', () => {
    const forward: Vec3 = [0, 0, -1];
    const camera: Vec3 = [137, -2000, 5000];
    for (const star of STARS) {
      const { rel } = wrapInBox(minus(star, camera), forward, side);
      const mock = (value: number) => ((((value + side / 2) % side) + side) % side) - side / 2;
      expect(rel[0]).toBeCloseTo(mock(star[0] - camera[0]), 6);
      expect(rel[1]).toBeCloseTo(mock(star[1] - camera[1]), 6);
      const depth = depthOf(rel, forward);
      expect(depth).toBeGreaterThan(0);
      expect(depth).toBeLessThanOrEqual(side + 1e-6);
    }
    // A star just ahead is 100 ahead; one 100 behind comes in from the far end.
    expect(depthOf(wrapInBox([0, 0, -100], forward, side).rel, forward)).toBeCloseTo(100, 9);
    expect(depthOf(wrapInBox([0, 0, 100], forward, side).rel, forward)).toBeCloseTo(2300, 9);
  });

  it('keeps the camera inside its cube, a half side behind its middle, whichever way it looks', () => {
    for (const forward of [looking(30, 0), looking(18, 0.9), looking(89, 2), [0.577, 0.577, 0.577] as Vec3]) {
      for (const star of STARS) {
        const { inside } = wrapInBox(minus(star, [10, 20, 30]), forward, side);
        for (const value of inside) {
          expect(value).toBeGreaterThanOrEqual(-side / 2);
          expect(value).toBeLessThan(side / 2);
        }
      }
    }
  });

  it('is periodic: a camera moved a whole side along a lattice axis sees the same sky', () => {
    const forward = looking(30, 0.4);
    const camera: Vec3 = [300, 150, -700];
    for (const star of STARS) {
      const here = wrapInBox(minus(star, camera), forward, side);
      for (const shift of [
        [side, 0, 0],
        [0, -side, 0],
        [0, 0, 3 * side],
        [side, side, -side],
      ] as const) {
        const there = wrapInBox(
          minus(star, [camera[0] + shift[0], camera[1] + shift[1], camera[2] + shift[2]]),
          forward,
          side,
        );
        for (let axis = 0; axis < 3; axis += 1) expect(there.rel[axis]).toBeCloseTo(here.rel[axis]!, 6);
      }
    }
  });

  it('holds the sky still as the camera turns: a star is the same real place, whichever way it looks, except at the faces where it wraps', () => {
    const camera: Vec3 = [12_345, -6_789, 4_321];
    let kept = 0;
    let moved = 0;
    for (const star of STARS) {
      const first = wrapInBox(minus(star, camera), looking(30, 0), side);
      for (const turn of [0.1, 0.35, 0.8, 1.4]) {
        const next = wrapInBox(minus(star, camera), looking(30, turn), side);
        const same = [0, 1, 2].every((axis) => Math.abs(next.rel[axis]! - first.rel[axis]!) < 1e-6);
        if (same) kept += 1;
        else {
          // It changed to another copy of itself, a whole number of sides away, and only a star near a face does.
          moved += 1;
          for (let axis = 0; axis < 3; axis += 1) {
            const sides = (next.rel[axis]! - first.rel[axis]!) / side;
            expect(Math.abs(sides - Math.round(sides))).toBeLessThan(1e-6);
          }
          const nearest = Math.max(...next.inside.map(Math.abs), ...first.inside.map(Math.abs));
          expect(nearest).toBeGreaterThan(0.25 * side);
        }
      }
    }
    expect(kept).toBeGreaterThan(moved);
  });

  it('slides near stars past faster than far ones when the camera leans', () => {
    const forward: Vec3 = [0, 0, -1];
    const F = 1225;
    // Two stars the same distance off to the side, one a fifth of a box ahead and one two thirds of the way.
    const near: Vec3 = [100, 0, -0.2 * side];
    const far: Vec3 = [100, 0, -0.66 * side];
    const onScreen = (star: Vec3, lean: number) => {
      const { rel } = wrapInBox(minus(star, [lean, 0, 0]), forward, side);
      return streakOf({ dx: rel[0], dy: rel[1], dz: depthOf(rel, forward) }, [0, 0, 0], F).head[0];
    };
    const slideNear = onScreen(near, 0) - onScreen(near, 10);
    const slideFar = onScreen(far, 0) - onScreen(far, 10);
    expect(slideNear).toBeCloseTo((10 * F) / (0.2 * side), 6);
    expect(slideFar).toBeCloseTo((10 * F) / (0.66 * side), 6);
    expect(slideNear / slideFar).toBeCloseTo(3.3, 6);
  });

  it('fades in at 1.5 to 10 % of the box, out over the last quarter, and out toward the faces of its cube', () => {
    const middle: Vec3 = [0, 0, 0];
    const at = (dz: number, inside: Vec3 = middle) => starAlpha(side, { dz, inside }, 1);
    expect(at(0.015 * side)).toBe(0);
    expect(at(0.1 * side)).toBeCloseTo(0.9, 9);
    expect(at(0.5 * side)).toBeCloseTo(0.9, 9);
    expect(at(0.72 * side)).toBeCloseTo(0.9, 9);
    expect(at(side)).toBe(0);
    expect(at(1.2 * side)).toBe(0);
    expect(at(0.86 * side)).toBeCloseTo(0.45, 2);
    for (const axis of [0, 1, 2]) {
      const edge: [number, number, number] = [0, 0, 0];
      edge[axis] = 0.5 * side;
      expect(at(0.5 * side, edge)).toBe(0);
      edge[axis] = -0.2 * side;
      expect(at(0.5 * side, edge)).toBeCloseTo(0.9, 9);
    }
    expect(starAlpha(side, { dz: 0.5 * side, inside: middle }, 0.5)).toBeCloseTo(0.45, 9);
  });

  it('grows as it comes near, from 0.6 to 1.7 times its own size', () => {
    const side = 2400;
    expect(starSize(side, side, 1)).toBeCloseTo(0.655, 9);
    expect(starSize(side, 10 * side, 1)).toBeCloseTo(0.6, 9);
    expect(starSize(side, 1, 1)).toBeCloseTo(1.7, 9);
    expect(starSize(side, 0.3 * side, 1)).toBeCloseTo(0.55 + 0.105 / 0.3, 9);
    expect(starSize(side, 36, 2)).toBeCloseTo(3.4, 9);
  });
});

describe('a streak', () => {
  const F = 1225;
  const star = { dx: 100, dy: 0, dz: 500 };

  it('is a dot at rest and while the camera is slow', () => {
    expect(streakOf(star, [0, 0, 0], F)).toEqual({ head: [245, 0], tail: [245, 0], length: 0 });
    // 1 unit a second across for 0.05 s: 0.12 points, under the 1.6 kept.
    expect(streakOf(star, [1, 0, 0], F).length).toBe(0);
  });

  it('trails back to where the star was 0.05 s ago, at the camera velocity', () => {
    const streak = streakOf(star, [1000, 0, 0], F);
    expect(streak.head[0]).toBeCloseTo(245, 9);
    // The camera moved +x, so the star was 50 units farther +x: (100 + 50) · 1225 / 500.
    expect(streak.tail[0]).toBeCloseTo(367.5, 9);
    expect(streak.length).toBeCloseTo(122.5, 9);
    // Flying forward (z toward the viewer is negative) it was 50 units farther ahead.
    const ahead = streakOf(star, [0, 0, -1000], F);
    expect(ahead.tail[0]).toBeCloseTo((100 * F) / 550, 9);
    expect(ahead.length).toBeGreaterThan(1.6);
    expect(ahead.tail[0]).toBeLessThan(ahead.head[0]);
  });

  it('is kept between 1.6 and 400 points long, else the star is a dot', () => {
    expect(STREAK_MIN).toBe(1.6);
    expect(STREAK_MAX).toBe(400);
    expect(streakOf(star, [10_000, 0, 0], F).length).toBe(0);
    expect(streakOf(star, [60, 0, 0], F).length).toBeCloseTo(7.35, 9);
    expect(streakOf(star, [10, 0, 0], F).length).toBe(0);
  });

  it('keeps its depth for a place nearer than a unit a moment ago', () => {
    const near = { dx: 100, dy: 0, dz: 5 };
    // Moving backward fast: 5 - 1000 · 0.05 < 1, so the scale stays the head's.
    const streak = streakOf(near, [0, 0, 1000], F);
    expect(streak.tail[0]).toBeCloseTo(streak.head[0], 9);
    const sideways = streakOf(near, [0, 0, 1000], F, 0);
    expect(sideways.length).toBe(0);
    const keeps = streakOf({ ...near, dx: 0 }, [-20, 0, 1000], F);
    expect(keeps.tail[0]).toBeCloseTo(((0 - 20 * STREAK_SECONDS) * F) / 5, 9);
  });

  it('is mirrored by the shader, which holds the same limits and the same wrap', () => {
    expect(STAR_BOX_VERTEX).toContain(`reach > ${STREAK_MIN.toFixed(1)} && reach < ${STREAK_MAX.toFixed(1)}`);
    expect(STAR_BOX_VERTEX).toContain('mod(aStar - uCam - fwd * (.5 * L) + .5 * L, L) - .5 * L');
    expect(STAR_BOX_VERTEX).toContain('smoothstep(.4 * L, .5 * L, abs(inside))');
    expect(STAR_BOX_VERTEX).toContain('clamp(.55 + .105 * L / dz, .6, 1.7)');
    expect(STAR_BOX_VERTEX).toContain('smoothstep(.015 * L, .1 * L, dz) * (1.0 - smoothstep(.72 * L, L, dz))');
  });
});

describe('the camera velocity', () => {
  it('follows what is measured by 0.4 a frame at 60 a second, however long the frame', () => {
    expect(followVelocity([0, 0, 0], [100, 0, 0], 1 / 60)[0]).toBeCloseTo(40, 9);
    // Two frames of 1/60 are one frame of 1/30.
    const twice = followVelocity(followVelocity([0, 0, 0], [100, 0, 0], 1 / 60), [100, 0, 0], 1 / 60);
    expect(followVelocity([0, 0, 0], [100, 0, 0], 1 / 30)[0]).toBeCloseTo(twice[0], 9);
    expect(followVelocity([5, 6, 7], [100, 0, 0], 0)).toEqual([5, 6, 7]);
  });
});

describe('the driver of the stars', () => {
  const UNIVERSE = { kind: 'universe', center: { x: 0, z: 0 }, halfWidth: 16, halfDepth: 12 } as const;
  const size = { width: 390, height: 844 };
  const frames: StarBoxFrame[] = [];
  const spaceOf = (): BuiltSpace =>
    ({ driveStars: (frame: StarBoxFrame) => frames.push(frame) }) as unknown as BuiltSpace;
  const input = (camera: Vec3, extra: Partial<StarBoxesInput> = {}): StarBoxesInput => ({
    camera,
    focus: [0, 0, 0],
    distance: SCENE_STAR_STOP,
    flying: false,
    dt: 1 / 30,
    size,
    reducedMotion: false,
    universe: UNIVERSE,
    ...extra,
  });
  beforeEach(() => {
    frames.length = 0;
  });
  const last = () => frames[frames.length - 1]!;
  const speedOf = (frame: StarBoxFrame) => Math.hypot(...frame.velocity);

  it('maps the product star stop onto the prototype one', () => {
    expect(MOCK_UNITS_PER_SCENE_UNIT).toBeCloseTo(392 / 25.6, 9);
    const driver = createStarBoxes();
    driver.drive(spaceOf(), input([0, 10, 20]));
    expect(last().weights).toEqual([1, 0, 0, 0, 0]);
    expect(last().sceneUnits).toBeCloseTo(1 / MOCK_UNITS_PER_SCENE_UNIT, 12);
    expect(last().view).toBe(size);
  });

  it('stays still, with no streak, at rest, and wraps whatever the camera does under reduced motion', () => {
    const driver = createStarBoxes();
    const space = spaceOf();
    for (let step = 0; step < 6; step += 1) driver.drive(space, input([0, 10, 20]));
    expect(speedOf(last())).toBe(0);
    expect(last().trail).toBe(0);
    for (let step = 0; step < 12; step += 1)
      driver.drive(space, input([step * 3, 10, 20], { flying: true, reducedMotion: true }));
    expect(speedOf(last())).toBe(0);
    expect(last().trail).toBe(0);
    expect(last().weights[0]).toBeGreaterThan(0);
  });

  it('streaks once the camera passes 30 mock units a second, in a flight', () => {
    const driver = createStarBoxes();
    const space = spaceOf();
    driver.drive(space, input([0, 10, 20], { flying: true }));
    expect(speedOf(last())).toBe(0);
    for (let step = 1; step <= 10; step += 1) driver.drive(space, input([step * 3, 10, 20], { flying: true }));
    // 3 scene units a frame at 30 a second: 90 scene units, about 1,380 mock units, a second.
    expect(speedOf(last())).toBeGreaterThan(STREAK_SPEED);
    expect(speedOf(last())).toBeLessThan(90 * MOCK_UNITS_PER_SCENE_UNIT + 1);
    expect(last().trail).toBe(STREAK_SECONDS);
    expect(last().velocity[0]).toBeGreaterThan(0);
    expect(last().velocity[1]).toBe(0);
    // A quick drag is the same: the camera moves of itself, at rest on a stop.
    const dragged = createStarBoxes();
    dragged.drive(space, input([0, 10, 20]));
    for (let step = 1; step <= 10; step += 1) dragged.drive(space, input([step * 0.5, 10, 20]));
    expect(last().trail).toBe(STREAK_SECONDS);
    // Then it settles and the streaks go.
    for (let step = 0; step < 40; step += 1) dragged.drive(space, input([5, 10, 20]));
    expect(last().trail).toBe(0);
  });

  it('does not streak when the camera is carried round by what it follows (a planet at its stop), but the stars ride with it', () => {
    const driver = createStarBoxes();
    const space = spaceOf();
    driver.drive(space, input([0, 10, 20], { focus: [0, 0, 0] }));
    const first = last().origin;
    for (let step = 1; step <= 20; step += 1)
      driver.drive(space, input([step * 0.5, 10, 20], { focus: [step * 0.5, 0, 0] }));
    expect(speedOf(last())).toBe(0);
    expect(last().trail).toBe(0);
    expect(last().origin[0]).toBeCloseTo(first[0], 6);
    // The same motion in a flight is a flight's.
    const flying = createStarBoxes();
    flying.drive(space, input([0, 10, 20], { flying: true }));
    for (let step = 1; step <= 20; step += 1)
      flying.drive(space, input([step * 0.5, 10, 20], { focus: [step * 0.5, 0, 0], flying: true }));
    expect(last().trail).toBe(STREAK_SECONDS);
  });

  it('measures the dimming from the whole universe stop of the view, and starts afresh for a new scene', () => {
    const driver = createStarBoxes();
    const space = spaceOf();
    driver.drive(space, input([0, 10, 20], { distance: 78.86 }));
    const atUniverse = last().weights;
    expect(atUniverse[0]! + atUniverse[1]!).toBeGreaterThan(0.8);
    expect(atUniverse[0]).toBeGreaterThan(atUniverse[1]!);
    expect(atUniverse.filter((weight) => weight > 0).length).toBe(2);
    // Three times the stop: the outer stop, every box dimmed to under half.
    driver.drive(space, input([0, 10, 20], { distance: 78.86 * 3.3 }));
    expect(Math.max(...last().weights)).toBeLessThan(0.5);
    // A scene it has not seen: no velocity from the old one's camera.
    driver.drive(space, input([0, 10, 20], { flying: true }));
    driver.drive(space, input([30, 10, 20], { flying: true }));
    expect(speedOf(last())).toBeGreaterThan(0);
    driver.drive(spaceOf(), input([500, 10, 20], { flying: true }));
    expect(speedOf(last())).toBe(0);
  });
});
