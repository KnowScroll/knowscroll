import { PIECES, type BenchPart, type BenchStage, type Point } from '@knowscroll/scroll-model/stage';

type Move = NonNullable<BenchStage['beats'][number]['moves']>[number];

const between = (from: Point, to: Point, share: number): Point => [
  Math.round((from[0] + (to[0] - from[0]) * share) * 10) / 10,
  Math.round((from[1] + (to[1] - from[1]) * share) * 10) / 10,
];

/** The same course with another number of points, at equal distances along it. An outline comes back to where it began. */
export function measuredOut(course: readonly Point[], count: number, closed: boolean): Point[] {
  const first = course[0];
  if (first === undefined) return [];
  const round = closed ? [...course, first] : [...course];
  const ends = round.slice(1);
  const lengths = ends.map((end, index) =>
    Math.hypot(end[0] - (round[index]?.[0] ?? 0), end[1] - (round[index]?.[1] ?? 0)),
  );
  const whole = lengths.reduce((sum, length) => sum + length, 0);
  const step = whole / (closed ? count : count - 1);
  return Array.from({ length: count }, (_, index) => {
    let left = step * index;
    for (const [at, end] of ends.entries()) {
      const length = lengths[at] ?? 0;
      if (left <= length) return between(round[at] ?? first, end, length === 0 ? 0 : left / length);
      left -= length;
    }
    return round.at(-1) ?? first;
  });
}

/** What a move means for this part, or null when it means nothing: a state that the piece does not have. */
function possible(part: BenchPart | undefined, move: Move): Move | null {
  if (part === undefined) return move;
  if (move.do === 'become' && 'is' in part)
    return (PIECES[part.is].states as readonly string[]).includes(move.state) ? move : null;
  if (move.do !== 'bend' || !('strokes' in part)) return move;
  const drawn = part.strokes.filter((stroke) => 'points' in stroke);
  const [only] = drawn;
  if (only === undefined || drawn.length > 1 || only.points.length === move.points.length) return move;
  return { ...move, points: measuredOut(move.points, only.points.length, only.draw !== 'line') };
}

/**
 * A paragraph has one picture: the last state of every part. What a writer lets come and go within one paragraph would never be seen, so
 * it stays until the next one.
 */
function seenForAWhile(beats: readonly (readonly Move[])[]): Move[][] {
  let late: Move[] = [];
  return beats.map((moves) => {
    const shownAt = (part: string): number => moves.findIndex((move) => move.do === 'show' && move.part === part);
    const passing = moves.filter(
      (move, index) => move.do === 'hide' && shownAt(move.part) !== -1 && shownAt(move.part) < index,
    );
    const from = late.filter(({ part }) => shownAt(part) === -1);
    late = passing;
    return [...from, ...moves.filter((move) => !passing.includes(move))];
  });
}

/** Moves as they can be: a model draws the new course of a wire well and counts its points badly. */
export function withPossibleMoves(stage: BenchStage): BenchStage {
  const parts = new Map(stage.parts.map((part) => [part.id, part]));
  const moves = seenForAWhile(
    stage.beats.map((beat) => (beat.moves ?? []).flatMap((move) => possible(parts.get(move.part), move) ?? [])),
  );
  return {
    ...stage,
    beats: stage.beats.map(({ moves: _, ...beat }, index) => {
      const kept = moves[index] ?? [];
      return kept.length === 0 ? beat : { ...beat, moves: kept };
    }),
  };
}
