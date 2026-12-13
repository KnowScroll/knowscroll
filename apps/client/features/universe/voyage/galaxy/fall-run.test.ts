import { planFlight, type FlightPlan } from '../flight';
import {
  canAbort,
  DIVE_SECONDS,
  diveDistance,
  EDGE_SECONDS,
  FLIGHT_IN_SLOWDOWN,
  fallCamera,
  fallTurn,
  HEART,
  insideSecondsAt,
  JET_SECONDS,
  leaveFall,
  momentAt,
  planFallIn,
  planFallOut,
  PLUNGE_SECONDS,
  PULL_SECONDS,
  runAt,
  SETTLED_SECONDS,
  skipFall,
  startFall,
} from './fall-run';
import { galaxyDistances, SCALE_A, type GalaxyPlaces, type GalaxyTarget } from './galaxy-stops';

const SIZE = { width: 390, height: 844 };
const DISTANCES = galaxyDistances(SCALE_A, SIZE);
const GALAXY: GalaxyTarget = { stop: 'galaxy', star: null };
const PLACES: GalaxyPlaces = { cluster: [0, 0, 0], galaxy: [3, 0, 4], stars: [[3, 0, 5]], planets: [[[3, 0, 5.2]]] };
const HOLE = { centre: PLACES.galaxy, distance: DISTANCES.heart };
const CHAINS = {
  from: [{ distance: DISTANCES.galaxy, point: PLACES.galaxy }],
  to: [{ distance: DISTANCES.heart, point: PLACES.galaxy }],
};

/** A flight in of exactly 4 seconds, from the galaxy stop to the hole stop. */
const PLAN: FlightPlan = {
  ...planFlight({
    fromDistance: DISTANCES.galaxy,
    toDistance: DISTANCES.heart,
    peakDistance: null,
    launchFocus: PLACES.galaxy,
    fromChain: CHAINS.from,
    toChain: CHAINS.to,
    touchesGround: false,
  }),
  seconds: 4,
};
const RUN = startFall(GALAXY, 10, PLAN, false);

describe('the fall as a timeline', () => {
  it('goes through the flight in, the edge, the pull, the dive and the plunge, and is then inside', () => {
    const at = (seconds: number) => momentAt(RUN, 10 + seconds);
    expect(at(0).step).toBe('in');
    expect(at(3.99).step).toBe('in');
    expect(at(4).step).toBe('edge');
    expect(at(4 + EDGE_SECONDS).step).toBe('pull');
    expect(at(4 + EDGE_SECONDS + PULL_SECONDS).step).toBe('dive');
    expect(at(4 + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS).step).toBe('plunge');
    expect(at(4 + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS + PLUNGE_SECONDS).step).toBe('inside');
  });

  it('says how far through a step it is, and how long it has been inside', () => {
    expect(momentAt(RUN, 12)).toEqual({ step: 'in', seconds: 2, q: 0.5 });
    expect(momentAt(RUN, 10 + 4 + 1)).toMatchObject({ step: 'edge', seconds: 1, q: 0.5 });
    const inside = momentAt(RUN, 10 + 4 + 6.5 + 3);
    expect(inside.step).toBe('inside');
    expect(inside.seconds).toBeCloseTo(3);
  });

  it('counts the inside from the plunge, as the prototype does: -1.7 as it begins, 0 as you come through', () => {
    const plungeStart = 10 + 4 + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS;
    expect(insideSecondsAt(RUN, plungeStart)).toBeCloseTo(-PLUNGE_SECONDS);
    expect(insideSecondsAt(RUN, plungeStart + PLUNGE_SECONDS)).toBeCloseTo(0);
    expect(insideSecondsAt(RUN, plungeStart + PLUNGE_SECONDS + 2)).toBeCloseTo(2);
  });

  it('takes about ten seconds from the flight in to the first view of the field', () => {
    const total = momentAt(RUN, 10 + 4 + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS + PLUNGE_SECONDS + 0.001);
    expect(total.step).toBe('inside');
    expect(4 + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS + PLUNGE_SECONDS).toBeCloseTo(10.5);
  });

  it('starts at the edge when the camera was already at the hole stop', () => {
    const near = startFall(HEART, 10, null, false);
    expect(momentAt(near, 10).step).toBe('edge');
  });

  it('is at the start before it begins', () => {
    expect(momentAt(RUN, 5)).toMatchObject({ step: 'in', seconds: 0 });
  });
});

describe('a tap', () => {
  it('goes ahead to the next step, from any of the steps before inside', () => {
    expect(momentAt(skipFall(RUN, 11), 11).step).toBe('edge');
    const atEdge = skipFall(RUN, 11);
    const atPull = momentAt(skipFall(atEdge, 11.5), 11.5);
    expect(atPull.step).toBe('pull');
    expect(atPull.seconds).toBeCloseTo(0);
    const atPlunge = runAt('plunge', 0.4, 20, GALAXY, PLAN, false, GALAXY);
    const atInside = momentAt(skipFall(atPlunge, 20), 20);
    expect(atInside.step).toBe('inside');
    expect(atInside.seconds).toBeCloseTo(0);
  });

  it('does nothing inside', () => {
    const inside = runAt('inside', 0.5, 20, GALAXY, PLAN, false, GALAXY);
    expect(skipFall(inside, 20)).toBe(inside);
  });

  it('ends the jet', () => {
    const jetting = leaveFall(runAt('inside', 0.9, 20, GALAXY, PLAN, false, GALAXY), 20, GALAXY);
    expect(momentAt(jetting, 20.2).step).toBe('jet');
    expect(momentAt(skipFall(jetting, 20.2), 20.2).step).toBe('out');
  });
});

describe('leaving', () => {
  const inside = runAt('inside', 0.9, 20, GALAXY, PLAN, false, GALAXY);

  it('is a jet of 1.5 seconds, then the flight out', () => {
    const star: GalaxyTarget = { stop: 'star', star: 2 };
    const leaving = leaveFall(inside, 20, star);
    expect(leaving.leave).toEqual({ startedAt: 20, to: star });
    expect(momentAt(leaving, 20.75)).toEqual({ step: 'jet', seconds: 0.75, q: 0.5 });
    expect(momentAt(leaving, 20 + JET_SECONDS)).toMatchObject({ step: 'out' });
  });

  it('is only possible from inside', () => {
    expect(leaveFall(RUN, 11, GALAXY)).toBe(RUN);
  });

  it('is a cut under reduced motion: no jet', () => {
    const reduced = startFall(GALAXY, 10, null, true);
    expect(momentAt(reduced, 10)).toMatchObject({ step: 'inside', seconds: SETTLED_SECONDS });
    const leaving = leaveFall(reduced, 12, GALAXY);
    expect(momentAt(leaving, 12).step).toBe('out');
  });
});

describe('Back', () => {
  it('goes back before the plunge, and not from it', () => {
    expect(['in', 'edge', 'pull', 'dive'].every((step) => canAbort(step as 'in'))).toBe(true);
    expect(['plunge', 'inside', 'jet', 'out'].some((step) => canAbort(step as 'in'))).toBe(false);
  });
});

describe('a still of one step', () => {
  it('is at that step, that far through, at that time', () => {
    for (const [step, progress] of [
      ['in', 0.25],
      ['edge', 0.5],
      ['pull', 0.9],
      ['dive', 0.1],
      ['plunge', 0.6],
    ] as const) {
      const moment = momentAt(runAt(step, progress, 30, GALAXY, PLAN, false, GALAXY), 30);
      expect(moment.step).toBe(step);
      expect(moment.q).toBeCloseTo(progress);
    }
  });

  it('inside is that far through ten seconds, and the jet that far through itself', () => {
    expect(momentAt(runAt('inside', 0.5, 30, GALAXY, PLAN, false, GALAXY), 30).seconds).toBeCloseTo(5);
    const jet = momentAt(runAt('jet', 0.4, 30, GALAXY, PLAN, false, GALAXY), 30);
    expect(jet.step).toBe('jet');
    expect(jet.q).toBeCloseTo(0.4);
  });
});

describe('the camera', () => {
  it('flies in along the plan, holds at the hole stop for the edge and the pull, dives, and stays at the bottom of the dive', () => {
    const camera = (seconds: number) => {
      const moment = momentAt(RUN, 10 + seconds);
      return fallCamera(RUN, moment, HOLE, CHAINS);
    };
    expect(camera(0).distance).toBeCloseTo(DISTANCES.galaxy);
    expect(camera(0).flying).toBe(true);
    expect(camera(3.99).distance).toBeCloseTo(DISTANCES.heart, 0);
    expect(camera(5).distance).toBe(DISTANCES.heart);
    expect(camera(5).focus).toEqual(PLACES.galaxy);
    const diveStart = 4 + EDGE_SECONDS + PULL_SECONDS;
    expect(camera(diveStart).distance).toBeCloseTo(DISTANCES.heart);
    expect(camera(diveStart + DIVE_SECONDS).distance).toBeCloseTo(DISTANCES.heart * Math.exp(-2.1), 6);
    expect(camera(diveStart + DIVE_SECONDS + 5).distance).toBeCloseTo(DISTANCES.heart * Math.exp(-2.1), 6);
  });

  it('dives to e to the minus 2.1 of the hole stop, eased at both ends', () => {
    expect(diveDistance(100, 0)).toBe(100);
    expect(diveDistance(100, 1)).toBeCloseTo(12.246, 2);
    expect(diveDistance(100, 0.5)).toBeCloseTo(100 * Math.exp(-1.05), 6);
  });
});

describe('the turn of the galaxy', () => {
  it('gathers as the square of the flight in, up to 5 rad/s at the arrival', () => {
    expect(fallTurn(RUN, 10)).toBe(0);
    // 5 * 4^3 / (3 * 16) = 6.67 at the arrival; a half way is an eighth of that.
    expect(fallTurn(RUN, 14)).toBeCloseTo((5 * 4) / 3, 6);
    expect(fallTurn(RUN, 12)).toBeCloseTo((5 * 4) / 3 / 8, 6);
  });

  it('is 1.4 rad/s through the edge, the pull and the dive, and then stops', () => {
    expect(fallTurn(RUN, 15) - fallTurn(RUN, 14)).toBeCloseTo(1.4);
    const end = fallTurn(RUN, 10 + 4 + EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS);
    expect(fallTurn(RUN, 10 + 30)).toBeCloseTo(end);
    expect(end).toBeCloseTo((5 * 4) / 3 + 1.4 * 4.8);
  });

  it('is none under reduced motion', () => {
    expect(fallTurn(startFall(GALAXY, 10, null, true), 30)).toBe(0);
  });
});

describe('the flights in and out', () => {
  const now = { t: 4, focus: PLACES.galaxy, distance: DISTANCES.galaxy };

  it('takes 1.6 times an ordinary flight to the hole stop', () => {
    const usual = planFallIn(GALAXY, now, PLACES, DISTANCES, false)!;
    const ordinary = planFlight({
      fromDistance: DISTANCES.galaxy,
      toDistance: DISTANCES.heart,
      peakDistance: null,
      launchFocus: PLACES.galaxy,
      fromChain: [{ distance: DISTANCES.galaxy, point: PLACES.galaxy }],
      toChain: [
        { distance: DISTANCES.heart, point: PLACES.galaxy },
        { distance: DISTANCES.galaxy, point: PLACES.galaxy },
      ],
      touchesGround: false,
    });
    expect(usual.seconds).toBeCloseTo(ordinary.seconds * FLIGHT_IN_SLOWDOWN, 6);
    // The prototype's 3.81 seconds from the galaxy stop (derived, 390 points wide).
    expect(usual.seconds).toBeGreaterThan(3.5);
    expect(usual.seconds).toBeLessThan(4.1);
  });

  it('is shorter once the galaxy has been seen (0.55)', () => {
    const first = planFallIn(GALAXY, now, PLACES, DISTANCES, false)!;
    const again = planFallIn(GALAXY, now, PLACES, DISTANCES, true)!;
    expect(again.seconds).toBeCloseTo(first.seconds * 0.55, 6);
  });

  it('is none from the hole stop: the fall starts at the edge', () => {
    expect(planFallIn(HEART, { ...now, distance: DISTANCES.heart }, PLACES, DISTANCES, false)).toBeNull();
  });

  it('flies out from the bottom of the dive to the galaxy stop, quickly, over a long release', () => {
    const out = planFallOut(GALAXY, HOLE, 50, PLACES, DISTANCES);
    expect(out.fromDistance).toBeCloseTo(DISTANCES.heart * Math.exp(-2.1));
    expect(out.toDistance).toBe(DISTANCES.galaxy);
    expect(out.curve).toBe('release');
    // The prototype's 1.73 seconds from 341 units, at the seen length.
    expect(out.seconds).toBeGreaterThan(1.4);
    expect(out.seconds).toBeLessThan(2.1);
  });

  it('climbs to the galaxy stop and falls to a star', () => {
    const out = planFallOut({ stop: 'star', star: 0 }, HOLE, 50, PLACES, DISTANCES);
    expect(out.hump).toBeGreaterThan(0);
  });
});
