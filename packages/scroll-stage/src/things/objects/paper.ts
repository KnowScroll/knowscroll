import { line, type Spot } from '../../pen/marks.js';
import { ramp } from '../../pen/numbers.js';
import { INK } from '../../pen/tones.js';
import { stuffOf, threadGlow } from '../kit.js';
import type { DrawThing } from '../look.js';
import { PAPERS } from './paper-looks.js';
import { sheetOf } from './paper-sheet.js';

/** The jagged way down the sheet along which it is torn: across, and how far up as a share of its height. */
const TEAR: readonly Spot[] = [
  [4, 1],
  [2, 0.82],
  [-5, 0.72],
  [1, 0.63],
  [-6, 0.52],
  [3, 0.43],
  [-2, 0.34],
  [5, 0.24],
  [-3, 0.14],
  [0, 0],
];

/** A sheet of one of five kinds, blank, filled in line by line, or torn down the middle and its halves fallen apart. */
export const paper: DrawThing = (pen, look) => {
  const kind = PAPERS[look.look] ?? PAPERS.page!;
  const sheet = sheetOf(look);
  threadGlow(pen, stuffOf(look), 0, -42, 66);
  const torn = ramp(0, 1, look.is('torn'));
  if (torn <= 0.01) {
    kind.draw(pen, sheet);
    return;
  }
  const edge: readonly Spot[] = TEAR.map(([x, up]) => [x, -up * kind.top]);
  for (const side of [-1, 1]) {
    pen.save();
    pen.translate(side * torn * 5, 0);
    pen.rotate(side * torn * 0.09);
    pen.beginPath();
    pen.moveTo(side * 60, -100);
    pen.lineTo(4, -100);
    for (const spot of edge) pen.lineTo(...spot);
    pen.lineTo(0, 4);
    pen.lineTo(side * 60, 4);
    pen.closePath();
    pen.clip();
    kind.draw(pen, sheet);
    line(pen, edge, INK, 1.8 * torn);
    pen.restore();
  }
};
