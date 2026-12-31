/**
 * The fall into a galaxy's black hole, as a pure timeline (#983; the prototype's `enterHole`, `drawEdge`, `drawInside`
 * and `leaveHole`, map sections 3.3 to 3.5). No clock, no GL and no screen: a run says when the fall began and how far
 * taps have jumped it, and every moment is a function of the scene's time.
 *
 * The steps, in order: the flight in (1.6 times as long as an ordinary flight to the same place), the edge (the ship
 * holds against the pull and shakes, 2.0 s), the pull (1.8 s), the dive (1.0 s) and the plunge (1.7 s), and then you are
 * inside, with no end of your own. Leaving is a jet (1.5 s) and then an ordinary flight out, which is the caller's.
 * A tap goes ahead to the next step. Back before the plunge flies out again. Reduced motion has no steps: you are
 * inside, with one still frame.
 */
import { smootherstep } from '../../animation/easing';
import type { Vec3 } from '../../space/camera-rig';
import { clamp } from '../../space/paint';
import { flightAt, type Chain, type FlightPlan } from '../flight';
import { planGalaxyFlight, type CameraNow } from './galaxy-flights';
import type { GalaxyDistances, GalaxyPlaces, GalaxyTarget } from './galaxy-stops';

export type FallStep = 'in' | 'edge' | 'pull' | 'dive' | 'plunge' | 'inside' | 'jet' | 'out';

/** The flight in takes this many times an ordinary flight to the hole stop. */
export const FLIGHT_IN_SLOWDOWN = 1.6;
export const EDGE_SECONDS = 2.0;
export const PULL_SECONDS = 1.8;
export const DIVE_SECONDS = 1.0;
export const PLUNGE_SECONDS = 1.7;
export const JET_SECONDS = 1.5;
/** The dive takes the camera in to e to the minus this of the hole stop's distance. */
export const DIVE_DEPTH = 2.1;
/** The galaxy turns up to this fast (radians a second) as the flight in arrives, and at this rate through the edge, the pull and the dive. */
const SPIN_AT_ARRIVAL = 5;
const SPIN_AT_THE_HOLE = 1.4;
/** What reduced motion shows: the field as it is a few seconds in, settled. */
export const SETTLED_SECONDS = 4;

/** The steps that take time before you are inside, in order. */
export const TIMED_STEPS = ['in', 'edge', 'pull', 'dive', 'plunge'] as const;
export type TimedStep = (typeof TIMED_STEPS)[number];
const FIXED_SECONDS: Readonly<Record<Exclude<TimedStep, 'in'>, number>> = {
  edge: EDGE_SECONDS,
  pull: PULL_SECONDS,
  dive: DIVE_SECONDS,
  plunge: PLUNGE_SECONDS,
};

/** Where a person leaves to: the way out overhead (the galaxy), or the star of this ordinal. */
export type LeaveTo = 'out' | number;

/** The hole stop: the camera at the black hole's heart. */
export const HEART: GalaxyTarget = { stop: 'heart', star: null };

/** Where a person goes when they leave the hole: and when (scene time) the jet began. */
export interface FallLeave {
  readonly startedAt: number;
  readonly to: GalaxyTarget;
}

/** One fall. Immutable: a tap or a leave makes a new one. */
export interface FallRun {
  /** Where the camera was when "Fall in" was pressed: where Back goes back to during the flight in. */
  readonly from: GalaxyTarget;
  /** Scene time when "Fall in" was pressed. */
  readonly startedAt: number;
  /** Seconds jumped ahead by taps. */
  readonly skipped: number;
  /** The flight in; null when the camera was already at the hole stop. */
  readonly plan: FlightPlan | null;
  readonly reducedMotion: boolean;
  readonly leave: FallLeave | null;
}

/** Where a fall is at one time: its step, the seconds into it and the share of it that has passed (1 for open-ended ones). */
export interface FallMoment {
  readonly step: FallStep;
  readonly seconds: number;
  readonly q: number;
}

export function startFall(
  from: GalaxyTarget,
  startedAt: number,
  plan: FlightPlan | null,
  reducedMotion: boolean,
): FallRun {
  return { from, startedAt, skipped: 0, plan, reducedMotion, leave: null };
}

/** How long a step that takes time lasts, seconds. */
export function stepSeconds(run: Pick<FallRun, 'plan'>, step: TimedStep): number {
  return step === 'in' ? (run.plan?.seconds ?? 0) : FIXED_SECONDS[step];
}

/** The time from the start of the fall to the first moment inside. */
function totalBeforeInside(run: Pick<FallRun, 'plan'>): number {
  return TIMED_STEPS.reduce((sum, step) => sum + stepSeconds(run, step), 0);
}

const elapsedAt = (run: FallRun, t: number): number => Math.max(0, t - run.startedAt + run.skipped);

export function momentAt(run: FallRun, t: number): FallMoment {
  if (run.leave !== null && t >= run.leave.startedAt) {
    const seconds = t - run.leave.startedAt;
    // Reduced motion has no jet: the way out is a cut.
    if (run.reducedMotion) return { step: 'out', seconds, q: 1 };
    if (seconds >= JET_SECONDS) return { step: 'out', seconds: seconds - JET_SECONDS, q: 1 };
    return { step: 'jet', seconds, q: seconds / JET_SECONDS };
  }
  if (run.reducedMotion) return { step: 'inside', seconds: SETTLED_SECONDS, q: 1 };
  let left = elapsedAt(run, t);
  for (const step of TIMED_STEPS) {
    const length = stepSeconds(run, step);
    if (left < length) return { step, seconds: left, q: left / length };
    left -= length;
  }
  return { step: 'inside', seconds: left, q: 1 };
}

/**
 * The inside's own time, in seconds: from -1.7 as the plunge begins to 0 as you come through, and on from there (the
 * prototype's `h.t`). Reduced motion: settled.
 */
export function insideSecondsAt(run: FallRun, t: number): number {
  if (run.reducedMotion) return SETTLED_SECONDS;
  return elapsedAt(run, t) - totalBeforeInside(run);
}

/** A tap: on to the next step, now. Inside, and out, there is nothing to go ahead to. */
export function skipFall(run: FallRun, t: number): FallRun {
  const moment = momentAt(run, t);
  if (moment.step === 'jet' && run.leave !== null)
    return { ...run, leave: { ...run.leave, startedAt: t - JET_SECONDS } };
  if (moment.step === 'inside' || moment.step === 'jet' || moment.step === 'out') return run;
  return { ...run, skipped: run.skipped + stepSeconds(run, moment.step) - moment.seconds };
}

/** Leaving by the way out, to `to`: only from inside. */
export function leaveFall(run: FallRun, t: number, to: GalaxyTarget): FallRun {
  return momentAt(run, t).step === 'inside' ? { ...run, leave: { startedAt: t, to } } : run;
}

/** Back goes back before the plunge: out again, to where the fall began. From the plunge on it cannot. */
export const canAbort = (step: FallStep): boolean =>
  step === 'in' || step === 'edge' || step === 'pull' || step === 'dive';

/**
 * A run that is at `step`, `progress` of the way through it, at time `t`: for a still. Inside, `progress` is how far
 * through ten seconds of being inside; the jet's is its own.
 */
export function runAt(
  step: Exclude<FallStep, 'out'>,
  progress: number,
  t: number,
  from: GalaxyTarget,
  plan: FlightPlan | null,
  reducedMotion: boolean,
  to: GalaxyTarget,
): FallRun {
  const base = startFall(from, t, plan, reducedMotion);
  const q = clamp(progress);
  if (step === 'inside' || step === 'jet') {
    const inside = totalBeforeInside(base) + (step === 'inside' ? q * 10 : 9);
    const settled = { ...base, skipped: inside };
    return step === 'inside'
      ? settled
      : { ...settled, startedAt: t - q * JET_SECONDS, leave: { startedAt: t - q * JET_SECONDS, to } };
  }
  const before = TIMED_STEPS.slice(0, TIMED_STEPS.indexOf(step)).reduce(
    (sum, each) => sum + stepSeconds(base, each),
    0,
  );
  return { ...base, skipped: before + q * stepSeconds(base, step) };
}

/** Where the fall holds the camera. */
export interface FallCamera {
  readonly focus: Vec3;
  readonly distance: number;
  /** The camera is flying in. */
  readonly flying: boolean;
}

/** The black hole's place: its centre and the hole stop's distance. */
export interface HolePlace {
  readonly centre: Vec3;
  readonly distance: number;
}

/** The camera's distance in the dive, `p` of the way through it. */
export const diveDistance = (heart: number, p: number): number => heart * Math.exp(-DIVE_DEPTH * smootherstep(p));

/**
 * The camera at a moment of the fall. The flight in follows the two chains as the voyage's flights do; the edge and the
 * pull hold at the hole stop; the dive goes in to e to the minus 2.1 of it and stays there, for the plunge, the inside,
 * the jet and the moment after.
 */
export function fallCamera(
  run: FallRun,
  moment: FallMoment,
  hole: HolePlace,
  chains: { readonly from: Chain; readonly to: Chain },
): FallCamera {
  switch (moment.step) {
    case 'in': {
      if (run.plan === null) return { focus: hole.centre, distance: hole.distance, flying: false };
      const flown = flightAt(run.plan, moment.seconds, chains.from, chains.to);
      return { focus: flown.focus, distance: flown.distance, flying: !flown.done };
    }
    case 'edge':
    case 'pull':
      return { focus: hole.centre, distance: hole.distance, flying: false };
    case 'dive':
      return { focus: hole.centre, distance: diveDistance(hole.distance, moment.q), flying: true };
    case 'plunge':
    case 'inside':
    case 'jet':
    case 'out':
      return { focus: hole.centre, distance: diveDistance(hole.distance, 1), flying: false };
  }
}

/**
 * How far the fall has turned the galaxy, radians (the prototype's `ph`): faster and faster through the flight in
 * ("time out there runs faster", up to 5 rad/s at the arrival, as the square of the flight's progress), then 1.4 rad/s
 * through the edge, the pull and the dive. None under reduced motion.
 */
export function fallTurn(run: FallRun, t: number): number {
  if (run.reducedMotion) return 0;
  const elapsed = elapsedAt(run, t);
  const flight = run.plan?.seconds ?? 0;
  const inFlight = Math.min(elapsed, flight);
  const spunIn = flight > 0 ? (SPIN_AT_ARRIVAL * inFlight ** 3) / (3 * flight * flight) : 0;
  const atTheHole = clamp(elapsed - flight, 0, EDGE_SECONDS + PULL_SECONDS + DIVE_SECONDS);
  return spunIn + SPIN_AT_THE_HOLE * atTheHole;
}

/**
 * The plan of the flight in: the usual flight to the hole stop from where the camera is, 1.6 times as long. Null when
 * the camera is already at the hole stop (a tap on the hole flies there first), so the fall starts at the edge.
 */
export function planFallIn(
  from: GalaxyTarget,
  now: CameraNow,
  places: GalaxyPlaces,
  distances: GalaxyDistances,
  again: boolean,
): FlightPlan | null {
  if (now.distance <= distances.heart * 1.02) return null;
  const plan = planGalaxyFlight(from, HEART, now, places, distances, again);
  return { ...plan, seconds: plan.seconds * FLIGHT_IN_SLOWDOWN };
}

/**
 * The flight out from the inside to `to`: from where the dive left the camera, to the galaxy stop or the star asked for.
 * Always the quicker, "seen" length: the way in already visited the galaxy (the prototype's `seen` key has no hole in it).
 */
export function planFallOut(
  to: GalaxyTarget,
  hole: HolePlace,
  t: number,
  places: GalaxyPlaces,
  distances: GalaxyDistances,
): FlightPlan {
  const now: CameraNow = { t, focus: hole.centre, distance: diveDistance(hole.distance, 1) };
  return planGalaxyFlight(HEART, to, now, places, distances, true);
}
