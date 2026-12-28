import { box, cuts, shape } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP, roll } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';
import { drawStrip, LAMPLIGHT, LIT } from './strip.js';

interface Front {
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
}

/** Houses along the whole strip, with a narrow way between some of them. */
function row(seed: number, widths: readonly [number, number], heights: readonly [number, number]): readonly Front[] {
  const next = series(seed);
  const fronts: Front[] = [];
  for (let left = 3; left < STRIP - widths[0];) {
    const width = Math.min(widths[0] + next() * (widths[1] - widths[0]), STRIP - 3 - left);
    fronts.push({ left, width, height: heights[0] + next() * (heights[1] - heights[0]), seed: seed + fronts.length });
    left += width + (next() > 0.8 ? 9 : -1);
  }
  return fronts;
}

const FAR = row(31, [28, 52], [58, 112]);
const NEAR = row(57, [46, 78], [48, 84]);

function roof(sheet: Pen, { left, width, height, seed }: Front, rise: number, colour: string): void {
  box(sheet, left + width * (0.15 + chance(seed) * 0.6), -height - rise - 7, 6, rise + 2, colour, 0.2);
  shape(
    sheet,
    [
      [left - 2, -height + 1],
      [left + width * (chance(seed + 1) > 0.6 ? 0.5 : 0.18), -height - rise],
      [left + width * (chance(seed + 1) > 0.6 ? 0.5 : 0.82), -height - rise],
      [left + width + 2, -height + 1],
    ],
    colour,
    0.4,
    seed,
  );
}

/** Rows of panes; some of them burn when it is dark. */
function panes(
  sheet: Pen,
  { left, width, height, seed }: Front,
  pane: { width: number; height: number; glass: string; lamps: number },
): void {
  const across = Math.max(1, Math.floor(width / (pane.width * 2.4)));
  const floors = Math.max(1, Math.floor((height - 8) / (pane.height * 1.9)));
  for (let at = 0; at < across * floors; at += 1) {
    const x = left + ((at % across) + 0.5) * (width / across) - pane.width / 2;
    const y = -height + 7 + Math.floor(at / across) * pane.height * 1.8;
    if (y + pane.height > -5) continue;
    const lit = chance(seed * 7 + at) < pane.lamps * 0.6;
    box(sheet, x, y, pane.width, pane.height, lit ? LIT : pane.glass, 0.15);
  }
}

function roofline(sheet: Pen, { light, palette }: PlaceView): void {
  const { far, farCut } = palette;
  for (const house of FAR) {
    box(sheet, house.left, -house.height, house.width, house.height + 4, far, 0.4);
    roof(sheet, house, 14, far);
    cuts(sheet, farCut, [[house.left - 1, -house.height + 1, house.width + 2, 0.7]]);
    panes(sheet, house, { width: 3.6, height: 5.6, glass: farCut, lamps: LAMPLIGHT[light] });
  }
  box(sheet, 506, -142, 17, 146, far, 0.3);
  shape(
    sheet,
    [
      [505, -141],
      [514.5, -188],
      [524, -141],
    ],
    far,
    0.3,
  );
  cuts(sheet, farCut, [
    [506, -139, 17, 0.8],
    [512, -128, 12, 2.4, Math.PI / 2],
  ]);
}

function terrace(sheet: Pen, { light, palette }: PlaceView): void {
  const { middle, middleCut, near } = palette;
  for (const house of NEAR) {
    box(sheet, house.left, -house.height, house.width, house.height + 4, middle, 0.4);
    roof(sheet, house, 17, middle);
    cuts(sheet, middleCut, [
      [house.left - 2, -house.height + 1.4, house.width + 4, 0.9],
      [house.left + 0.8, -house.height + 4, house.height - 6, 0.6, Math.PI / 2],
    ]);
    panes(sheet, house, { width: 7.4, height: 11, glass: middleCut, lamps: LAMPLIGHT[light] });
    sheet.save();
    sheet.fade(0.55);
    box(sheet, house.left + house.width * (0.2 + chance(house.seed + 3) * 0.45), -23, 10, 27, near, 0.2);
    sheet.restore();
  }
}

/** Gas lamps along the kerb, far apart. */
function lamps(pen: Pen, { light, palette, pan }: PlaceView): void {
  const lit = LAMPLIGHT[light] > 0.3;
  roll(pan * 0.6, (left) => {
    for (const at of [96, 508]) {
      const x = left + at;
      if (x < -50 || x > 462) continue;
      pen.save();
      // Thinner to the eye than anything that stands in front of it.
      pen.fade(0.65);
      if (lit) pen.glow(x, -92, 34, [214, 205, 178], 0.36);
      box(pen, x - 1.3, -86, 2.6, 88, palette.near, 0);
      box(pen, x - 3.4, -5, 6.8, 7, palette.near, 0.2);
      box(pen, x - 8, -82, 16, 1.6, palette.near, 0);
      shape(
        pen,
        [
          [x - 6, -99],
          [x + 6, -99],
          [x + 3.6, -86],
          [x - 3.6, -86],
        ],
        palette.near,
        0,
      );
      box(pen, x - 3.2, -97, 6.4, 9, lit ? LIT : palette.farCut, 0);
      box(pen, x - 7.4, -101.4, 14.8, 2.4, palette.near, 0);
      pen.restore();
    }
  });
}

/** A street: roofs and a steeple behind a row of low houses, and a lamp here and there. */
export const street: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `street roofs ${light}`, top: -192 }, pan * 0.12, (sheet) => roofline(sheet, view));
    drawStrip(pen, { key: `street houses ${light}`, top: -112 }, pan * 0.34, (sheet) => terrace(sheet, view));
    lamps(pen, view);
  },
  ground: 'bare',
};
