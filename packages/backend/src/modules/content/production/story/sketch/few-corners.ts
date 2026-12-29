import type { Path, Spot } from './replay.js';

/** A corner that lies closer than this to the line without it is not missed. */
const UNSEEN = 0.45;

function offLine([x, y]: Spot, [fromX, fromY]: Spot, [toX, toY]: Spot): number {
  const [dx, dy] = [toX - fromX, toY - fromY];
  const long = Math.hypot(dx, dy);
  if (long < 0.01) return Math.hypot(x - fromX, y - fromY);
  return Math.abs(dx * (y - fromY) - dy * (x - fromX)) / long;
}

/** The corners of one course that matter: of each stretch the one furthest out, as long as somebody would miss it. */
function needed(path: Path, keep: Set<number>, from: number, to: number): void {
  const [start, end] = [path[from], path[to]];
  if (start === undefined || end === undefined) return;
  let worst = { index: -1, far: UNSEEN };
  for (let index = from + 1; index < to; index += 1) {
    const spot = path[index];
    const far = spot === undefined ? 0 : offLine(spot, start, end);
    if (far > worst.far) worst = { index, far };
  }
  if (worst.index < 0) return;
  keep.add(worst.index);
  needed(path, keep, from, worst.index);
  needed(path, keep, worst.index, to);
}

/** The courses of one line in all its pictures, with the same corners taken out of each, so that it can still move from one to the next. */
export function withFewCorners(courses: readonly Path[]): readonly Path[] {
  const last = (courses[0]?.length ?? 0) - 1;
  const keep = new Set([0, last]);
  // A closed course begins where it ends, so it is taken in halves.
  const half = Math.floor(last / 2);
  if (last > 2) keep.add(half);
  for (const path of courses) {
    needed(path, keep, 0, last > 2 ? half : last);
    if (last > 2) needed(path, keep, half, last);
  }
  return courses.map((path) => path.filter((_, index) => keep.has(index)));
}
