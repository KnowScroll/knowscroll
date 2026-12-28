import { box, cuts, dot, shape, type Gouge } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import { drawDaylight, drawLampGlow, drawSkirting, drawWall, drawWindow, type Opening } from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip } from './strip.js';

const WINDOW: Opening = { x: 58, y: -222, width: 88, height: 112, arched: false, panes: [2, 3] };

/** Long curtains, half drawn, under a shaped pelmet. */
function drapes(sheet: Pen, { palette }: PlaceView): void {
  const { x, y, width } = WINDOW;
  for (const [left, wide] of [
    [x - 26, 50],
    [x + width - 24, 50],
  ] as const) {
    box(sheet, left, y - 8, wide, -y - 6, palette.far, 1);
    const folds: Gouge[] = [];
    for (let fold = 8; fold < wide; fold += 10) folds.push([left + fold, y - 4, -y - 18, 1.2, Math.PI / 2]);
    cuts(sheet, palette.wallCut, folds);
  }
  box(sheet, x - 34, y - 24, width + 68, 18, palette.middle, 0.3);
  for (let at = x - 34; at < x + width + 30; at += 17) dot(sheet, at + 8.5, y - 7, 8.5, palette.middle);
  cuts(sheet, palette.wallCut, [[x - 30, y - 19, width + 60, 1]]);
}

/** A tall wardrobe with a long glass in its door. */
function wardrobe(sheet: Pen, { palette }: PlaceView, x: number): void {
  const { far, middle, wall, wallCut } = palette;
  box(sheet, x, -196, 108, 188, far, 0.3);
  box(sheet, x - 7, -206, 122, 12, middle, 0.2);
  shape(
    sheet,
    [
      [x + 8, -205],
      [x + 54, -221],
      [x + 100, -205],
    ],
    far,
    0.3,
  );
  for (const at of [x + 8, x + 8 + 48]) box(sheet, at, -184, 44, 152, middle, 0.2);
  box(sheet, x + 14, -176, 32, 136, wall, 0.2);
  cuts(sheet, wallCut, [
    [x + 18, -96, 56, 2.4, -1.05],
    [x + 24, -72, 36, 1.4, -1.05],
  ]);
  box(sheet, x + 62, -176, 32, 62, far, 0.2);
  box(sheet, x + 62, -102, 32, 62, far, 0.2);
  dot(sheet, x + 50, -104, 2.4, wall);
  dot(sheet, x + 62, -104, 2.4, wall);
  for (const at of [x + 4, x + 94]) box(sheet, at, -10, 10, 14, middle, 0.3);
}

function chamber(sheet: Pen, view: PlaceView): void {
  const { palette } = view;
  // Sprigged paper.
  const sprigs: Gouge[] = [];
  for (let row = 0; row < 11; row += 1) {
    for (let x = 14 + (row % 2) * 17; x < STRIP - 14; x += 34) {
      const y = -28 - row * 27;
      sprigs.push([x, y, 7, 1.6, -Math.PI / 2], [x, y - 2, 6, 1.4, -0.6], [x, y - 2, 6, 1.4, Math.PI + 0.6]);
    }
  }
  cuts(sheet, palette.wallCut, sprigs);
  // The paper ends at a picture rail; above it the wall is plain.
  box(sheet, 0, -307, STRIP + 2, 6, palette.far, 0.2);
  drawWindow(sheet, view, WINDOW);
  drapes(sheet, view);
  wardrobe(sheet, view, 300);
  wardrobe(sheet, view, 676);
  // A sampler in a small frame.
  box(sheet, 496, -186, 52, 40, palette.middle, 0.2);
  box(sheet, 501, -181, 42, 30, palette.wall, 0.2);
  cuts(sheet, palette.middle, [
    [508, -172, 28, 0.9],
    [506, -166, 32, 0.9],
    [512, -159, 20, 0.9],
  ]);
  drawSkirting(sheet, view, 11);
}

/** A bedroom: sprigged paper, long curtains, a wardrobe with a glass. */
export const bedroom: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `bedroom ${light}`, top: -312 }, pan * 0.5, (sheet) => chamber(sheet, view));
    roll(pan * 0.5, (left) => {
      drawDaylight(pen, view, left + WINDOW.x + 18, { y: -100, width: 54 });
      drawLampGlow(pen, view, left + 522, -150);
    });
  },
  ground: 'bare',
};
