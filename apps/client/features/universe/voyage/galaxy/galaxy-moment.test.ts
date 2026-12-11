import { STAR_REACH } from '../groups/group-layout';
import { galaxyLook } from './galaxy-look';
import {
  CAPTION_HOLD,
  createMomentState,
  momentAt,
  momentSeconds,
  MOMENT_VERSIONS,
  planMoment,
  REACH_END,
  REDUCED_HOLD,
  type MomentInput,
  type MomentPlan,
  type MomentVersion,
} from './galaxy-moment';
import { galaxyShape, starSlot } from './galaxy-shape';
import { galaxyDistances, SCALE_A } from './galaxy-stops';

const SHAPE = galaxyShape('Machine learning', 0);
const SCENE_START = 4;

/** The star the sample galaxy was: planets on the first three bands of orbit, as the layout puts them. */
function inputOf(version: MomentVersion, count: number, reducedMotion = false): MomentInput {
  const orbits = [1.5, 2.15, 2.8];
  return {
    version,
    planets: Array.from({ length: count }, (_, ordinal) => ({
      radius: orbits[ordinal % 3]! + Math.floor(ordinal / 3) * 0.3,
      startAngle: 1.7 + ordinal * 2.1,
      speed: 0.1,
    })),
    slots: Array.from({ length: count }, (_, ordinal) => starSlot(ordinal, SHAPE)),
    radius: STAR_REACH,
    reducedMotion,
  };
}

const planOf = (version: MomentVersion, count = 4, reducedMotion = false): MomentPlan =>
  planMoment(inputOf(version, count, reducedMotion));

/** The state `seconds` into the moment, the scene being `SCENE_START` when it began. */
function at(plan: MomentPlan, seconds: number, scene = SCENE_START + seconds) {
  const out = createMomentState(plan.count);
  momentAt(plan, seconds, scene, out);
  return out;
}

/** A state with its numbers rounded, so two states are equal when they agree to the last digit that matters. */
const rounded = (state: unknown): unknown =>
  JSON.parse(
    JSON.stringify(state, (_key, value: unknown) =>
      typeof value === 'number' ? Math.round(value * 1e9) / 1e9 : value,
    ),
  );

describe.each(MOMENT_VERSIONS)('version %s of the moment a star becomes a galaxy', (version) => {
  it.each([3, 4, 6])('takes between 5 and 8 seconds with %i stars', (count) => {
    const { seconds } = planOf(version, count);
    expect(seconds).toBeGreaterThanOrEqual(5);
    expect(seconds).toBeLessThanOrEqual(8);
  });

  it('starts at the star: its sun whole, its planets on their orbits, nothing of the galaxy shown, the camera at the star stop', () => {
    const plan = planOf(version);
    const start = at(plan, 0);
    expect(start.stage).toBe('before');
    expect(start.done).toBe(false);
    expect(start.camera).toBe(0);
    expect(start.sun).toEqual({ body: 1, bloom: 1, glow: 1, haze: 1 });
    expect(start.look).toEqual({ haze: 0, points: 0, hole: 0, names: 0, dim: 0 });
    expect(start.lean).toBe(0);
    expect(start.gas.reach).toBe(0);
    expect(start.hole.alpha).toBe(0);
    start.stars.forEach((star, ordinal) => {
      const planet = plan.planets[ordinal]!;
      const angle = planet.startAngle + SCENE_START * planet.speed;
      expect(star.x).toBeCloseTo(planet.radius * Math.cos(angle), 9);
      expect(star.z).toBeCloseTo(planet.radius * Math.sin(angle), 9);
      expect(star.planet).toBe(1);
      expect(star.star).toBe(0);
      expect(star.flare).toBe(1);
    });
  });

  it('ends at the finished galaxy: every layer whole, every star on its arm, the sun and the planets gone', () => {
    const plan = planOf(version);
    const end = at(plan, plan.seconds);
    expect(end.stage).toBe('after');
    expect(end.done).toBe(true);
    expect(end.camera).toBeCloseTo(1, 9);
    expect(end.lean).toBe(1);
    expect(end.look).toEqual({ haze: 1, points: 1, hole: 1, names: 1, dim: 1 });
    expect(end.hole.size).toBeCloseTo(1, 9);
    expect(end.hole.alpha).toBe(1);
    expect(end.sun.body).toBeLessThan(0.001);
    expect(end.sun.bloom).toBeLessThan(0.001);
    expect(end.gas.hazeReach).toBe(1);
    expect(end.gas.reach).toBeGreaterThanOrEqual(REACH_END - 1e-9);
    expect(end.gas.unwind).toBe(0);
    expect(end.gas.front).toBe(0);
    end.stars.forEach((star, ordinal) => {
      const slot = plan.slots[ordinal]!;
      expect(star.x).toBeCloseTo(slot.x * STAR_REACH, 9);
      expect(star.z).toBeCloseTo(slot.z * STAR_REACH, 9);
      expect(star.y).toBeCloseTo(slot.y * STAR_REACH, 9);
      expect(star.planet).toBe(0);
      expect(star.star).toBe(1);
      expect(star.flare).toBeCloseTo(1, 9);
    });
  });

  it('leaves the galaxy exactly as the plain galaxy page draws it at its stop, so nothing pops when it ends', () => {
    const plan = planOf(version);
    const distances = galaxyDistances(SCALE_A, { width: 390, height: 844 });
    const input = { distance: distances.galaxy, galaxyPx: 170, holePx: 6.5, distances };
    expect(galaxyLook({ ...input, shares: at(plan, plan.seconds).look })).toEqual(galaxyLook(input));
  });

  it('holds back what the moment has not shown yet, and the cluster’s other stars stay whole until it steps them back', () => {
    const distances = galaxyDistances(SCALE_A, { width: 390, height: 844 });
    const input = { distance: distances.galaxy, galaxyPx: 170, holePx: 6.5, distances };
    const start = galaxyLook({ ...input, shares: at(planOf(version), 0).look });
    expect(start).toMatchObject({ haze: 0, points: 0, hole: 0, starNames: 0, heartName: 0, neighbours: 1 });
    const half = galaxyLook({ ...input, shares: { haze: 0.5, points: 0.5, hole: 0.5, names: 0.5, dim: 0.5 } });
    const whole = galaxyLook(input);
    expect(half.haze).toBeCloseTo(whole.haze * 0.5, 9);
    expect(half.hole).toBeCloseTo(whole.hole * 0.5, 9);
    expect(half.neighbours).toBeCloseTo((1 + whole.neighbours) / 2, 9);
  });

  it('goes through the named stages in order, and never back', () => {
    const plan = planOf(version);
    const order =
      version === 'a'
        ? ['before', 'ignite', 'collapse', 'form', 'settle', 'after']
        : ['before', 'collapse', 'ignite', 'form', 'settle', 'after'];
    let last = 0;
    const seen = new Set<string>();
    for (let step = 0; step <= 600; step += 1) {
      const stage = at(plan, (step / 600) * plan.seconds).stage;
      const index = order.indexOf(stage);
      expect(index).toBeGreaterThanOrEqual(last);
      last = index;
      seen.add(stage);
    }
    expect([...seen]).toEqual(order);
  });

  it('is done only when the galaxy is there, and a state past the end is the end', () => {
    const plan = planOf(version);
    expect(at(plan, plan.seconds - 0.05).done).toBe(false);
    expect(at(plan, plan.seconds).done).toBe(true);
    const later = at(plan, plan.seconds + 5);
    const end = at(plan, plan.seconds);
    expect(rounded({ ...later, seconds: 0, caption: 0 })).toEqual(rounded({ ...end, seconds: 0, caption: 0 }));
  });

  it('never moves a star or a layer in a jump: a thirtieth of a second changes nothing by more than a little', () => {
    const plan = planOf(version, 6);
    let previous = at(plan, 0);
    for (let frame = 1; frame <= plan.seconds * 30; frame += 1) {
      const now = at(plan, frame / 30);
      // A tenth of the galaxy's radius is the most a star may move in a frame, at the speed it winds out.
      now.stars.forEach((star, ordinal) => {
        const before = previous.stars[ordinal]!;
        expect(Math.hypot(star.x - before.x, star.z - before.z)).toBeLessThan(0.5);
      });
      expect(Math.abs(now.camera - previous.camera)).toBeLessThan(0.25);
      for (const key of ['haze', 'points', 'hole', 'names', 'dim'] as const)
        expect(Math.abs(now.look[key] - previous.look[key])).toBeLessThan(0.2);
      expect(Math.abs(now.hole.size - previous.hole.size)).toBeLessThan(0.3);
      expect(Math.abs(now.gas.reach - previous.gas.reach)).toBeLessThan(0.2);
      previous = now;
    }
  });

  it('says one sentence at a time: the star has outgrown one star, then it is a galaxy, and the second is kept after the end', () => {
    const plan = planOf(version);
    let sawFirst = false;
    let sawSecond = false;
    let order = 0;
    for (let frame = 0; frame <= (plan.seconds + CAPTION_HOLD + 1) * 30; frame += 1) {
      const { caption } = at(plan, frame / 30);
      expect(caption.opacity).toBeGreaterThanOrEqual(0);
      expect(caption.opacity).toBeLessThanOrEqual(1);
      if (caption.line === 0) continue;
      if (caption.line === 1) {
        sawFirst = true;
        expect(order).toBeLessThanOrEqual(1);
        order = 1;
      } else {
        sawSecond = true;
        order = 2;
      }
    }
    expect(sawFirst && sawSecond).toBe(true);
    expect(at(plan, plan.seconds).caption.line).toBe(2);
    expect(at(plan, plan.seconds + CAPTION_HOLD - 0.1).caption.opacity).toBe(1);
    expect(at(plan, plan.seconds + CAPTION_HOLD + 2).caption).toEqual({ line: 0, opacity: 0 });
  });

  it('fills the same state again and again and never makes another', () => {
    const plan = planOf(version);
    const out = createMomentState(plan.count);
    const stars = out.stars;
    const first = out.stars[0];
    for (let step = 0; step < 50; step += 1) expect(momentAt(plan, step / 7, SCENE_START + step / 7, out)).toBe(out);
    expect(out.stars).toBe(stars);
    expect(out.stars[0]).toBe(first);
  });

  it('is the same state however it is reached: a seek, a replay and a skip all call the same function', () => {
    const plan = planOf(version);
    const direct = at(plan, plan.seconds * 0.6);
    const replayed = createMomentState(plan.count);
    momentAt(plan, 1, SCENE_START + 1, replayed);
    momentAt(plan, plan.seconds * 0.6, SCENE_START + plan.seconds * 0.6, replayed);
    expect(replayed).toEqual(direct);
  });

  it('shows two stills under reduced motion, the star and then the galaxy, with nothing between them', () => {
    const plan = planOf(version, 4, true);
    expect(plan.seconds).toBe(REDUCED_HOLD);
    const before = at(plan, 0, SCENE_START);
    const during = at(plan, REDUCED_HOLD - 0.01, SCENE_START);
    const after = at(plan, REDUCED_HOLD, SCENE_START);
    expect(during).toEqual({ ...before, seconds: during.seconds });
    expect(before.stage).toBe('before');
    expect(before.done).toBe(false);
    expect(before.caption).toEqual({ line: 1, opacity: 1 });
    expect(before.look).toEqual({ haze: 0, points: 0, hole: 0, names: 0, dim: 0 });
    expect(after.stage).toBe('after');
    expect(after.done).toBe(true);
    expect(after.caption).toEqual({ line: 2, opacity: 1 });
    expect(after.look).toEqual({ haze: 1, points: 1, hole: 1, names: 1, dim: 1 });
    // The caption goes without fading, once the second still has been up as long as the first.
    expect(at(plan, REDUCED_HOLD + CAPTION_HOLD - 0.01).caption).toEqual({ line: 2, opacity: 1 });
    expect(at(plan, REDUCED_HOLD + CAPTION_HOLD).caption).toEqual({ line: 0, opacity: 0 });
  });
});

describe('the three versions are different moments', () => {
  const first = (version: MomentVersion, stage: string, count = 4): number => {
    const plan = planOf(version, count);
    for (let step = 0; step <= plan.seconds * 100; step += 1)
      if (at(plan, step / 100).stage === stage) return step / 100;
    return Infinity;
  };

  it('ignites the planets before the sun falls in version a, and the sun first in version b', () => {
    expect(first('a', 'ignite')).toBeLessThan(first('a', 'collapse'));
    expect(first('b', 'collapse')).toBeLessThan(first('b', 'ignite'));
  });

  it('ignites the planets in the order they formed in version a, and from the middle outward in version c', () => {
    // Six planets on three orbits twice: the third (2.8) is a later planet than the fourth (1.8).
    const swap = (version: MomentVersion, ordinal: number): number => {
      const plan = planOf(version, 6);
      for (let step = 0; step <= plan.seconds * 200; step += 1)
        if (at(plan, step / 200).stars[ordinal]!.star > 0.5) return step / 200;
      return Infinity;
    };
    for (let ordinal = 1; ordinal < 6; ordinal += 1) expect(swap('a', ordinal)).toBeGreaterThan(swap('a', ordinal - 1));
    expect(swap('c', 3)).toBeLessThan(swap('c', 2));
    expect(swap('c', 0)).toBeLessThan(swap('c', 1));
  });

  it('winds the planets out as planets in version b, which ignite only as they land', () => {
    const plan = planOf('b');
    const mid = at(plan, 3.6);
    mid.stars.forEach((star) => {
      expect(star.planet).toBe(1);
      expect(star.star).toBe(0);
    });
    const slot = plan.slotPolar[0]!;
    const moved = Math.hypot(mid.stars[0]!.x, mid.stars[0]!.z);
    expect(Math.abs(moved - slot.radius)).toBeLessThan(Math.abs(plan.planets[0]!.radius - slot.radius) + 0.01);
  });

  it('gathers and flashes once before anything else shows in version c', () => {
    const plan = planOf('c');
    expect(at(plan, 1.0).sun.body).toBeLessThan(0.7);
    expect(at(plan, 1.25).sun.bloom).toBeGreaterThan(3);
    expect(at(plan, 1.0).look.points).toBe(0);
    expect(at(plan, 1.0).stars.every((star) => star.star === 0)).toBe(true);
  });

  it('draws the camera in before it pulls back in versions b and c, and only back in version a', () => {
    for (const version of ['b', 'c'] as const) {
      const plan = planOf(version);
      const shares = Array.from({ length: 300 }, (_, step) => at(plan, (step / 300) * plan.seconds).camera);
      expect(Math.min(...shares)).toBeLessThan(-0.5);
    }
    const plan = planOf('a');
    const shares = Array.from({ length: 300 }, (_, step) => at(plan, (step / 300) * plan.seconds).camera);
    expect(Math.min(...shares)).toBeGreaterThanOrEqual(0);
  });

  it('keeps every star inside the galaxy’s reach all the way', () => {
    for (const version of MOMENT_VERSIONS) {
      const plan = planOf(version, 6);
      for (let step = 0; step <= 300; step += 1)
        for (const star of at(plan, (step / 300) * plan.seconds).stars)
          expect(Math.hypot(star.x, star.z)).toBeLessThan(STAR_REACH);
    }
  });
});

describe('skipping', () => {
  const plan = planOf('a');

  it('runs from when it began, never before', () => {
    expect(momentSeconds(plan, 4.5, 4, null)).toBe(0);
    expect(momentSeconds(plan, 4.5, 5.5, null)).toBeCloseTo(1, 9);
  });

  it('jumps to the end at once, keeps the last sentence for as long as it would have and then lets go of it', () => {
    expect(momentSeconds(plan, 4.5, 7, 7)).toBe(plan.seconds);
    expect(at(plan, momentSeconds(plan, 4.5, 7, 7)).done).toBe(true);
    expect(momentSeconds(plan, 4.5, 8, 7)).toBeCloseTo(plan.seconds + 1, 9);
    expect(at(plan, momentSeconds(plan, 4.5, 7 + CAPTION_HOLD + 3, 7)).caption.line).toBe(0);
  });

  it('is the end under reduced motion too: the second still', () => {
    const reduced = planOf('a', 4, true);
    expect(at(reduced, momentSeconds(reduced, 4, 5, 5)).done).toBe(true);
    expect(at(reduced, momentSeconds(reduced, 4, 5, 5)).caption).toEqual({ line: 2, opacity: 1 });
  });
});
