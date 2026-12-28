import { box, cuts, dot, line, ring, shape, type Gouge, type Spot } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import { drawDaylight, drawLampGlow, drawSkirting, drawWall, drawWindow, type Opening } from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip } from './strip.js';

const WINDOW: Opening = { x: 34, y: -250, width: 86, height: 120, arched: false, panes: [3, 4] };

/** A flask, a tall cylinder or a bottle with a stopper, standing on a shelf at `foot`. */
function glassware(sheet: Pen, { palette }: PlaceView, [x, foot]: Spot, kind: number): void {
  const { middle, wallCut } = palette;
  if (kind === 0) {
    shape(
      sheet,
      [
        [x - 11, foot],
        [x - 3, foot - 17],
        [x - 3, foot - 28],
        [x + 3, foot - 28],
        [x + 3, foot - 17],
        [x + 11, foot],
      ],
      middle,
      0.2,
    );
    cuts(sheet, wallCut, [[x - 7, foot - 6, 14, 0.9]]);
  } else if (kind === 1) {
    dot(sheet, x, foot - 10, 10, middle);
    box(sheet, x - 2.6, foot - 31, 5.2, 14, middle, 0.1);
    cuts(sheet, wallCut, [[x - 7, foot - 13, 8, 1.2, -1]]);
  } else {
    box(sheet, x - 6, foot - 22, 12, 22, middle, 0.6);
    box(sheet, x - 3, foot - 29, 6, 8, middle, 0.2);
    box(sheet, x - 4, foot - 17, 8, 8, wallCut, 0.2);
  }
}

function shelf(sheet: Pen, view: PlaceView, { x, y, width }: { x: number; y: number; width: number }): void {
  box(sheet, x, y, width, 5, view.palette.middle, 0.2);
  const next = series(x - y);
  for (let at = x + 18; at < x + width - 12; at += 26 + next() * 12)
    glassware(sheet, view, [at, y], Math.floor(next() * 3));
}

/** A blackboard with a figure and some working chalked on it. */
function blackboard(sheet: Pen, { palette }: PlaceView, x: number): void {
  const { far, middle, wall } = palette;
  box(sheet, x - 6, -240, 152, 104, far, 0.2);
  box(sheet, x, -234, 140, 92, middle, 0.2);
  ring(sheet, x + 36, -192, 22, 1.4, wall);
  line(
    sheet,
    [
      [x + 14, -192],
      [x + 58, -192],
      [x + 36, -214],
      [x + 14, -192],
    ],
    wall,
    1.1,
  );
  const writing: Gouge[] = [];
  const next = series(x + 1);
  for (let row = 0; row < 5; row += 1) {
    for (let at = x + 72; at < x + 126; at += 9 + next() * 8)
      writing.push([at, -216 + row * 15, 4 + next() * 7, 1, next() * 0.5 - 0.25]);
  }
  cuts(sheet, wall, writing);
  box(sheet, x - 2, -137, 144, 4, far, 0.1);
}

function benches(sheet: Pen, view: PlaceView): void {
  const { wallCut, middle } = view.palette;
  // Glazed tiles to shoulder height.
  const joints: Gouge[] = [];
  for (let y = -16; y > -112; y -= 16) joints.push([2, y, STRIP - 4, 0.7]);
  for (let x = 10; x < STRIP - 6; x += 16) joints.push([x, -4, 108, 0.6, -Math.PI / 2]);
  cuts(sheet, wallCut, joints);
  box(sheet, 0, -117, STRIP + 2, 5, middle, 0.2);
  drawWindow(sheet, view, WINDOW);
  shelf(sheet, view, { x: 144, y: -214, width: 118 });
  shelf(sheet, view, { x: 158, y: -156, width: 104 });
  blackboard(sheet, view, 290);
  shelf(sheet, view, { x: 468, y: -200, width: 128 });
  shelf(sheet, view, { x: 632, y: -196, width: 148 });
  // A pipe and its tap.
  line(
    sheet,
    [
      [618, -310],
      [618, -130],
      [590, -130],
    ],
    middle,
    4,
  );
  ring(sheet, 618, -172, 8, 2.4, middle);
  drawSkirting(sheet, view, 9);
}

/** A laboratory: tiled walls, shelves of glass and a chalked blackboard. */
export const laboratory: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `laboratory ${light}`, top: -314 }, pan * 0.5, (sheet) => benches(sheet, view));
    roll(pan * 0.5, (left) => {
      drawDaylight(pen, view, left + WINDOW.x, { y: -122, width: WINDOW.width });
      drawLampGlow(pen, view, left + 280, -190);
    });
  },
  ground: 'bare',
};
