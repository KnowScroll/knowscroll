import { SKETCH_SHEET } from '@knowscroll/scroll-model/stage';
import type { Path, Spot } from './replay.js';

/** How far a spot lies inside each of the four edges of the sheet; below zero it lies outside. */
const EDGES: readonly ((spot: Spot) => number)[] = [
  ([x]) => x,
  ([x]) => SKETCH_SHEET.width - x,
  ([, y]) => y,
  ([, y]) => SKETCH_SHEET.height - y,
];
export const isOnSheet = (spot: Spot): boolean => EDGES.every((inside) => inside(spot) >= 0);

const onWay = ([fromX, fromY]: Spot, [toX, toY]: Spot, share: number): Spot => [
  fromX + (toX - fromX) * share,
  fromY + (toY - fromY) * share,
];

/**
 * The part of a filled outline that lies on the sheet, cut at one edge after the other. A corner outside makes way for the spots where the outline
 * leaves the sheet and comes back, so a box stays a box and begins at the same corner in every picture.
 */
export const outlineOnSheet = (outline: Path): Path =>
  EDGES.reduce<Path>(
    (rest, inside) =>
      rest.flatMap((corner, index) => {
        const here = inside(corner);
        if (here >= 0) return [corner];
        const besides = [rest.at(index - 1) ?? corner, rest[(index + 1) % rest.length] ?? corner];
        return besides
          .filter((beside) => inside(beside) >= 0)
          .map((beside) => onWay(corner, beside, here / (here - inside(beside))));
      }),
    outline,
  );

function stretchOnSheet(from: Spot, to: Spot): readonly Path[] {
  let [start, end] = [0, 1];
  for (const inside of EDGES) {
    const [before, now] = [inside(from), inside(to)];
    if (before < 0 && now < 0) return [];
    if (before < 0) start = Math.max(start, before / (before - now));
    if (now < 0) end = Math.min(end, before / (before - now));
  }
  return start < end ? [[onWay(from, to, start), onWay(from, to, end)]] : [];
}

/** Where a line crosses the sheet. None of its corners lies there, so every crossing is a straight piece of its own. */
export const crossingsOf = (line: Path): readonly Path[] =>
  line.slice(1).flatMap((to, index) => stretchOnSheet(line[index] ?? to, to));
