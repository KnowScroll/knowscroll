import type { Point, Stroke } from '../drawing.js';
import type { BenchBeat, BenchPart, BenchStage } from '../language.js';
import { camerasOf, MIDDLE_OF_BENCH, onStage, ORIGIN, UNIT, WHOLE } from './bench-camera.js';
import { boundsOfPart, fittedSize, riseOf } from './bench-part.js';
import { posesOf, START, type Pose, type Poses } from './bench-pose.js';
import type { BenchFrame, BenchPartFrame, Camera, MapSpot } from './frame.js';
import { clamp, ease, mix } from './measure.js';
import { bigNumber, groundLabel, swap } from './words.js';

interface Moment {
  readonly beat: BenchBeat;
  readonly poses: Poses;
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
export function prepareBench(stage: BenchStage, thread: string): PreparedBench {
  const middles = new Map(stage.parts.map((part) => [part.id, middleOf(part)]));
  const poses = posesOf(stage);
  const cameras = camerasOf(stage, poses);
  const moments = stage.beats.map((beat, index): Moment => ({
    beat,
    poses: poses[index] ?? new Map(),
    camera: cameras[index] ?? WHOLE,
  }));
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
      x: MIDDLE_OF_BENCH.x + (spot.x - camera.x) * camera.zoom,
      y: MIDDLE_OF_BENCH.y + (spot.y - camera.y) * camera.zoom,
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
