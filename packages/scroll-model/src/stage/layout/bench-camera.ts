import { boundsAround, type Bounds } from '../drawing.js';
import type { BenchPart, BenchStage } from '../language.js';
import { PIECES } from '../pieces/index.js';
import { boundsAt } from './bench-part.js';
import type { Pose, Poses } from './bench-pose.js';
import type { Camera, MapSpot } from './frame.js';
import { clamp, STAGE_WIDTH, USABLE_WIDTH } from './measure.js';

/** One unit of the sheet of 100 by 100, and where the sheet hangs. */
export const UNIT = 3.3;
export const ORIGIN: MapSpot = { x: (STAGE_WIDTH - 100 * UNIT) / 2, y: -346 };
/** The point of the picture that the camera brings its target to. */
export const MIDDLE_OF_BENCH: MapSpot = { x: STAGE_WIDTH / 2, y: ORIGIN.y + 50 * UNIT };
export const WHOLE: Camera = { ...MIDDLE_OF_BENCH, zoom: 1 };
export const onStage = (spot: MapSpot): MapSpot => ({ x: ORIGIN.x + spot.x * UNIT, y: ORIGIN.y + spot.y * UNIT });

/** The part of the picture a bench may use; a big number stands above it and takes a quarter. */
const FOOT = ORIGIN.y + 100 * UNIT;
const HEAD = ORIGIN.y;
const HEAD_UNDER_NUMBER = -252;
/** Nearer than this, the lines of a part look like bars. */
const NEAREST = 2;
/** Close to one part: it fills this much of the picture, but the camera comes at least and at most so much nearer than it was. */
const FILLED_BY_ONE_PART = 0.62;
const CLOSER = { least: 1.25, most: 1.8 };

const isShown = (pose: Pose | undefined): pose is Pose => pose !== undefined && pose.shown > 0;
const shownIn = (stage: BenchStage, poses: Poses): string =>
  stage.parts.flatMap(({ id }) => (isShown(poses.get(id)) ? [id] : [])).join(' ');

/** A strip has no ends: the picture may cut it off, so only its thickness needs room. */
function needed(part: BenchPart, bounds: Bounds): Bounds {
  if (!('is' in part) || PIECES[part.is].strip !== true) return bounds;
  const { left, right, top, bottom } = bounds;
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  return right - left > bottom - top ? { ...bounds, left: x, right: x } : { ...bounds, top: y, bottom: y };
}

/** The room that what is to be seen takes, over all these moments. */
function roomOf(stage: BenchStage, moments: readonly Poses[]): Bounds | null {
  const all = stage.parts.flatMap((part) =>
    moments.flatMap((poses) => {
      const pose = poses.get(part.id);
      return isShown(pose) ? [needed(part, boundsAt(part, pose))] : [];
    }),
  );
  return all.length === 0 ? null : boundsAround(all);
}

interface Nearness {
  /** The share of the free picture that the room may fill. */
  readonly filled: number;
  readonly least: number;
  readonly most: number;
}
/** Brings this room to the middle of what is free of the picture. */
function cameraOn({ left, right, top, bottom }: Bounds, head: number, { filled, least, most }: Nearness): Camera {
  const across = (USABLE_WIDTH * filled) / Math.max(1, (right - left) * UNIT);
  const down = ((FOOT - head) * filled) / Math.max(1, (bottom - top) * UNIT);
  const zoom = clamp(Math.min(across, down), least, most);
  const middle = onStage({ x: (left + right) / 2, y: (top + bottom) / 2 });
  return { x: middle.x, y: middle.y - ((FOOT + head) / 2 - MIDDLE_OF_BENCH.y) / zoom, zoom };
}

/** The moments around this one in which the same parts are to be seen, and all or none of them has a number. */
function runAround(stage: BenchStage, poses: readonly Poses[], index: number): readonly Poses[] {
  const key = (at: number): string => {
    const moment = poses[at];
    const beat = stage.beats[at];
    return moment === undefined || beat === undefined
      ? ''
      : `${shownIn(stage, moment)}|${beat.number === undefined ? '' : 'number'}`;
  };
  let first = index;
  let last = index;
  while (first > 0 && key(first - 1) === key(index)) first -= 1;
  while (last < poses.length - 1 && key(last + 1) === key(index)) last += 1;
  return poses.slice(first, last + 1);
}

/**
 * Where the camera stands at every moment. It shows all that is there as large as it can, and steps back when a part comes in: a model
 * thinks well about what lies in what, and leaves room from the start for what comes later. It stands still while the same parts move.
 */
export function camerasOf(stage: BenchStage, poses: readonly Poses[]): readonly Camera[] {
  return stage.beats.map((beat, index) => {
    const head = beat.number === undefined ? HEAD : HEAD_UNDER_NUMBER;
    const room = roomOf(stage, runAround(stage, poses, index));
    if (room === null) return WHOLE;
    const whole = cameraOn(room, head, { filled: 1, least: 0, most: NEAREST });
    const part = stage.parts.find(({ id }) => id === beat.close);
    const pose = part === undefined ? undefined : poses[index]?.get(part.id);
    if (part === undefined || !isShown(pose)) return whole;
    const [least, most] = [whole.zoom * CLOSER.least, whole.zoom * CLOSER.most];
    return cameraOn(needed(part, boundsAt(part, pose)), head, { filled: FILLED_BY_ONE_PART, least, most });
  });
}
