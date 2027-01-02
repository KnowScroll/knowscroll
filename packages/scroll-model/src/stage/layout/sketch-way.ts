import { mix } from './measure.js';

export type Spot = readonly [x: number, y: number];
export type Path = readonly Spot[];
/** Where the paths of a mark are, a share of the way from one paragraph to the next. */
export type Way = (share: number) => readonly Path[];

/** Two courses that differ by less than this, after turning, are the same thing turned. */
const SAME = 0.8;
/** A turn smaller than this looks the same when its points go straight. */
const LEAST_TURN = 0.1;

const middleOf = (spots: Path): Spot => {
  const sum = spots.reduce<Spot>(([x, y], spot) => [x + spot[0], y + spot[1]], [0, 0]);
  return [sum[0] / spots.length, sum[1] / spots.length];
};
const turned = ([x, y]: Spot, [aroundX, aroundY]: Spot, angle: number): Spot => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [aroundX + (x - aroundX) * cos - (y - aroundY) * sin, aroundY + (x - aroundX) * sin + (y - aroundY) * cos];
};

interface Turn {
  readonly around: Spot;
  readonly angle: number;
}
/**
 * The turn that brings one course onto the other, if a turn does: a wheel, a lever, a door. Each spoke of a wheel is a mark of its own, and all
 * of them get the same middle here, so the wheel stays whole on its way.
 */
function turnBetween(from: Path, to: Path): Turn | null {
  const [start, end] = [middleOf(from), middleOf(to)];
  let along = 0;
  let sideways = 0;
  from.forEach(([x, y], index) => {
    const [toX, toY] = to[index] ?? end;
    const [a, b, c, d] = [x - start[0], y - start[1], toX - end[0], toY - end[1]];
    along += a * c + b * d;
    sideways += a * d - b * c;
  });
  const angle = Math.atan2(sideways, along);
  if (Math.abs(angle) < LEAST_TURN) return null;
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const far = 1 / (2 * Math.tan(angle / 2));
  const around: Spot = [start[0] + dx / 2 - dy * far, start[1] + dy / 2 + dx * far];
  const fits = from.every((spot, index) => {
    const [x, y] = turned(spot, around, angle);
    const [toX, toY] = to[index] ?? end;
    return Math.hypot(x - toX, y - toY) < SAME;
  });
  return fits ? { around, angle } : null;
}

const straight = (from: Path, to: Path, share: number): Path =>
  from.map(([x, y], index): Spot => {
    const [toX, toY] = to[index] ?? [x, y];
    return [mix(x, toX, share), mix(y, toY, share)];
  });

/** How a mark goes from one course to the next, or null when the two are not one thing in two places. */
export function wayBetween(from: readonly Path[] | null, to: readonly Path[] | null): Way | null {
  if (from === null || to === null || from.length !== to.length) return null;
  if (from.some((path, index) => path.length !== to[index]?.length)) return null;
  const turn = turnBetween(from.flat(), to.flat());
  if (turn === null) return (share) => from.map((path, index) => straight(path, to[index] ?? path, share));
  return (share) => from.map((path) => path.map((spot) => turned(spot, turn.around, turn.angle * share)));
}
