/**
 * The maths of the trial look's stars (the design prototype's depth boxes and star streaks, `Universe.dc.html`
 * `stars()`): which of the five boxes the camera's distance draws and how strongly, how a star wraps into its box, how it
 * fades and how large it is, when the camera is fast enough to streak the stars and where a streak ends, and how the
 * product's camera becomes the prototype's (its units, its resting lattice). Pure and free of three.js; the vertex shader
 * `STAR_BOX_VERTEX` (`space/scene/shaders.ts`) mirrors it line for line, as `sky-lens.ts` is mirrored by `sky-pass.ts`.
 * `createStarBoxes` is the one object the voyage driver holds: each frame it is told where the camera is and hands the
 * scene (`BuiltSpace.driveStars`) the uniforms.
 *
 * Lengths here are the prototype's ("mock units"), which the product's are mapped into by {@link MOCK_UNITS_PER_SCENE_UNIT}.
 */
import { distanceOf, rigPose, type RigFocus, type Vec3 } from '../space/camera-rig';
import { clamp, lerp, smooth } from '../space/paint';
import type { BuiltSpace } from '../space/scene/build-scene';
import { BOX_COUNT, BOX_SKIPPED_BELOW, boxSide } from '../space/scene/star-box-layout';
import type { ViewSize } from './voyage-chains';

/**
 * How many mock units one scene unit stands for. The two cameras are matched at the star stop, the stop both ladders
 * have and the one the sky is seen from most: the prototype stops 392 units from a star (`DSYS`), the product 25.6 scene
 * units from one whose system is small (the camera rig's nearest system distance, 16, times `STAR_DISTANCE_SCALE`, 1.6;
 * a larger system stands farther). A star at its stop then sees the same boxes in the same proportions (only a distance
 * measured in a box's side decides what the sky looks like; the screen's scale is each camera's own). The same factor
 * puts the product's planet stop (2.76 units for a 0.3-unit planet, measured in the CI fixture) at 42 and its ground at
 * 19 against the prototype's 40 and 11, and the whole universe stop (78.9 for that fixture) at about 1,200 against the
 * prototype's 169,000, whose ladder has the galaxies and clusters the product's has not.
 */
export const MOCK_STAR_STOP = 392;
export const SCENE_STAR_STOP = 25.6;
export const MOCK_UNITS_PER_SCENE_UNIT = MOCK_STAR_STOP / SCENE_STAR_STOP;

/** The camera is fast enough to streak the stars above this many mock units a second. */
export const STREAK_SPEED = 30;
/** A star's streak reaches back to where it was this many seconds ago, at the camera's velocity. */
export const STREAK_SECONDS = 0.05;
/** A streak is kept when it is at least this long and shorter than this (layout points); else the star is a dot. */
export const STREAK_MIN = 1.6;
export const STREAK_MAX = 400;
/** The share of the way the camera's velocity follows what it measures, each frame at 60 a second (`lerp(vel, Δ/dt, 0.4)`). */
export const VELOCITY_FOLLOW = 0.4;
/** The prototype's atlas of stars lets go of a box below this share of the stop's weight; see {@link boxWeight}. */
const DIM_FROM = 0.4;
const DIM_TO = 2.5;
/** At the farthest the sky's stars dim to this share. */
const DIM_FLOOR = 0.45;

/**
 * How strongly box `index` is drawn when the camera stands `distance` from what it looks at, and `groupDistance` is
 * the distance of the whole universe's stop (the prototype's `Dg`), both in mock units: a box is full when its side is
 * three times the distance, falls off by the logarithm (base 6, the boxes' growth) either way, is full for the nearest box
 * at any nearer distance, and every box dims toward {@link DIM_FLOOR} as the camera moves out past the universe. Under
 * {@link BOX_SKIPPED_BELOW} it is 0, which the scene does not draw at all.
 */
export function boxWeight(index: number, distance: number, groupDistance: number): number {
  const side = boxSide(index);
  let weight = Math.max(0, 1 - Math.abs(Math.log((3 * distance) / side) / Math.log(6)));
  if (index === 0 && distance * 3 < side) weight = 1;
  weight *= lerp(1, DIM_FLOOR, smooth(DIM_FROM * groupDistance, DIM_TO * groupDistance, distance));
  return weight < BOX_SKIPPED_BELOW ? 0 : weight;
}

/** {@link boxWeight} of every box, nearest first. */
export const boxWeights = (distance: number, groupDistance: number): number[] =>
  Array.from({ length: BOX_COUNT }, (_, index) => boxWeight(index, distance, groupDistance));

/** `a` modulo `b`, never negative (GLSL's `mod`, not JavaScript's `%`). */
const mod = (a: number, b: number): number => a - b * Math.floor(a / b);

/**
 * Where a star stands for a camera that looks along `forward` (a unit vector, world axes), wrapped into its box of side
 * `side`: `offset` is the star's lattice place less the camera's, in the lattice's own axes. The box is the cube of
 * the lattice (a periodic box has to be, to hold still when the view turns) centred half a side ahead of the camera, so
 * a camera looking along an axis stands at the middle of the cube's near face, as the prototype's does, and is inside it
 * whichever way it looks. Returns the star relative to the camera (`rel`, world axes: turn it to the camera's axes to
 * place it on screen), and where it is from the cube's centre (`inside`, from `-side/2` to `side/2` along each axis),
 * which is how near it is to the cube's faces, where it wraps. A star's `rel` is always a real place (its lattice place
 * plus a whole number of sides), so turning the camera moves it as a rigid sky.
 */
export function wrapInBox(offset: Vec3, forward: Vec3, side: number): { rel: Vec3; inside: Vec3 } {
  const ahead: Vec3 = [(forward[0] * side) / 2, (forward[1] * side) / 2, (forward[2] * side) / 2];
  const inside: Vec3 = [
    mod(offset[0] - ahead[0] + side / 2, side) - side / 2,
    mod(offset[1] - ahead[1] + side / 2, side) - side / 2,
    mod(offset[2] - ahead[2] + side / 2, side) - side / 2,
  ];
  return { rel: [ahead[0] + inside[0], ahead[1] + inside[1], ahead[2] + inside[2]], inside };
}

/**
 * How strongly a wrapped star shows: it fades in just ahead of the camera (1.5 to 10 % of the box, by `dz`, its depth
 * along the view), out over the last quarter of its depth, and out toward every face of its cube (the outer fifth of a
 * half side, in the lattice's axes), where it wraps: the prototype's wrap is hidden by its own view, and here the
 * view turns. Times its box's `weight` and 0.9.
 */
export function starAlpha(side: number, star: { dz: number; inside: Vec3 }, weight: number): number {
  const across = (value: number) => 1 - smooth(0.4 * side, 0.5 * side, Math.abs(value));
  return (
    weight *
    smooth(0.015 * side, 0.1 * side, star.dz) *
    (1 - smooth(0.72 * side, side, star.dz)) *
    across(star.inside[0]) *
    across(star.inside[1]) *
    across(star.inside[2]) *
    0.9
  );
}

/** A star's size in layout points: its own grade (0.4 to 2.2) larger as it comes near, 0.6 to 1.7 times. */
export const starSize = (side: number, dz: number, grade: number): number =>
  grade * clamp(0.55 + (0.105 * side) / dz, 0.6, 1.7);

/** What a streak draws: a star's point on screen and where its streak ends, in layout points from the view's centre, y up. */
export interface Streak {
  readonly head: readonly [number, number];
  /** Equal to `head` when the star is a dot. */
  readonly tail: readonly [number, number];
  readonly length: number;
}

/**
 * A star's point on screen and, when the camera moves at `velocity` (mock units a second, in the camera's axes, so
 * `z` is toward the viewer), the point it was at {@link STREAK_SECONDS} ago, which is where its streak trails to: the
 * line is kept when {@link STREAK_MIN} to {@link STREAK_MAX} points long, else the star is a dot. `focal` is the
 * camera's focal length in layout points. A star's place a moment ago nearer than 1 unit keeps the depth it has, as the
 * prototype's does.
 */
export function streakOf(
  star: { dx: number; dy: number; dz: number },
  velocity: Vec3,
  focal: number,
  seconds = STREAK_SECONDS,
): Streak {
  const head: [number, number] = [(star.dx * focal) / star.dz, (star.dy * focal) / star.dz];
  if (seconds <= 0) return { head, tail: head, length: 0 };
  const dzBefore = star.dz - velocity[2] * seconds;
  const depth = dzBefore > 1 ? dzBefore : star.dz;
  const tail: [number, number] = [
    ((star.dx + velocity[0] * seconds) * focal) / depth,
    ((star.dy + velocity[1] * seconds) * focal) / depth,
  ];
  const length = Math.hypot(tail[0] - head[0], tail[1] - head[1]);
  return length > STREAK_MIN && length < STREAK_MAX ? { head, tail, length } : { head, tail: head, length: 0 };
}

/**
 * The camera's velocity after one more frame: it follows what the camera measured by {@link VELOCITY_FOLLOW} a frame
 * at 60 a second, however long the frame, so a slow device streaks as an ordinary one does.
 */
export function followVelocity(from: Vec3, measured: Vec3, dt: number): Vec3 {
  const share = 1 - (1 - VELOCITY_FOLLOW) ** (Math.max(0, dt) * 60);
  return [lerp(from[0], measured[0], share), lerp(from[1], measured[1], share), lerp(from[2], measured[2], share)];
}

/** What the driver knows each frame, after the camera is posed. */
export interface StarBoxesInput {
  /** Where the camera stands and what it looks at, in scene units, and how far apart they are (a lean aside). */
  readonly camera: Vec3;
  readonly focus: Vec3;
  readonly distance: number;
  /** A flight is under way (its focus moves with it; at rest the stars ride with what the camera follows). */
  readonly flying: boolean;
  /** Seconds since the last frame, and the view's size in layout points. */
  readonly dt: number;
  readonly size: ViewSize;
  readonly reducedMotion: boolean;
  /** The whole universe's focus, whose stop is the distance the boxes' dimming is measured from. */
  readonly universe: Extract<RigFocus, { kind: 'universe' }>;
}

export interface StarBoxesDriver {
  /** Works out this frame's stars for `space` and hands them to it (the galaxy's gallery hands its own boxes). */
  drive(space: Pick<BuiltSpace, 'driveStars'>, input: StarBoxesInput): void;
}

const ZERO: Vec3 = [0, 0, 0];

/**
 * The driver's stars. It keeps the camera's place in the star lattice's frame, which the stars do not move with except:
 * a camera at rest follows what it looks at (a planet round its sun), and the stars ride along with it, so a star only
 * streaks when the camera moves of itself: a flight, a drag, a pinch. The velocity is that frame's, smoothed
 * ({@link followVelocity}); it is zero under reduced motion, when the stars still wrap and never streak.
 */
export function createStarBoxes(): StarBoxesDriver {
  let drivenSpace: Pick<BuiltSpace, 'driveStars'> | null = null;
  /** The focus and the camera in the lattice's frame, as of the last frame, in mock units. */
  let previous: { focus: Vec3; origin: Vec3 } | null = null;
  /** How far the stars have ridden with a camera at rest, in mock units. */
  let carried: Vec3 = ZERO;
  let velocity: Vec3 = ZERO;
  let universeFor = '';
  let universeStop = 1;

  /** The distance of the whole universe's stop in scene units, kept until the view or the universe changes. */
  const universeStopOf = (input: StarBoxesInput): number => {
    const { universe, size } = input;
    const key = `${universe.halfWidth}|${universe.halfDepth}|${size.width}|${size.height}`;
    if (key !== universeFor) {
      universeFor = key;
      universeStop = distanceOf(rigPose({ focus: universe, frame: { x: 0, y: 0, scale: 1 }, ...size }));
    }
    return universeStop;
  };

  return {
    drive(space, input) {
      if (drivenSpace !== space) {
        drivenSpace = space;
        previous = null;
        carried = ZERO;
        velocity = ZERO;
      }
      const scale = MOCK_UNITS_PER_SCENE_UNIT;
      const camera: Vec3 = [input.camera[0] * scale, input.camera[1] * scale, input.camera[2] * scale];
      const focus: Vec3 = [input.focus[0] * scale, input.focus[1] * scale, input.focus[2] * scale];
      if (previous !== null && !input.flying)
        carried = [
          carried[0] + focus[0] - previous.focus[0],
          carried[1] + focus[1] - previous.focus[1],
          carried[2] + focus[2] - previous.focus[2],
        ];
      const origin: Vec3 = [camera[0] - carried[0], camera[1] - carried[1], camera[2] - carried[2]];
      if (input.reducedMotion) velocity = ZERO;
      else if (previous !== null && input.dt > 0)
        velocity = followVelocity(
          velocity,
          [
            (origin[0] - previous.origin[0]) / input.dt,
            (origin[1] - previous.origin[1]) / input.dt,
            (origin[2] - previous.origin[2]) / input.dt,
          ],
          input.dt,
        );
      previous = { focus, origin };
      space.driveStars({
        weights: boxWeights(input.distance * scale, universeStopOf(input) * scale),
        origin,
        velocity,
        trail: Math.hypot(...velocity) > STREAK_SPEED ? STREAK_SECONDS : 0,
        sceneUnits: 1 / scale,
        view: input.size,
      });
    },
  };
}
