/**
 * The moment a star becomes a galaxy (#984, the developer gallery first): a pure function of the seconds since it began.
 * Nothing here draws or keeps a clock. The screen that plays it asks `momentAt` for the state at a time, draws that
 * with the galaxy's own renderer, and hands the state back each frame, so a skip, a seek and a still are all the same
 * call.
 *
 * What the person sees is the prototype's one sentence (map section 4): "its planets ignite into stars of their own and
 * its first sun falls in to become the black hole they all turn round". It starts at the star, its sun and planets in
 * their orbits at the star's stop, and ends at the galaxy stop with the finished galaxy. Between, in this order or
 * another by version:
 *
 * - each planet flares and becomes a star, then slides out onto its arm slot (`starSlot`: the order they formed);
 * - the sun falls in: it draws in, flashes, and leaves the black hole and its hot disc;
 * - the disc of gas forms and starts turning: the galaxy's own points come out from the middle, the arms winding up
 *   from straight spokes, with a bright front at the edge of what has formed;
 * - the camera moves from the star stop to the galaxy stop, the disc settles into its tilt and the cluster's other stars
 *   step back.
 *
 * The versions are three tables of times read by one evaluator, so they differ in order and feel, not in what is drawn:
 * `a` ignites the planets one by one and then the sun falls; `b` collapses the sun first and its pull winds the planets
 * out; `c` gathers, flashes once and a wave carries everything out at once, as the star's own birth flashes.
 *
 * Reduced motion has two stills: the star, with its caption, and the galaxy, with the other.
 */
import { clamp, lerp, smooth, TAU } from '../../space/paint';
import type { LookShares } from './galaxy-look';
import type { DiscPoint } from './galaxy-shape';

export const MOMENT_VERSIONS = ['a', 'b', 'c'] as const;
export type MomentVersion = (typeof MOMENT_VERSIONS)[number];

/** The leading beat: before anything moves, the planets igniting, the sun falling, the disc forming, settling, after. */
export type MomentStage = 'before' | 'ignite' | 'collapse' | 'form' | 'settle' | 'after';

/** The second sentence stays up this long after the moment ends, then fades over {@link CAPTION_FADE}. */
export const CAPTION_HOLD = 2;
const CAPTION_FADE = 0.6;
/** Seconds after the end when nothing of the moment is left: the second sentence has gone. */
export const MOMENT_TAIL = CAPTION_HOLD + CAPTION_FADE;
/** Under reduced motion the star's still holds this long (the star's own "shown" time) before the galaxy's. */
export const REDUCED_HOLD = 2.4;
/** The points of a galaxy are all out when the front has passed the rim by its soft edge. */
export const REACH_END = 1.3;
/** The soft edge of the front, in galaxy radii. */
export const FRONT_EDGE = 0.3;

/** One planet of the star it was: it becomes the star of the same ordinal, on the same orbit it already keeps. */
export interface MomentPlanet {
  /** Scene units from the star. */
  readonly radius: number;
  readonly startAngle: number;
  /** Radians a second (`orbitSpeedOf`). */
  readonly speed: number;
}

/** What a moment needs to know: the star it was, and where each new star stands. */
export interface MomentInput {
  readonly version: MomentVersion;
  /** In the order they formed. At least one. */
  readonly planets: readonly MomentPlanet[];
  /** Where each star stands on the unit disc (`starSlot`), the same count as `planets`. */
  readonly slots: readonly DiscPoint[];
  /** The galaxy's radius, scene units. */
  readonly radius: number;
  readonly reducedMotion: boolean;
}

type Span = readonly [from: number, to: number];

interface StarTiming {
  /** The old planet starts to glow. */
  readonly glowFrom: number;
  /** The planet is gone and the star is there: the flash that hides the change. */
  readonly swap: number;
  readonly slideFrom: number;
  readonly slideTo: number;
}

/** Everything a version decides, in seconds since the moment began. */
interface Timing {
  readonly seconds: number;
  readonly beats: readonly { readonly stage: MomentStage; readonly from: number }[];
  /** Keyframes of the camera's share of the way from the star stop (0) to the galaxy stop (1), smooth between. */
  readonly camera: readonly (readonly [at: number, share: number])[];
  readonly lean: Span;
  readonly dim: Span;
  readonly names: Span;
  readonly sun: {
    readonly fall: Span;
    /** How much brighter the sun grows as it falls, as a share of its glow. */
    readonly swell: number;
    readonly flash: { readonly at: number; readonly peak: number; readonly fade: number };
    /** The size its disc falls to. */
    readonly bodyEnd: number;
    readonly halo: Span;
  };
  readonly hole: { readonly alpha: Span; readonly peakAt: number; readonly peak: number; readonly settleBy: number };
  readonly gas: {
    readonly haze: Span;
    readonly hazeReach: Span;
    readonly points: Span;
    readonly reach: Span;
    readonly unwind: Span;
    /** The bright front at the edge of the points fades out over this. */
    readonly front: Span;
  };
  readonly stars: readonly StarTiming[];
  /** How a star gets from its orbit to its slot: by the shorter way round, or always forward (the way it orbits), winding out. */
  readonly path: { readonly winding: 'near' | 'forward'; readonly ease: 'out' | 'smooth' };
  /** How much brighter a new star's glow is at the moment it is born, as a multiple of its resting glow. */
  readonly flare: number;
  readonly caption: { readonly first: readonly [number, number, number, number]; readonly second: number };
}

export interface MomentPlan {
  readonly version: MomentVersion;
  readonly reducedMotion: boolean;
  /** Seconds until the person can act: the full moment, or under reduced motion the star still's hold. */
  readonly seconds: number;
  readonly count: number;
  readonly radius: number;
  readonly planets: readonly MomentPlanet[];
  readonly slots: readonly DiscPoint[];
  /** Each slot as the radius and angle it is at on the disc plane, scene units. */
  readonly slotPolar: readonly { readonly radius: number; readonly angle: number }[];
  readonly timing: Timing;
}

/** The share of a window that has gone by at `seconds`, smooth at both ends. */
const win = (span: Span, seconds: number): number => smooth(span[0], span[1], seconds);
const outCubic = (x: number): number => 1 - Math.pow(1 - clamp(x), 3);

/** The `u` in 0..1 where `smooth(0, 1, u)` is `value`: the inverse of the curve the wave's front follows. */
const inverseSmooth = (value: number): number => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(value)) / 3);

/** Version `a`, "ignition": the planets flare one by one in the order they formed and slide out; then the sun falls in. */
function ignition(planets: readonly MomentPlanet[]): Timing {
  const count = planets.length;
  const stagger = clamp(2.2 / count, 0.34, 0.6);
  const swaps = planets.map((_, ordinal) => 1.15 + ordinal * stagger);
  const fall0 = swaps[count - 1]! + 0.35;
  const fall1 = fall0 + 1.3;
  const seconds = fall1 + 2.4;
  return {
    seconds,
    beats: [
      { stage: 'before', from: 0 },
      { stage: 'ignite', from: swaps[0]! - 0.45 },
      { stage: 'collapse', from: fall0 },
      { stage: 'form', from: fall1 + 0.4 },
      { stage: 'settle', from: seconds - 1 },
    ],
    camera: [
      [0, 0],
      [fall0 - 0.3, 0],
      [seconds - 0.3, 1],
    ],
    lean: [fall1, fall1 + 2.2],
    dim: [fall1 + 0.2, fall1 + 2.2],
    names: [seconds - 0.9, seconds - 0.1],
    sun: {
      fall: [fall0, fall1],
      swell: 0.35,
      flash: { at: fall1, peak: 1.5, fade: 0.55 },
      bodyEnd: 0.08,
      halo: [fall1, fall1 + 0.7],
    },
    hole: { alpha: [fall1 - 0.1, fall1 + 0.5], peakAt: fall1 + 0.7, peak: 2.3, settleBy: seconds - 0.2 },
    gas: {
      haze: [fall1 + 0.2, fall1 + 1.8],
      hazeReach: [fall1, fall1 + 2.2],
      points: [fall1, fall1 + 0.5],
      reach: [fall1, fall1 + 2],
      unwind: [fall1, fall1 + 2.3],
      front: [fall1 + 1.2, fall1 + 2.2],
    },
    stars: swaps.map((swap) => ({ glowFrom: swap - 0.45, swap, slideFrom: swap, slideTo: swap + 1.1 })),
    path: { winding: 'near', ease: 'out' },
    flare: 4.5,
    caption: { first: [0.35, 0.85, fall0 - 0.1, fall0 + 0.4], second: fall1 + 0.9 },
  };
}

/** Version `b`, "collapse first": the sun collapses and its pull winds the planets out into arms; they ignite as they land. */
function collapseFirst(planets: readonly MomentPlanet[]): Timing {
  const count = planets.length;
  const slideFrom = planets.map((_, ordinal) => 2.25 + ordinal * 0.14);
  const slideTo = slideFrom.map((from) => from + 2.1);
  const last = slideTo[count - 1]!;
  const seconds = last + 1.2;
  return {
    seconds,
    beats: [
      { stage: 'before', from: 0 },
      { stage: 'collapse', from: 0.6 },
      { stage: 'ignite', from: 2.25 },
      { stage: 'form', from: last - 0.9 },
      { stage: 'settle', from: seconds - 1 },
    ],
    camera: [
      [0, 0],
      [0.5, 0],
      [1.9, -2],
      [2.5, -2],
      [seconds - 0.3, 1],
    ],
    lean: [3, 5.4],
    dim: [3.4, 5.4],
    names: [seconds - 0.9, seconds - 0.1],
    sun: { fall: [1.45, 2.2], swell: 0.45, flash: { at: 2.2, peak: 1.7, fade: 0.7 }, bodyEnd: 0.06, halo: [2.2, 2.9] },
    hole: { alpha: [2.1, 2.7], peakAt: 3, peak: 2.6, settleBy: seconds - 0.2 },
    gas: {
      haze: [2.9, 4.6],
      hazeReach: [2.4, 4.8],
      points: [2.3, 2.8],
      reach: [2.3, 4.9],
      unwind: [2.3, seconds - 0.2],
      front: [4.2, 5.2],
    },
    stars: slideFrom.map((from, ordinal) => ({
      glowFrom: slideTo[ordinal]! - 0.7,
      swap: slideTo[ordinal]! - 0.05,
      slideFrom: from,
      slideTo: slideTo[ordinal]!,
    })),
    path: { winding: 'forward', ease: 'smooth' },
    flare: 5,
    caption: { first: [0.35, 0.8, 1.9, 2.4], second: last - 0.9 },
  };
}

/**
 * Version `c`, "one breath": the sun gathers, flashes once, and a wave of the galaxy's own points runs out from it. A
 * planet ignites as the front passes its orbit (the inner ones first, not in the order they formed) and is carried out
 * onto its arm.
 */
function shockwave(planets: readonly MomentPlanet[], radius: number): Timing {
  const wave: Span = [1.2, 3.8];
  const seconds = 5.9;
  const swaps = planets.map(
    (planet) => wave[0] + (wave[1] - wave[0]) * inverseSmooth(planet.radius / (REACH_END * radius)),
  );
  return {
    seconds,
    beats: [
      { stage: 'before', from: 0 },
      { stage: 'collapse', from: 0.3 },
      { stage: 'ignite', from: wave[0] },
      { stage: 'form', from: 2.6 },
      { stage: 'settle', from: 4.6 },
    ],
    camera: [
      [0, 0],
      [0.15, 0],
      [1.2, -1.4],
      [1.35, -1.4],
      [4.6, 1],
    ],
    lean: [2, 4.6],
    dim: [2.4, 4.6],
    names: [seconds - 0.9, seconds - 0.1],
    sun: {
      fall: [0.2, 1.25],
      swell: 0.35,
      flash: { at: 1.25, peak: 2.2, fade: 0.9 },
      bodyEnd: 0.05,
      halo: [1.25, 1.9],
    },
    hole: { alpha: [1.2, 1.7], peakAt: 1.9, peak: 2.2, settleBy: seconds - 0.2 },
    gas: {
      haze: [1.8, 3.6],
      hazeReach: wave,
      points: [1.2, 1.6],
      reach: wave,
      unwind: [1.2, 4.6],
      front: [3.6, 4.4],
    },
    stars: swaps.map((swap) => ({ glowFrom: 0.45, swap, slideFrom: swap, slideTo: swap + 1 })),
    path: { winding: 'near', ease: 'out' },
    flare: 5,
    caption: { first: [0.3, 0.8, 0.95, 1.2], second: 3.9 },
  };
}

/** Plans a moment. */
export function planMoment(input: MomentInput): MomentPlan {
  const timing =
    input.version === 'a'
      ? ignition(input.planets)
      : input.version === 'b'
        ? collapseFirst(input.planets)
        : shockwave(input.planets, input.radius);
  return {
    version: input.version,
    reducedMotion: input.reducedMotion,
    seconds: input.reducedMotion ? REDUCED_HOLD : timing.seconds,
    count: input.planets.length,
    radius: input.radius,
    planets: input.planets,
    slots: input.slots,
    slotPolar: input.slots.map((slot) => ({
      radius: Math.hypot(slot.x, slot.z) * input.radius,
      angle: Math.atan2(slot.z, slot.x),
    })),
    timing,
  };
}

/** One star of the galaxy as the moment has it: first a planet of the old star, then a flare, then a star on its arm. */
export interface MomentStar {
  /** Where it is, scene units from the star's place on the disc's own plane (turning with the disc), and its height. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The old planet's share: 1 whole, 0 gone (it is hidden the moment the star takes its place). */
  readonly planet: number;
  /** The planet's glow as it ignites, 0 to 1. */
  readonly glow: number;
  /** The new star's size as a share of the size it keeps on its arm: born larger, 1 once it has settled. */
  readonly star: number;
  /** A multiple of the star's resting glow: its birth flare, 1 at rest. */
  readonly flare: number;
}

export interface MomentState {
  /** The seconds this state is of, from 0 to {@link MomentPlan.seconds} (and on, for the caption's tail). */
  readonly seconds: number;
  readonly stage: MomentStage;
  /** The person may act: the galaxy is there. */
  readonly done: boolean;
  /**
   * The camera's share of the way from the star stop (0) to the galaxy stop (1), in the logarithm of the distance. A
   * version may push in (below 0) or pass the stop (above 1) on the way.
   */
  readonly camera: number;
  /** How much of the galaxy's own tilt the disc has leant into (the old star lies flat). */
  readonly lean: number;
  /** What of the galaxy shows (`galaxyLook`'s shares): the glow, the points, the hole, the names, the neighbours' dimming. */
  readonly look: LookShares;
  /**
   * The old sun, as sizes on screen: its disc, its bloom and its inner glow (1 each as built), and the flat haze under
   * it. Its bloom and glow are given as they look, not relative to the disc.
   */
  readonly sun: { readonly body: number; readonly bloom: number; readonly glow: number; readonly haze: number };
  /** The black hole's own size (1 at rest; it is larger while its disc is hot) and strength. */
  readonly hole: { readonly size: number; readonly alpha: number };
  readonly gas: {
    /** The glow's size, 0 to 1 of its full reach. */
    readonly hazeReach: number;
    /** How far out the points show, in galaxy radii, with a soft edge of {@link FRONT_EDGE}. */
    readonly reach: number;
    /** The share of the arms' winding still undone: 1 the arms are straight spokes, 0 they are wound. */
    readonly unwind: number;
    /** The brightness of the bright front at the edge of the points, 0 to 1. */
    readonly front: number;
  };
  readonly stars: readonly MomentStar[];
  /** The line to show: 0 none, 1 "has outgrown one star", 2 "is a galaxy now"; never both. */
  readonly caption: { readonly line: 0 | 1 | 2; readonly opacity: number };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends object ? Mutable<T[K]> : T[K] };

/** A state with room for `count` stars, to be filled again and again by {@link momentAt}: a frame allocates nothing. */
export function createMomentState(count: number): Mutable<MomentState> {
  return {
    seconds: 0,
    stage: 'before',
    done: false,
    camera: 0,
    lean: 0,
    look: { haze: 0, points: 0, hole: 0, names: 0, dim: 0 },
    sun: { body: 1, bloom: 1, glow: 1, haze: 1 },
    hole: { size: 1, alpha: 0 },
    gas: { hazeReach: 0, reach: 0, unwind: 1, front: 1 },
    stars: Array.from({ length: count }, () => ({ x: 0, y: 0, z: 0, planet: 1, glow: 0, star: 0, flare: 1 })),
    caption: { line: 0, opacity: 0 },
  };
}

/** The camera's share at `seconds`: smooth between keyframes, held before the first and after the last. */
function cameraAt(keys: Timing['camera'], seconds: number): number {
  const first = keys[0]!;
  if (seconds <= first[0]) return first[1];
  for (let index = 1; index < keys.length; index += 1) {
    const to = keys[index]!;
    if (seconds > to[0]) continue;
    const from = keys[index - 1]!;
    return lerp(from[1], to[1], smooth(from[0], to[0], seconds));
  }
  return keys[keys.length - 1]![1];
}

/** The sun's disc, bloom, glow and haze. It draws in as it falls and flashes where it goes. */
function fillSun(sun: Timing['sun'], seconds: number, out: Mutable<MomentState>['sun']): void {
  const fallen = Math.pow(win(sun.fall, seconds), 2.2);
  const flash = sun.flash;
  // The flash rises as the sun reaches its end and fades after it.
  const spike = smooth(flash.at - 0.12, flash.at, seconds) * (1 - smooth(flash.at, flash.at + flash.fade, seconds));
  const swelling = 1 + sun.swell * smooth(Math.max(0, sun.fall[0] - 0.4), sun.fall[1], seconds);
  // What is left of the sun goes out in the flash.
  const gone = 1 - smooth(flash.at + flash.fade * 0.3, flash.at + flash.fade, seconds);
  out.body = lerp(1, sun.bodyEnd, fallen) * gone;
  out.bloom = swelling * gone + flash.peak * spike;
  out.glow = swelling * gone + 0.5 * flash.peak * spike;
  out.haze = 1 - win(sun.halo, seconds);
}

/** The black hole: it appears as the sun goes, bigger while its disc is hot, then at its resting size. */
function fillHole(hole: Timing['hole'], seconds: number, out: Mutable<MomentState>['hole']): void {
  out.alpha = win(hole.alpha, seconds);
  const grown = lerp(0.2, hole.peak, win([hole.alpha[0], hole.peakAt], seconds));
  out.size = seconds < hole.peakAt ? grown : lerp(hole.peak, 1, win([hole.peakAt, hole.settleBy], seconds));
}

/** Where a star is: on its planet's orbit until it slides, then along a path to its slot. */
function placeStar(
  plan: MomentPlan,
  ordinal: number,
  seconds: number,
  sceneSeconds: number,
  out: Mutable<MomentStar>,
): void {
  const timing = plan.timing.stars[ordinal]!;
  const planet = plan.planets[ordinal]!;
  const slot = plan.slots[ordinal]!;
  if (seconds <= timing.slideFrom) {
    const angle = planet.startAngle + sceneSeconds * planet.speed;
    out.x = planet.radius * Math.cos(angle);
    out.z = planet.radius * Math.sin(angle);
    out.y = 0;
    return;
  }
  const from = planet.startAngle + (sceneSeconds - seconds + timing.slideFrom) * planet.speed;
  const to = plan.slotPolar[ordinal]!;
  const apart = (((to.angle - from) % TAU) + TAU) % TAU;
  const turn = plan.timing.path.winding === 'forward' || apart <= Math.PI ? apart : apart - TAU;
  const progress = clamp((seconds - timing.slideFrom) / (timing.slideTo - timing.slideFrom));
  const share = plan.timing.path.ease === 'out' ? outCubic(progress) : smooth(0, 1, progress);
  const radius = lerp(planet.radius, to.radius, share);
  out.x = radius * Math.cos(from + turn * share);
  out.z = radius * Math.sin(from + turn * share);
  out.y = slot.y * plan.radius * share;
}

function fillStar(
  plan: MomentPlan,
  ordinal: number,
  seconds: number,
  sceneSeconds: number,
  out: Mutable<MomentStar>,
): void {
  const timing = plan.timing.stars[ordinal]!;
  placeStar(plan, ordinal, seconds, sceneSeconds, out);
  out.planet = 1 - smooth(timing.swap - 0.06, timing.swap + 0.1, seconds);
  out.glow = smooth(timing.glowFrom, timing.swap - 0.02, seconds);
  // A new star is born larger than it will be and settles to its size as it reaches its arm, so its own planets show.
  out.star =
    smooth(timing.swap - 0.02, timing.swap + 0.14, seconds) *
    (1 + 1.2 * (1 - smooth(timing.swap + 0.1, timing.swap + 1.1, seconds)));
  // The flare is there as the star is: it blazes at once and settles over a second.
  out.flare =
    1 +
    (plan.timing.flare - 1) *
      smooth(timing.swap - 0.02, timing.swap + 0.06, seconds) *
      (1 - smooth(timing.swap + 0.08, timing.swap + 1.1, seconds));
}

/** Which sentence shows, and how strongly: the star's, then the galaxy's, with the galaxy's held a little past the end. */
function fillCaption(plan: MomentPlan, seconds: number, out: Mutable<MomentState>['caption']): void {
  const { first, second } = plan.timing.caption;
  const one = smooth(first[0], first[1], seconds) * (1 - smooth(first[2], first[3], seconds));
  const end = plan.timing.seconds + CAPTION_HOLD;
  const two = smooth(second, second + 0.5, seconds) * (1 - smooth(end, end + CAPTION_FADE, seconds));
  out.line = two > one ? 2 : one > 0.005 ? 1 : 0;
  out.opacity = Math.max(one, two);
}

const stageAt = (timing: Timing, seconds: number): MomentStage => {
  if (seconds >= timing.seconds) return 'after';
  let stage: MomentStage = 'before';
  for (const beat of timing.beats) if (seconds >= beat.from) stage = beat.stage;
  return stage;
};

/** The two stills of reduced motion: the star, then the galaxy; nothing moves between and nothing fades. */
function fillStill(plan: MomentPlan, seconds: number, sceneSeconds: number, out: Mutable<MomentState>): void {
  const ended = seconds >= plan.seconds;
  fillState(plan, ended ? plan.timing.seconds : 0, sceneSeconds, out);
  out.seconds = seconds;
  out.done = ended;
  out.stage = ended ? 'after' : 'before';
  const showing = ended ? seconds < plan.seconds + CAPTION_HOLD : true;
  out.caption.line = showing ? (ended ? 2 : 1) : 0;
  out.caption.opacity = showing ? 1 : 0;
}

function fillState(plan: MomentPlan, seconds: number, sceneSeconds: number, out: Mutable<MomentState>): void {
  const timing = plan.timing;
  out.seconds = seconds;
  out.stage = stageAt(timing, seconds);
  out.done = seconds >= timing.seconds;
  out.camera = cameraAt(timing.camera, seconds);
  out.lean = win(timing.lean, seconds);
  out.look.dim = win(timing.dim, seconds);
  out.look.names = win(timing.names, seconds);
  out.look.haze = win(timing.gas.haze, seconds);
  out.look.points = win(timing.gas.points, seconds);
  out.look.hole = win(timing.hole.alpha, seconds);
  fillSun(timing.sun, seconds, out.sun);
  fillHole(timing.hole, seconds, out.hole);
  out.gas.hazeReach = lerp(0.25, 1, win(timing.gas.hazeReach, seconds));
  out.gas.reach = lerp(0, REACH_END, win(timing.gas.reach, seconds));
  out.gas.unwind = 1 - win(timing.gas.unwind, seconds);
  out.gas.front = 1 - win(timing.gas.front, seconds);
  for (let ordinal = 0; ordinal < plan.count; ordinal += 1)
    fillStar(plan, ordinal, seconds, sceneSeconds, out.stars[ordinal]!);
  fillCaption(plan, seconds, out.caption);
}

/**
 * The state of the moment `seconds` after it began, written into `out` (made by {@link createMomentState} with the plan's
 * count). `sceneSeconds` is the scene's own time at that instant: the old planets orbit by it, so the first frame is the
 * star as it was drawn a moment ago. Nothing is allocated, so a frame costs the numbers and no garbage. Seconds before 0
 * are 0; seconds past the end are the finished galaxy, with the second sentence still up for {@link CAPTION_HOLD}.
 */
export function momentAt(
  plan: MomentPlan,
  seconds: number,
  sceneSeconds: number,
  out: Mutable<MomentState>,
): MomentState {
  const at = Math.max(0, seconds);
  if (plan.reducedMotion) fillStill(plan, at, sceneSeconds, out);
  else fillState(plan, at, sceneSeconds, out);
  return out;
}

/**
 * How far into the moment the scene is at `now`, given when it began (`startedAt`, scene seconds) and when the person
 * skipped it (`skippedAt`, null if they have not). A skip is the end: from it on, time is the end plus the time since.
 */
export function momentSeconds(plan: MomentPlan, startedAt: number, now: number, skippedAt: number | null): number {
  if (skippedAt !== null && now >= skippedAt) return plan.seconds + (now - skippedAt);
  return Math.max(0, now - startedAt);
}
