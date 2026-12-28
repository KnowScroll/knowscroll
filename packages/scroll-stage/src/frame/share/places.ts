import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { mix, series, TAU } from '../../pen/numbers.js';

/** Where each of the hundred people stands. Number n is inside as long as more than n of the hundred are. */
export const PEOPLE = 100;
/** The middle of the place inside. */
export const MIDDLE = { x: STAGE_WIDTH / 2, y: -131 } as const;

/** How far the place inside reaches: its area grows with the people in it, until the picture is full. */
export function reachOf(part: number): { readonly rx: number; readonly ry: number } {
  const rx = Math.min(186, Math.max(30, 22.5 * Math.sqrt(part)));
  return { rx, ry: Math.min(114, rx * 0.684) };
}

export interface Spot {
  readonly x: number;
  readonly y: number;
}
export interface Place {
  readonly index: number;
  readonly outside: Spot;
  readonly inside: Spot;
  /** Who walks in or out does not start with all the others at once. */
  readonly delay: number;
}

/** Evenly spread from the middle outwards, so that a few people stand close together and more of them fill the edge. */
function insideSpot(index: number, part: number): Spot {
  const angle = index * 2.39996 + 0.6;
  const out = Math.sqrt((index + 0.6) / Math.max(1, part + 0.6));
  const { rx, ry } = reachOf(part);
  return { x: MIDDLE.x + Math.cos(angle) * out * rx * 0.82, y: MIDDLE.y + Math.sin(angle) * out * ry * 0.73 };
}

/** Takes spots at random and keeps those that are free; when it finds none, people stand a little closer. */
function outsideSpots(indexes: readonly number[], part: number, taken: Spot[], distance: number): Map<number, Spot> {
  const next = series(55 + Math.round(part));
  const { rx, ry } = reachOf(part);
  const free = ({ x, y }: Spot, near: number): boolean =>
    // The number stands in the upper left corner.
    !(x < 170 && y < -258) &&
    Math.hypot((x - MIDDLE.x) / (rx + 12), (y - MIDDLE.y - 6) / (ry + 10)) > 1 &&
    taken.every((other) => Math.hypot(other.x - x, (other.y - y) * 1.15) >= near);
  const found = new Map<number, Spot>();
  let near = distance;
  for (const index of indexes) {
    for (let tries = 1; ; tries += 1) {
      const spot = { x: 14 + next() * (STAGE_WIDTH - 28), y: -266 + next() * 258 };
      if (free(spot, near)) {
        taken.push(spot);
        found.set(index, spot);
        break;
      }
      if (tries % 60 === 0) near *= 0.93;
    }
  }
  return found;
}

const range = (from: number, to: number): readonly number[] =>
  Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);

function place(least: number, most: number): readonly Place[] {
  const next = series(least * 101 + most);
  const taken: Spot[] = [];
  const stay = outsideSpots(range(most, PEOPLE), most, taken, 25);
  // Those who walk may start where the place inside will reach later.
  const walk = outsideSpots(range(least, most), least, taken, 21);
  return range(0, PEOPLE).map((index) => {
    const inside = insideSpot(index, most);
    return { index, inside, outside: walk.get(index) ?? stay.get(index) ?? inside, delay: next() * 0.35 };
  });
}

const known = new Map<string, readonly Place[]>();
/** The same two shares always give the same hundred people; finding their spots once is enough. */
export function placesFor(one: number, other: number): readonly Place[] {
  const [least, most] = [Math.min(one, other), Math.max(one, other)];
  const key = `${String(least)} ${String(most)}`;
  const places = known.get(key) ?? place(least, most);
  known.set(key, places);
  return places;
}

export const between = (from: Spot, to: Spot, share: number): Spot => ({
  x: mix(from.x, to.x, share),
  y: mix(from.y, to.y, share),
});

/** Points around the edge, from one angle to another. */
export const along = (from: number, to: number, count: number): readonly number[] =>
  Array.from({ length: count + 1 }, (_, index) => mix(from, to, index / count));

export const WHOLE = TAU;
