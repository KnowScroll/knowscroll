import type { Point } from '../drawing.js';
import type { BenchPart, BenchStage, BoxSize, Move } from '../language.js';
import { PIECES } from '../pieces/index.js';

/** Where one part is by now. */
export interface Pose {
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
/** Every part of a bench at one moment. */
export type Poses = ReadonlyMap<string, Pose>;

export const START: Pose = { dx: 0, dy: 0, turn: 0, shown: 1, points: null, size: null, state: '' };
function startOf(part: BenchPart): Pose {
  const shown = part.hidden === true ? 0 : 1;
  if ('strokes' in part) return { ...START, shown };
  return { ...START, shown, size: part.size, state: part.state ?? PIECES[part.is].states[0] };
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

/** Where every part is at every moment. A part stays where a moment left it. */
export function posesOf(stage: BenchStage): readonly Poses[] {
  const poses = new Map(stage.parts.map((part) => [part.id, startOf(part)]));
  return stage.beats.map(({ moves = [] }) => {
    for (const move of moves) poses.set(move.part, afterMove(poses.get(move.part) ?? START, move));
    return new Map(poses);
  });
}
