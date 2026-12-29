import type { Bounds } from '../drawing.js';
import type { BenchBeat, BenchPart, BenchStage } from '../language.js';
import { inPicture, isShown, MIDDLE_OF_BENCH } from './bench-camera.js';
import { boundsAt } from './bench-part.js';
import type { Pose, Poses } from './bench-pose.js';
import { headOf } from './camera.js';
import type { BenchFrame, Camera, MapSpot } from './frame.js';
import { clamp, STAGE_WIDTH } from './measure.js';
import { groundLabel, LABEL_SIZE, NAME_GAP, NAME_SIDE, nameWidth } from './words.js';

/** The name of a part, and where the thin line from it touches the part. */
export type PartName = NonNullable<BenchFrame['label']>;

/** How high the little sheet of a name is. */
const HIGH = 27;
const LOWEST = -6;
/** From the middle of the little sheet down to the foot of the letters. */
const FOOT_OF_WORD = 6;

type Way = 'right' | 'left' | 'above' | 'below';
const WAYS: readonly Way[] = ['right', 'left', 'above', 'below'];

const middleOf = ({ left, right, top, bottom }: Bounds): MapSpot => ({ x: (left + right) / 2, y: (top + bottom) / 2 });
const around = ({ x, y }: MapSpot, width: number): Bounds => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - HIGH / 2,
  bottom: y + HIGH / 2,
});
const meet = (one: Bounds, other: Bounds): boolean =>
  one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom;

/** The nearest place on this side of `beside` for a word of this width. */
function next(way: Way, spot: MapSpot, beside: Bounds, width: number): MapSpot {
  switch (way) {
    case 'right':
      return { ...spot, x: beside.right + NAME_GAP + width / 2 };
    case 'left':
      return { ...spot, x: beside.left - NAME_GAP - width / 2 };
    case 'above':
      return { ...spot, y: beside.top - NAME_GAP - HIGH / 2 };
    case 'below':
      return { ...spot, y: beside.bottom + NAME_GAP + HIGH / 2 };
  }
}

/** Goes from the part to one side until no other part is in the way. */
function free(way: Way, target: Bounds, others: readonly Bounds[], width: number): MapSpot {
  let spot = next(way, middleOf(target), target, width);
  for (let step = 0; step < others.length; step += 1) {
    const box = around(spot, width);
    const inTheWay = others.find((other) => meet(box, other));
    if (inTheWay === undefined) return spot;
    spot = next(way, spot, inTheWay, width);
  }
  return spot;
}

/** Where the line meets the part: at the point of a drawn line that is nearest to the name, or in the middle of the side that faces it. */
function touch(part: BenchPart, pose: Pose, target: Bounds, name: MapSpot, seen: (bounds: Bounds) => Bounds): MapSpot {
  const stroke = 'strokes' in part ? part.strokes[0] : undefined;
  const course = stroke !== undefined && 'points' in stroke && pose.turn === 0 ? (pose.points ?? stroke.points) : [];
  const spots = course.map(([x, y]) =>
    middleOf(seen({ left: x + pose.dx, right: x + pose.dx, top: y + pose.dy, bottom: y + pose.dy })),
  );
  const away = ({ x, y }: MapSpot): number => Math.hypot(x - name.x, y - name.y);
  const nearest = spots.reduce<MapSpot | null>(
    (best, spot) => (best === null || away(spot) < away(best) ? spot : best),
    null,
  );
  const [wide, high] = [target.right - target.left, target.bottom - target.top];
  const [inX, inY] = [Math.min(8, wide / 4), Math.min(8, high / 4)];
  return (
    nearest ?? {
      x: clamp(name.x, target.left + inX, target.right - inX),
      y: clamp(name.y, target.top + inY, target.bottom - inY),
    }
  );
}

/**
 * The name of a part stands beside it, on the side where the way is shortest. When the parts leave no room anywhere, it stands on the dark
 * ground, where nothing is ever drawn.
 */
export function nameOf(stage: BenchStage, beat: BenchBeat, poses: Poses, camera: Camera): PartName | null {
  const { label } = beat;
  const part = stage.parts.find(({ id }) => id === label?.on);
  const pose = part === undefined ? undefined : poses.get(part.id);
  if (label === undefined || part === undefined || !isShown(pose)) return null;
  const seen = (bounds: Bounds): Bounds => throughCamera(inPicture(bounds), camera);
  const whole = seen(boundsAt(part, pose));
  const target = { ...whole, left: Math.max(whole.left, 0), right: Math.min(whole.right, STAGE_WIDTH) };
  const others = stage.parts.flatMap((each) => {
    const its = poses.get(each.id);
    return each.id === part.id || !isShown(its) ? [] : [seen(boundsAt(each, its))];
  });
  const width = nameWidth(label.text);
  const fits = (spot: MapSpot): boolean => {
    const box = around(spot, width);
    const inside =
      box.left >= NAME_SIDE &&
      box.right <= STAGE_WIDTH - NAME_SIDE &&
      box.top >= headOf(beat.number) &&
      box.bottom <= LOWEST;
    return inside && !others.some((other) => meet(box, other));
  };
  const from = middleOf(target);
  const far = (spot: MapSpot): number => {
    const box = around(spot, width);
    return Math.max(target.left - box.right, box.left - target.right, target.top - box.bottom, box.top - target.bottom);
  };
  const best = WAYS.map((way) => free(way, target, others, width))
    .filter(fits)
    .sort((one, other) => far(one) - far(other))[0];
  if (best === undefined) {
    const words = groundLabel(label.text, from.x, 1);
    return words === null ? null : { ...words, on: 'ground', to: touch(part, pose, target, { x: from.x, y: 0 }, seen) };
  }
  const words = { text: label.text, x: best.x, y: best.y + FOOT_OF_WORD, size: LABEL_SIZE, alpha: 1 };
  return { ...words, on: 'sheet', to: touch(part, pose, target, best, seen) };
}

const { x: midX, y: midY } = MIDDLE_OF_BENCH;
const spotThrough = ({ x, y }: MapSpot, camera: Camera): MapSpot => ({
  x: midX + (x - camera.x) * camera.zoom,
  y: midY + (y - camera.y) * camera.zoom,
});
function throughCamera({ left, right, top, bottom }: Bounds, camera: Camera): Bounds {
  const [from, to] = [spotThrough({ x: left, y: top }, camera), spotThrough({ x: right, y: bottom }, camera)];
  return { left: from.x, right: to.x, top: from.y, bottom: to.y };
}

/** The name while the camera is on its way: it stays beside its part. A name on the ground stays on the ground. */
export function nameSeenFrom(name: PartName, own: Camera, now: Camera, alpha: number): PartName {
  const moved = ({ x, y }: MapSpot): MapSpot =>
    spotThrough({ x: own.x + (x - midX) / own.zoom, y: own.y + (y - midY) / own.zoom }, now);
  const words = name.on === 'ground' ? {} : moved(name);
  return { ...name, ...words, to: moved(name.to), alpha };
}
