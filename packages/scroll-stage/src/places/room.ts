import { box, cuts, shape, type Gouge } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import { drawDaylight, drawLampGlow, drawSkirting, drawWall, drawWindow, type Opening } from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip } from './strip.js';

const WINDOWS: readonly Opening[] = [36, 540].map((x) => ({
  x,
  y: -238,
  width: 76,
  height: 128,
  arched: false,
  panes: [2, 4],
}));

/** Curtains drawn back and tied. */
function curtains(sheet: Pen, { palette }: PlaceView, { x, y, width, height }: Opening): void {
  for (const side of [-1, 1] as const) {
    const edge = side === -1 ? x - 16 : x + width + 16;
    shape(
      sheet,
      [
        [edge, y - 10],
        [edge - side * 34, y - 10],
        [edge - side * 14, y + height * 0.62],
        [edge - side * 24, y + height + 34],
        [edge + side * 2, y + height + 34],
      ],
      palette.far,
      0.8,
      x + side,
    );
    const folds: Gouge[] = [];
    for (let fold = 1; fold < 4; fold += 1) {
      folds.push([edge - side * fold * 8, y - 6, height * (0.6 - fold * 0.04), 0.9, Math.PI / 2 + side * fold * 0.06]);
    }
    folds.push([edge - side * 18, y + height * 0.62, 14, 2.2, side === -1 ? Math.PI : 0]);
    cuts(sheet, palette.wallCut, folds);
  }
  box(sheet, x - 24, y - 15, width + 48, 6, palette.middle, 0.2);
}

/** A landscape in a heavy frame. */
function picture(sheet: Pen, { palette }: PlaceView, x: number, y: number): void {
  box(sheet, x, y, 74, 56, palette.middle, 0.2);
  box(sheet, x + 6, y + 6, 62, 44, palette.wall, 0.2);
  shape(
    sheet,
    [
      [x + 6, y + 50],
      [x + 6, y + 34],
      [x + 26, y + 22],
      [x + 42, y + 34],
      [x + 54, y + 28],
      [x + 68, y + 38],
      [x + 68, y + 50],
    ],
    palette.far,
    0.5,
  );
  cuts(sheet, palette.far, [
    [x + 40, y + 14, 16, 1.2],
    [x + 14, y + 18, 11, 0.9],
  ]);
  cuts(sheet, palette.wallCut, [[x + 2, y + 2.4, 70, 1]]);
}

function parlour(sheet: Pen, view: PlaceView): void {
  const { wallCut, far } = view.palette;
  // Striped paper above the rail, panelling below it.
  const stripes: Gouge[] = [];
  for (let x = 9; x < STRIP - 6; x += 22) stripes.push([x, -300, 210, 1.3, Math.PI / 2]);
  cuts(sheet, wallCut, stripes);
  // The paper ends at a picture rail; above it the wall is plain.
  box(sheet, 0, -307, STRIP + 2, 6, far, 0.2);
  box(sheet, 0, -84, STRIP + 2, 7, far, 0.2);
  for (let x = 16; x < STRIP - 80; x += 103) {
    box(sheet, x, -68, 84, 48, wallCut, 0.2);
    box(sheet, x + 4, -64, 76, 40, view.palette.wall, 0.2);
  }
  for (const opening of WINDOWS) {
    drawWindow(sheet, view, opening);
    curtains(sheet, view, opening);
  }
  picture(sheet, view, 236, -210);
  picture(sheet, view, 736, -196);
  drawSkirting(sheet, view, 13);
}

/** A sitting room: striped paper, a tall curtained window, a picture on the wall. */
export const room: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `room ${light}`, top: -312 }, pan * 0.5, (sheet) => parlour(sheet, view));
    roll(pan * 0.5, (left) => {
      for (const { x, y, width, height } of WINDOWS) drawDaylight(pen, view, left + x, { y: y + height + 10, width });
      drawLampGlow(pen, view, left + 273, -150);
    });
  },
  ground: 'bare',
};
