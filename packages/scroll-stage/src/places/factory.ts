import { box, cuts, line, ring } from '../pen/marks.js';
import { TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import {
  drawBrickwork,
  drawDaylight,
  drawLampGlow,
  drawSkirting,
  drawWall,
  drawWindow,
  type Opening,
} from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip } from './strip.js';

const BAY = 103;
const WINDOWS: readonly Opening[] = Array.from({ length: 8 }, (_, bay) => ({
  x: bay * BAY + 24,
  y: -224,
  width: 54,
  height: 138,
  arched: true,
  panes: [3, 6],
}));
const SHAFT = -256;
const WHEELS = [
  [70, 17],
  [276, 12],
  [482, 19],
  [688, 13],
] as const;

/** Iron trusses that carry the roof. */
function trusses(sheet: Pen, { palette }: PlaceView): void {
  const { middle } = palette;
  box(sheet, 0, -292, STRIP + 2, 7, middle, 0.2);
  for (let x = 0; x < STRIP; x += BAY * 2) {
    line(
      sheet,
      [
        [x, -290],
        [x + BAY, -334],
        [x + BAY * 2, -290],
      ],
      middle,
      5,
    );
    for (const at of [0.25, 0.5, 0.75]) {
      const top = -334 + Math.abs(at - 0.5) * 88;
      line(
        sheet,
        [
          [x + BAY * 2 * at, -290],
          [x + BAY * 2 * at, top],
        ],
        middle,
        2,
      );
      line(
        sheet,
        [
          [x + BAY * 2 * at, -290],
          [x + BAY, -334],
        ],
        middle,
        1.4,
      );
    }
  }
}

function shed(sheet: Pen, view: PlaceView): void {
  const { far, middle, wallCut } = view.palette;
  drawBrickwork(sheet, view, { top: -240, seed: 41 });
  for (const opening of WINDOWS) drawWindow(sheet, view, opening);
  // Iron pillars between the windows, and the low shapes of machines along the wall.
  for (let x = 0; x < STRIP; x += BAY * 2) {
    box(sheet, x, -292, 9, 294, middle, 0.2);
    cuts(sheet, wallCut, [[x + 3, -8, 276, 1, -Math.PI / 2]]);
  }
  for (let x = 30; x < STRIP - 100; x += BAY * 2) {
    box(sheet, x, -46, 82, 8, far, 0.3);
    for (const leg of [x + 5, x + 70]) box(sheet, leg, -40, 7, 42, far, 0.2);
    for (let spool = x + 8; spool < x + 76; spool += 11) box(sheet, spool, -60, 6, 15, far, 0.6);
    ring(sheet, x + 41, -24, 13, 4, far);
  }
  trusses(sheet, view);
  drawSkirting(sheet, view, 9);
}

/** The line shaft under the roof, its pulleys turning and the belts running down from them. */
function shafting(pen: Pen, { palette, time }: PlaceView, left: number): void {
  box(pen, left, SHAFT - 2, STRIP, 4, palette.middle, 0);
  for (const [at, radius] of WHEELS) {
    const x = left + at;
    if (x < -60 || x > 470) continue;
    line(
      pen,
      [
        [x - radius + 1, SHAFT],
        [x - radius + 5, -48],
      ],
      palette.middle,
      2.2,
    );
    line(
      pen,
      [
        [x + radius - 1, SHAFT],
        [x + radius - 5, -48],
      ],
      palette.middle,
      2.2,
    );
    ring(pen, x, SHAFT, radius, 3.4, palette.middle);
    for (let spoke = 0; spoke < 4; spoke += 1) {
      const angle = (spoke / 4) * TAU + time * (26 / radius);
      line(
        pen,
        [
          [x, SHAFT],
          [x + Math.cos(angle) * (radius - 2), SHAFT + Math.sin(angle) * (radius - 2)],
        ],
        palette.middle,
        2,
      );
    }
  }
}

/** Inside a factory: a long wall of arched windows, iron overhead, belts running from the shaft. */
export const factory: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `factory ${light}`, top: -340 }, pan * 0.5, (sheet) => shed(sheet, view));
    roll(pan * 0.5, (left) => {
      for (const { x, width } of WINDOWS) {
        if (left + x > -130 && left + x < 412 && x % 2 === 0) drawDaylight(pen, view, left + x, { y: -80, width });
      }
      drawLampGlow(pen, view, left + 180, -190);
      drawLampGlow(pen, view, left + 590, -190);
      shafting(pen, view, left);
    });
  },
  ground: 'bare',
};
