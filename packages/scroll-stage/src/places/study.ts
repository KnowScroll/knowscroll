import { box, cuts, shape, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll } from './ground.js';
import { drawDaylight, drawLampGlow, drawSkirting, drawWall, drawWindow, type Opening } from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip } from './strip.js';

const WINDOW: Opening = { x: 356, y: -250, width: 72, height: 170, arched: true, panes: [3, 5] };
const SHELF = 42;

/** A bookcase from the floor to its cornice, every shelf full, the books leaning here and there. */
function bookcase(sheet: Pen, { palette }: PlaceView, { x, width }: { x: number; width: number }): void {
  const { far, middle, wall, wallCut } = palette;
  const next = series(x + 5);
  const top = -6 * SHELF - 18;
  box(sheet, x, top, width, -top, middle, 0.2);
  box(sheet, x + 6, top + 8, width - 12, -top - 18, wall, 0.2);
  const bands: Gouge[] = [];
  for (let shelf = 0; shelf < 6; shelf += 1) {
    const foot = -10 - shelf * SHELF;
    let at = x + 7;
    while (at < x + width - 14) {
      const thick = 5 + next() * 7;
      const tall = 24 + next() * 12;
      const colour = next() > 0.62 ? middle : far;
      if (next() > 0.93) {
        shape(
          sheet,
          [
            [at, foot],
            [at + 12, foot - tall + 2],
            [at + 12 + thick * 0.8, foot - tall + 6],
            [at + thick * 0.9, foot],
          ],
          colour,
          0.2,
        );
        at += 14 + thick;
        continue;
      }
      box(sheet, at, foot - tall, thick - 1, tall, colour, 0.2);
      bands.push([at + 0.6, foot - tall + 6, thick - 2.4, 0.7], [at + 0.6, foot - 6, thick - 2.4, 0.6]);
      at += thick;
    }
    box(sheet, x + 4, foot, width - 8, 4, middle, 0.1);
  }
  cuts(sheet, wallCut, bands);
  box(sheet, x - 6, top - 10, width + 12, 12, middle, 0.2);
  cuts(sheet, wallCut, [[x - 4, top - 6.6, width + 8, 1.1]]);
}

function library(sheet: Pen, view: PlaceView): void {
  bookcase(sheet, view, { x: 12, width: 160 });
  bookcase(sheet, view, { x: 184, width: 134 });
  drawWindow(sheet, view, WINDOW);
  bookcase(sheet, view, { x: 468, width: 148 });
  bookcase(sheet, view, { x: 632, width: 172 });
  drawSkirting(sheet, view, 9);
}

/** A room full of books: case after case up the walls, and one tall window. */
export const study: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `study ${light}`, top: -302 }, pan * 0.5, (sheet) => library(sheet, view));
    roll(pan * 0.5, (left) => {
      drawDaylight(pen, view, left + WINDOW.x, { y: -70, width: WINDOW.width });
      drawLampGlow(pen, view, left + 250, -160);
    });
  },
  ground: 'bare',
};
