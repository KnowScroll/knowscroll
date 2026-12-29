import { boundsAround, type Bounds } from '../drawing.js';
import type { BenchBeat, BenchPart, BenchStage } from '../language.js';
import { PIECES } from '../pieces/index.js';
import { boundsAt } from './bench-part.js';
import type { Pose, Poses } from './bench-pose.js';
import { cameraOn, headOf } from './camera.js';
import type { Camera, MapSpot } from './frame.js';
import { STAGE_MARGIN, STAGE_WIDTH } from './measure.js';
import { NAME_GAP, NAME_SIDE, nameWidth } from './words.js';

/** One unit of the sheet of 100 by 100, and where the sheet hangs. */
export const UNIT = 3.3;
export const ORIGIN: MapSpot = { x: (STAGE_WIDTH - 100 * UNIT) / 2, y: -346 };
/** The point of the picture that the camera brings its target to. */
export const MIDDLE_OF_BENCH: MapSpot = { x: STAGE_WIDTH / 2, y: ORIGIN.y + 50 * UNIT };
export const WHOLE: Camera = { ...MIDDLE_OF_BENCH, zoom: 1 };
export const onStage = (spot: MapSpot): MapSpot => ({ x: ORIGIN.x + spot.x * UNIT, y: ORIGIN.y + spot.y * UNIT });

/** Nearer than this, the lines of a part look like bars. */
const NEAREST = 2;
/** Close to one part: it fills this much of the picture, but the camera comes at least and at most so much nearer than it was. */
const FILLED_BY_ONE_PART = 0.62;
const CLOSER = { least: 1.25, most: 1.8 };

export const isShown = (pose: Pose | undefined): pose is Pose => pose !== undefined && pose.shown > 0;
const shownIn = (stage: BenchStage, poses: Poses): string =>
  stage.parts.flatMap(({ id }) => (isShown(poses.get(id)) ? [id] : [])).join(' ');

/** A key may wait beside the lock before it goes in. Until then it is outside the picture. */
const isOutside = ({ left, right, top, bottom }: Bounds): boolean =>
  left >= 100 || right <= 0 || top >= 100 || bottom <= 0;

/** A strip has no ends: the picture may cut it off, so only its thickness needs room. */
function needed(part: BenchPart, bounds: Bounds): Bounds {
  if (!('is' in part) || PIECES[part.is].strip !== true) return bounds;
  const { left, right, top, bottom } = bounds;
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  return right - left > bottom - top ? { ...bounds, left: x, right: x } : { ...bounds, top: y, bottom: y };
}

/** From the sheet of 100 by 100 to the picture, before any camera. */
export const inPicture = ({ left, right, top, bottom }: Bounds): Bounds => {
  const [from, to] = [onStage({ x: left, y: top }), onStage({ x: right, y: bottom })];
  return { left: from.x, right: to.x, top: from.y, bottom: to.y };
};

/** The room that what is to be seen takes in the picture, over all these moments. */
function roomOf(stage: BenchStage, moments: readonly Poses[]): Bounds | null {
  const all = stage.parts.flatMap((part) =>
    moments.flatMap((poses) => {
      const pose = poses.get(part.id);
      if (!isShown(pose)) return [];
      const bounds = boundsAt(part, pose);
      return isOutside(bounds) ? [] : [inPicture(needed(part, bounds))];
    }),
  );
  return all.length === 0 ? null : boundsAround(all);
}

interface Run {
  readonly beats: readonly BenchBeat[];
  readonly poses: readonly Poses[];
}
/** The moments around this one in which the same parts are to be seen, and all or none of them has a number. */
function runAround(stage: BenchStage, poses: readonly Poses[], index: number): Run {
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
  return { beats: stage.beats.slice(first, last + 1), poses: poses.slice(first, last + 1) };
}

/** Moves the parts to one side when that makes room for the names beside them. They stay as large as they are. */
function besideNames(stage: BenchStage, run: Run, room: Bounds, camera: Camera): Camera {
  const named = run.beats.flatMap(({ label }) => (label === undefined ? [] : [label]));
  const [first] = named;
  if (first === undefined) return camera;
  const needs = Math.max(...named.map(({ text }) => nameWidth(text))) + NAME_GAP + NAME_SIDE;
  const wide = (room.right - room.left) * camera.zoom;
  const there = (STAGE_WIDTH - wide) / 2;
  if (there >= needs || STAGE_WIDTH - wide - STAGE_MARGIN < needs) return camera;
  const part = stage.parts.find(({ id }) => id === first.on);
  const pose = run.poses[run.beats.findIndex(({ label }) => label === first)]?.get(first.on);
  if (part === undefined || pose === undefined) return camera;
  const { left, right } = inPicture(boundsAt(part, pose));
  const isLeft = left + right < room.left + room.right;
  return { ...camera, x: camera.x + ((isLeft ? -1 : 1) * (needs - there)) / camera.zoom };
}

/**
 * Where the camera stands at every moment. It shows all that is there as large as it can, and steps back when a part comes in: a model
 * thinks well about what lies in what, and leaves room from the start for what comes later. It stands still while the same parts move.
 */
export function camerasOf(stage: BenchStage, poses: readonly Poses[]): readonly Camera[] {
  return stage.beats.map((beat, index) => {
    const free = { head: headOf(beat.number), pivot: MIDDLE_OF_BENCH };
    const run = runAround(stage, poses, index);
    const room = roomOf(stage, run.poses);
    if (room === null) return WHOLE;
    const whole = besideNames(stage, run, room, cameraOn(room, { ...free, filled: 1, least: 0, most: NEAREST }));
    const part = stage.parts.find(({ id }) => id === beat.close);
    const pose = part === undefined ? undefined : poses[index]?.get(part.id);
    if (part === undefined || !isShown(pose)) return whole;
    const [least, most] = [whole.zoom * CLOSER.least, whole.zoom * CLOSER.most];
    return cameraOn(inPicture(needed(part, boundsAt(part, pose))), {
      ...free,
      filled: FILLED_BY_ONE_PART,
      least,
      most,
    });
  });
}
