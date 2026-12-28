import type { Point, Stroke } from '../drawing.js';
import type { BenchBeat, BenchPart, BenchStage, BoxSize, Move } from '../language.js';
import { PIECES } from '../pieces/index.js';
import { boundsOfPart, fittedSize, riseOf } from './bench-part.js';
import type { BenchFrame, BenchPartFrame, Camera, MapSpot } from './frame.js';
import { clamp, ease, mix, STAGE_WIDTH } from './measure.js';
import { bigNumber, groundLabel, swap } from './words.js';

/** One unit of the sheet of 100 by 100, and where the sheet hangs. */
const UNIT = 3.3;
const ORIGIN: MapSpot = { x: (STAGE_WIDTH - 100 * UNIT) / 2, y: -346 };
const WHOLE: Camera = { x: STAGE_WIDTH / 2, y: ORIGIN.y + 50 * UNIT, zoom: 1 };

/** Where one part is by now. */
interface Pose {
  readonly dx: number;
  readonly dy: number;
  readonly turn: number;
  readonly shown: number;
  /** A line that has been bent takes these points. */
  readonly points: readonly Point[] | null;
  /** The box and the state of a ready piece; a drawn part has neither. */
  readonly size: BoxSize | null;
  readonly state: string;
}
interface Moment {
  readonly beat: BenchBeat;
  readonly poses: ReadonlyMap<string, Pose>;
  readonly camera: Camera;
}
type Pair = readonly [before: Moment, after: Moment];
export interface PreparedBench {
  readonly stage: BenchStage;
  readonly thread: string;
  readonly middles: ReadonlyMap<string, MapSpot>;
  readonly moments: readonly Moment[];
}

function middleOf(part: BenchPart): MapSpot {
  const { left, right, top, bottom } = boundsOfPart(part);
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}
const START: Pose = { dx: 0, dy: 0, turn: 0, shown: 1, points: null, size: null, state: '' };
function startOf(part: BenchPart): Pose {
  const shown = part.hidden === true ? 0 : 1;
  if ('strokes' in part) return { ...START, shown };
  return { ...START, shown, size: part.size, state: part.state ?? PIECES[part.is].states[0] };
}
const onStage = (spot: MapSpot): MapSpot => ({ x: ORIGIN.x + spot.x * UNIT, y: ORIGIN.y + spot.y * UNIT });

function cameraOn(spot: MapSpot | undefined): Camera {
  if (spot === undefined) return WHOLE;
  const at = onStage(spot);
  return { x: clamp(at.x, 118, STAGE_WIDTH - 118), y: clamp(at.y, -290, -118), zoom: 1.75 };
}

function afterMove(pose: Pose, move: Move): Pose {
  switch (move.do) {
    case 'slide':
      return { ...pose, dx: move.right, dy: move.down };
    case 'turn':
      return { ...pose, turn: move.degrees };
    case 'bend':
      return { ...pose, points: move.points };
    case 'grow':
      return { ...pose, size: move.size };
    case 'become':
      return { ...pose, state: move.state };
    case 'show':
      return { ...pose, shown: 1 };
    case 'hide':
      return { ...pose, shown: 0 };
  }
}

export function prepareBench(stage: BenchStage, thread: string): PreparedBench {
  const middles = new Map(stage.parts.map((part) => [part.id, middleOf(part)]));
  const poses = new Map(stage.parts.map((part) => [part.id, startOf(part)]));
  const moments = stage.beats.map((beat): Moment => {
    for (const move of beat.moves ?? []) poses.set(move.part, afterMove(poses.get(move.part) ?? START, move));
    const middle = beat.close === undefined ? undefined : middles.get(beat.close);
    const pose = beat.close === undefined ? undefined : poses.get(beat.close);
    const target = middle && pose ? { x: middle.x + pose.dx, y: middle.y + pose.dy } : undefined;
    return { beat, poses: new Map(poses), camera: cameraOn(target) };
  });
  return { stage, thread, middles, moments };
}

/** A drawn shape on its way from one course to another. The checker sees to it that both have the same number of points. */
function bent(strokes: readonly Stroke[], from: Pose, to: Pose, share: number): readonly Stroke[] {
  if (from.points === null && to.points === null) return strokes;
  return strokes.map((stroke) => {
    if (!('points' in stroke)) return stroke;
    const start = from.points ?? stroke.points;
    const end = to.points ?? stroke.points;
    return {
      ...stroke,
      points: end.map((point, index): Point => {
        const first = start[index] ?? point;
        return [mix(first[0], point[0], share), mix(first[1], point[1], share)];
      }),
    };
  });
}

/** One part on its way from one pose to the next. */
function partAt(
  bench: PreparedBench,
  part: BenchPart,
  order: number,
  [before, after]: Pair,
  share: number,
): BenchPartFrame {
  const from = before.poses.get(part.id) ?? START;
  const to = after.poses.get(part.id) ?? START;
  const at = {
    id: part.id,
    dx: mix(from.dx, to.dx, share),
    dy: mix(from.dy + riseOf(part, from.size), to.dy + riseOf(part, to.size), share),
    turn: mix(from.turn, to.turn, share),
    pivot: bench.middles.get(part.id) ?? { x: 50, y: 50 },
    alpha: mix(from.shown, to.shown, share),
    thread: part.id === bench.thread,
  };
  if ('strokes' in part) return { ...at, kind: 'drawn', strokes: bent(part.strokes, from, to, share) };
  const start = fittedSize(part.is, from.size ?? part.size);
  const end = fittedSize(part.is, to.size ?? part.size);
  return {
    ...at,
    kind: 'piece',
    name: part.is,
    turn: at.turn + (part.turn ?? 0),
    width: mix(start[0], end[0], share),
    height: mix(start[1], end[1], share),
    state: { from: from.state, to: to.state, share },
    seed: order + 1,
  };
}

export function benchAt(bench: PreparedBench, position: number): BenchFrame {
  const last = bench.moments.length - 1;
  const inside = clamp(position, 0, last);
  const index = Math.min(Math.floor(inside), last);
  const before = bench.moments[index];
  const after = bench.moments[Math.min(index + 1, last)];
  if (before === undefined || after === undefined) throw new Error('a bench without beats');
  const share = ease((inside - index - 0.12) / 0.76);
  const camera: Camera = {
    x: mix(before.camera.x, after.camera.x, share),
    y: mix(before.camera.y, after.camera.y, share),
    zoom: Math.exp(mix(Math.log(before.camera.zoom), Math.log(after.camera.zoom), share)),
  };
  const labelAt = ({ beat, poses }: Moment, alpha: number): BenchFrame['label'] => {
    const middle = bench.middles.get(beat.label?.on ?? '');
    if (beat.label === undefined || middle === undefined) return null;
    const pose = poses.get(beat.label.on) ?? START;
    const spot = onStage({ x: middle.x + pose.dx, y: middle.y + pose.dy });
    const to = {
      x: STAGE_WIDTH / 2 + (spot.x - camera.x) * camera.zoom,
      y: WHOLE.y + (spot.y - camera.y) * camera.zoom,
    };
    const words = groundLabel(beat.label.text, to.x, alpha);
    return words === null ? null : { ...words, to };
  };
  return {
    kind: 'bench',
    sheet: bench.stage.sheet,
    origin: ORIGIN,
    unit: UNIT,
    camera,
    parts: bench.stage.parts.map((part, order) => partAt(bench, part, order, [before, after], share)),
    label: swap(before, after, share, labelAt),
    number: swap(before, after, share, (moment, alpha) => bigNumber(moment.beat.number, alpha)),
  };
}
