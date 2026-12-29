import { box, cuts, dot, type Gouge } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll } from './ground.js';
import { drawDaylight, drawLampGlow, drawSkirting, drawWall, drawWindow, type Opening } from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip } from './strip.js';

const WINDOWS: readonly Opening[] = [250, 640].map((x) => ({
  x,
  y: -248,
  width: 76,
  height: 150,
  arched: false,
  panes: [3, 4],
}));
const HOLE = 21;

/** A wall of pigeonholes, most of them stuffed with rolled and folded papers. */
function pigeonholes(sheet: Pen, { palette }: PlaceView, x: number, across: number): void {
  const { far, middle, wall, wallCut } = palette;
  const [top, down] = [-262, 7];
  box(sheet, x, top, across * HOLE + 10, down * HOLE + 12, middle, 0.2);
  for (let row = 0; row < down; row += 1) {
    for (let column = 0; column < across; column += 1) {
      const [left, up] = [x + 6 + column * HOLE, top + 6 + row * HOLE];
      const fate = chance(x + row * 31 + column * 7);
      box(sheet, left, up, HOLE - 3, HOLE - 3, far, 0);
      if (fate < 0.45) box(sheet, left + 2, up + HOLE - 11, HOLE - 7, 7, wall, 0.3);
      else if (fate < 0.75) {
        dot(sheet, left + 6, up + HOLE - 8, 3.6, wall);
        dot(sheet, left + 12, up + HOLE - 7.4, 3, wallCut);
      }
    }
  }
  box(sheet, x - 5, top - 8, across * HOLE + 20, 10, middle, 0.2);
  // Drawers under it, each with its knob.
  const foot = top + down * HOLE + 12;
  box(sheet, x, foot, across * HOLE + 10, -foot - 8, far, 0.2);
  const wide = (across * HOLE + 10) / 3;
  const seams: Gouge[] = [];
  for (let row = 0; row < 3; row += 1) {
    const y = foot + 6 + row * 33;
    seams.push([x + 4, y + 28, across * HOLE + 2, 1]);
    for (let column = 0; column < 3; column += 1) dot(sheet, x + wide * (column + 0.5), y + 13, 2.2, middle);
  }
  cuts(sheet, wallCut, seams);
}

/** A shelf of ledgers, thick and all alike. */
function ledgers(sheet: Pen, { palette }: PlaceView, x: number): void {
  const next = series(x);
  for (const y of [-196, -144]) {
    box(sheet, x, y, 104, 5, palette.middle, 0.2);
    for (let at = x + 4; at < x + 92; at += 12) {
      if (next() < 0.14) continue;
      const tall = 32 + next() * 6;
      box(sheet, at, y - tall, 10, tall, next() > 0.5 ? palette.far : palette.middle, 0.2);
      cuts(sheet, palette.wallCut, [[at + 1.4, y - tall + 7, 7, 1.4]]);
    }
  }
}

function furnish(sheet: Pen, view: PlaceView): void {
  pigeonholes(sheet, view, 18, 10);
  pigeonholes(sheet, view, 392, 9);
  for (const opening of WINDOWS) drawWindow(sheet, view, opening);
  ledgers(sheet, view, 718);
  drawSkirting(sheet, view, 9);
}

/** An office before there were machines in it: pigeonholes, ledgers and tall windows. A clerk's, a lawyer's or a patent office. */
export const oldOffice: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `old-office ${light}`, top: -276 }, pan * 0.5, (sheet) => furnish(sheet, view));
    roll(pan * 0.5, (left) => {
      for (const { x, width } of WINDOWS) drawDaylight(pen, view, left + x, { y: -92, width });
      drawLampGlow(pen, view, left + 360, -170);
    });
  },
  ground: 'bare',
};
