import { box, cuts, dot, line, shape, type Gouge } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import { drawDaylight, drawLampGlow, drawSkirting, drawWall, drawWindow, type Opening } from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip, LAMPLIGHT, LIT } from './strip.js';

/** Columns stand this far apart, and a window between each pair. */
const BAY = 206;
const WINDOWS: readonly Opening[] = [0, 1, 2, 3].map((bay) => ({
  x: bay * BAY + 78,
  y: -262,
  width: 70,
  height: 160,
  arched: true,
  panes: [3, 5],
}));

/** A stone column with its flutes, its base and its curled capital. */
function column(sheet: Pen, { palette }: PlaceView, x: number): void {
  const { far, middle, wallCut } = palette;
  shape(
    sheet,
    [
      [x - 15, -12],
      [x - 12, -280],
      [x + 12, -280],
      [x + 15, -12],
    ],
    far,
    0.2,
  );
  const flutes: Gouge[] = [-7, 0, 7].map((at) => [x + at, -18, 254, 1.3, -Math.PI / 2]);
  cuts(sheet, wallCut, flutes);
  box(sheet, x - 20, -14, 40, 16, middle, 0.2);
  box(sheet, x - 17, -20, 34, 7, far, 0.2);
  box(sheet, x - 19, -292, 38, 6, middle, 0.2);
  for (const side of [-1, 1] as const) {
    dot(sheet, x + side * 14, -282, 6.5, middle);
    dot(sheet, x + side * 14, -282, 2.4, wallCut);
  }
  box(sheet, x - 14, -287, 28, 8, far, 0.2);
}

/** Cloth caught up in loops under the cornice. */
function swags(sheet: Pen, { palette }: PlaceView): void {
  for (let x = 10; x < STRIP - 10; x += BAY) {
    const next = x + BAY - 18;
    sheet.beginPath();
    sheet.moveTo(x + 24, -296);
    sheet.quadraticCurveTo((x + next) / 2 + 8, -250, Math.min(next, STRIP - 4), -296);
    sheet.quadraticCurveTo((x + next) / 2 + 8, -276, x + 24, -296);
    sheet.fill(palette.far);
  }
}

function colonnade(sheet: Pen, view: PlaceView): void {
  const { far, middle, wallCut } = view.palette;
  for (const opening of WINDOWS) drawWindow(sheet, view, opening);
  box(sheet, 0, -310, STRIP + 2, 18, far, 0.2);
  box(sheet, 0, -314, STRIP + 2, 6, middle, 0.2);
  const dentils: Gouge[] = [];
  for (let x = 6; x < STRIP - 8; x += 11) dentils.push([x, -297, 6, 2.2, Math.PI / 2]);
  cuts(sheet, wallCut, dentils);
  swags(sheet, view);
  for (let bay = 0; bay < 4; bay += 1) column(sheet, view, bay * BAY + 24);
  drawSkirting(sheet, view, 12);
}

/** A chandelier hanging from the roof, lit when it is dark. */
function chandelier(pen: Pen, { palette, light }: PlaceView, x: number, above: number): void {
  const y = Math.max(-above + 70, -350);
  line(
    pen,
    [
      [x, -above - 2],
      [x, y],
    ],
    palette.middle,
    1.6,
  );
  const lit = LAMPLIGHT[light] > 0.3;
  if (lit) pen.glow(x, y + 16, 80, [214, 200, 164], 0.3);
  dot(pen, x, y + 26, 6, palette.middle);
  box(pen, x - 2, y, 4, 26, palette.middle, 0);
  for (const reach of [-40, -22, 22, 40]) {
    pen.beginPath();
    pen.moveTo(x, y + 22);
    pen.quadraticCurveTo(x + reach * 0.5, y + 42, x + reach, y + 16);
    pen.stroke(palette.middle, 2.4);
    box(pen, x + reach - 2, y + 6, 4, 10, lit ? LIT : palette.far, 0);
    box(pen, x + reach - 4.5, y + 15, 9, 3, palette.middle, 0);
  }
}

/** A great hall: columns, tall arched windows, hangings and a chandelier. */
export const hall: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan, above } = view;
    drawStrip(pen, { key: `hall ${light}`, top: -318 }, pan * 0.5, (sheet) => colonnade(sheet, view));
    roll(pan * 0.5, (left) => {
      for (const { x, width } of WINDOWS) {
        if (left + x > -150 && left + x < 420) drawDaylight(pen, view, left + x, { y: -92, width });
      }
      drawLampGlow(pen, view, left + 24, -150);
      chandelier(pen, view, left + 319, above);
    });
  },
  ground: 'bare',
};
