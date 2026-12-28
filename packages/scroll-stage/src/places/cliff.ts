import { blob, box, cuts, line, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import { drawCrests, drawSea, gulls, headland } from './ocean.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';

const HORIZON = -96;

/** Turf at the very edge, with a rail of old posts, and beyond it the drop. */
function brink(sheet: Pen, { palette }: PlaceView): void {
  const { middle, middleCut } = palette;
  const next = series(33);
  blob(
    sheet,
    [
      [0, 4],
      [4, -15],
      [90, -22],
      [210, -12],
      [330, -24],
      [450, -14],
      [580, -26],
      [700, -11],
      [STRIP - 4, -15],
      [STRIP, 4],
    ],
    middle,
  );
  box(sheet, 0, -9, STRIP + 2, 14, middle, 0.6);
  const tufts: Gouge[] = [];
  for (let at = 0; at < 170; at += 1) {
    tufts.push([next() * (STRIP - 16), -next() * 11, 4 + next() * 7, 0.7, -Math.PI / 2 + 0.3 + next() * 0.4]);
  }
  cuts(sheet, middleCut, tufts);
  for (let x = 34; x < STRIP - 40; x += 68) {
    box(sheet, x, -38 + next() * 4, 3.4, 30, middle, 0.3);
    if (x % 204 !== 34)
      line(
        sheet,
        [
          [x + 2, -31],
          [x + 70, -30],
        ],
        middle,
        1.2,
      );
  }
}

/** Far above the sea: the water a long way down, a headland running out, gulls level with the eye. */
export const cliff: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawSea(pen, view, HORIZON);
    drawCrests(pen, view, HORIZON);
    roll(pan * 0.1, (left) => headland(pen, view, { x: left - 34, width: 178, height: 142, foot: -44 }));
    drawStrip(pen, { key: `cliff brink ${light}`, top: -44 }, pan * 0.5, (sheet) => brink(sheet, view));
    if (light !== 'night') gulls(pen, view, 250);
  },
  ground: 'grass',
};
