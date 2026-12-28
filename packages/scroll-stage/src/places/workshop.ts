import { box, cuts, dot, line, ring, shape, type Gouge } from '../pen/marks.js';
import { series, TAU } from '../pen/numbers.js';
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

const WINDOW: Opening = { x: 40, y: -232, width: 108, height: 86, arched: false, panes: [5, 3] };

/** A hand saw, a brace, a square and a pair of compasses, hung where they belong. */
function tools(sheet: Pen, { palette }: PlaceView, x: number): void {
  const { middle, wallCut } = palette;
  box(sheet, x - 8, -214, 190, 9, middle, 0.3);
  for (let peg = x + 8; peg < x + 176; peg += 24) dot(sheet, peg, -209.5, 1.6, wallCut);
  shape(
    sheet,
    [
      [x + 8, -202],
      [x + 22, -202],
      [x + 36, -138],
      [x + 14, -142],
    ],
    middle,
    0.2,
  );
  ring(sheet, x + 15, -196, 9, 4, middle);
  const teeth: Gouge[] = Array.from({ length: 11 }, (_, at) => [
    x + 14 + at * 2,
    -142 + at * 0.35,
    3,
    1.6,
    Math.PI / 2,
  ]);
  cuts(sheet, middle, teeth);
  line(
    sheet,
    [
      [x + 62, -205],
      [x + 62, -184],
      [x + 76, -184],
      [x + 76, -162],
      [x + 62, -162],
      [x + 62, -142],
    ],
    middle,
    3.4,
  );
  dot(sheet, x + 62, -140, 5, middle);
  line(
    sheet,
    [
      [x + 104, -204],
      [x + 104, -150],
      [x + 138, -150],
    ],
    middle,
    5,
  );
  line(
    sheet,
    [
      [x + 150, -148],
      [x + 162, -203],
      [x + 174, -148],
    ],
    middle,
    3,
  );
  dot(sheet, x + 162, -203, 4, middle);
}

/** Two long shelves of jars, pots and cans. */
function shelves(sheet: Pen, { palette }: PlaceView, x: number, width: number): void {
  const { far, middle, wallCut } = palette;
  const next = series(x);
  for (const y of [-176, -112]) {
    box(sheet, x, y, width, 5, middle, 0.2);
    for (const bracket of [x + 12, x + width - 16]) {
      shape(
        sheet,
        [
          [bracket, y + 4],
          [bracket + 4, y + 4],
          [bracket + 4, y + 20],
        ],
        middle,
        0.2,
      );
    }
    for (let at = x + 6; at < x + width - 20; at += 18 + next() * 9) {
      const tall = 10 + next() * 18;
      const wide = 9 + next() * 8;
      box(sheet, at, y - tall, wide, tall, next() > 0.5 ? far : middle, 0.5);
      box(sheet, at + wide * 0.22, y - tall - 3.4, wide * 0.56, 4, middle, 0.2);
      cuts(sheet, wallCut, [[at + 2, y - tall * 0.6, wide - 4, 0.8]]);
    }
  }
}

/** Offcuts of timber leaning in a corner. */
function timber(sheet: Pen, { palette }: PlaceView, x: number): void {
  for (const [at, height, lean] of [
    [0, 138, 8],
    [13, 112, 16],
    [27, 126, 3],
    [40, 88, 12],
  ] as const) {
    shape(
      sheet,
      [
        [x + at, 0],
        [x + at + lean, -height],
        [x + at + lean + 8, -height + 3],
        [x + at + 9, 0],
      ],
      palette.far,
      0.4,
      at + 1,
    );
    cuts(sheet, palette.wallCut, [[x + at + 4, -6, height - 14, 0.7, -Math.PI / 2 + lean / height]]);
  }
}

/** A spare cart wheel leaning against the wall. */
function wheel(sheet: Pen, { palette }: PlaceView, x: number): void {
  const { far, middle } = palette;
  for (let spoke = 0; spoke < 10; spoke += 1) {
    const angle = (spoke / 10) * TAU + 0.2;
    line(
      sheet,
      [
        [x, -42],
        [x + Math.cos(angle) * 38, -42 + Math.sin(angle) * 38],
      ],
      far,
      3.4,
    );
  }
  ring(sheet, x, -42, 42, 6, far);
  dot(sheet, x, -42, 8, middle);
}

function bench(sheet: Pen, view: PlaceView): void {
  drawBrickwork(sheet, view, { top: -290, seed: 14 });
  box(sheet, 0, -288, STRIP + 2, 14, view.palette.far, 0.4);
  drawWindow(sheet, view, WINDOW);
  tools(sheet, view, 204);
  shelves(sheet, view, 404, 168);
  wheel(sheet, view, 236);
  timber(sheet, view, 656);
  tools(sheet, view, 730 - 126);
  drawSkirting(sheet, view, 9);
}

/** A workshop: whitewashed brick, tools on their rail, shelves of pots, timber in the corner. */
export const workshop: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `workshop ${light}`, top: -296 }, pan * 0.5, (sheet) => bench(sheet, view));
    roll(pan * 0.5, (left) => {
      drawDaylight(pen, view, left + WINDOW.x, { y: -136, width: WINDOW.width });
      drawLampGlow(pen, view, left + 300, -170);
    });
  },
  ground: 'bare',
};
