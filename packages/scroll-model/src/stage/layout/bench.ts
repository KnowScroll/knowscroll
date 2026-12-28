import { boundsOf, type Point, type Stroke } from '../drawing.js';
import type { BenchBeat, BenchStage } from '../language.js';
import type { BenchFrame, Camera, MapSpot } from './frame.js';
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
}
interface Moment {
  readonly beat: BenchBeat;
  readonly poses: ReadonlyMap<string, Pose>;
  readonly camera: Camera;
}
export interface PreparedBench {
  readonly stage: BenchStage;
  readonly thread: string;
  readonly middles: ReadonlyMap<string, MapSpot>;
  readonly moments: readonly Moment[];
}

function middleOf(strokes: readonly Stroke[]): MapSpot {
  const { left, right, top, bottom } = boundsOf(strokes);
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}
const START: Pose = { dx: 0, dy: 0, turn: 0, shown: 1, points: null };
const onStage = (spot: MapSpot): MapSpot => ({ x: ORIGIN.x + spot.x * UNIT, y: ORIGIN.y + spot.y * UNIT });

function cameraOn(spot: MapSpot | undefined): Camera {
  if (spot === undefined) return WHOLE;
  const at = onStage(spot);
  return { x: clamp(at.x, 118, STAGE_WIDTH - 118), y: clamp(at.y, -290, -118), zoom: 1.75 };
}

export function prepareBench(stage: BenchStage, thread: string): PreparedBench {
  const middles = new Map(stage.parts.map((part) => [part.id, middleOf(part.strokes)]));
  const poses = new Map(
    stage.parts.map((part) => [part.id, { ...START, shown: part.hidden === true ? 0 : 1 } as Pose]),
  );
  const moments = stage.beats.map((beat): Moment => {
    for (const move of beat.moves ?? []) {
      const pose = poses.get(move.part) ?? START;
      switch (move.do) {
        case 'slide':
          poses.set(move.part, { ...pose, dx: move.right, dy: move.down });
          break;
        case 'turn':
          poses.set(move.part, { ...pose, turn: move.degrees });
          break;
        case 'bend':
          poses.set(move.part, { ...pose, points: move.points });
          break;
        case 'show':
          poses.set(move.part, { ...pose, shown: 1 });
          break;
        case 'hide':
          poses.set(move.part, { ...pose, shown: 0 });
          break;
      }
    }
    const middle = beat.close === undefined ? undefined : middles.get(beat.close);
    const pose = beat.close === undefined ? undefined : poses.get(beat.close);
    const target = middle && pose ? { x: middle.x + pose.dx, y: middle.y + pose.dy } : undefined;
    return { beat, poses: new Map(poses), camera: cameraOn(target) };
  });
  return { stage, thread, middles, moments };
}

/** A line on its way from one course to another. The checker sees to it that both have the same number of points. */
function bent(strokes: readonly Stroke[], from: Pose, to: Pose, share: number): readonly Stroke[] {
  if (from.points === null && to.points === null) return strokes;
  return strokes.map((stroke) => {
    if (stroke.draw !== 'line') return stroke;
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
    parts: bench.stage.parts.map((part) => {
      const from = before.poses.get(part.id) ?? START;
      const to = after.poses.get(part.id) ?? START;
      return {
        id: part.id,
        strokes: bent(part.strokes, from, to, share),
        dx: mix(from.dx, to.dx, share),
        dy: mix(from.dy, to.dy, share),
        turn: mix(from.turn, to.turn, share),
        pivot: bench.middles.get(part.id) ?? { x: 50, y: 50 },
        alpha: mix(from.shown, to.shown, share),
        thread: part.id === bench.thread,
      };
    }),
    label: swap(before, after, share, labelAt),
    number: swap(before, after, share, (moment, alpha) => bigNumber(moment.beat.number, alpha)),
  };
}
