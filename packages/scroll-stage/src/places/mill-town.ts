import { box, cuts, shape, smoke } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';
import { drawStrip, LAMPLIGHT, LIT } from './strip.js';

interface Stack {
  readonly x: number;
  readonly height: number;
  readonly width: number;
}

const STACKS: readonly Stack[] = (() => {
  const next = series(64);
  const stacks: Stack[] = [];
  for (let x = 16; x < STRIP - 16; x += 17 + next() * 42) {
    stacks.push({ x, height: 82 + next() * next() * 96, width: 6 + next() * 6 });
  }
  return stacks;
})();

function chimneys(sheet: Pen, { palette }: PlaceView): void {
  const { far, farCut } = palette;
  for (const { x, height, width } of STACKS) {
    shape(
      sheet,
      [
        [x - width * 0.75, 2],
        [x - width * 0.45, -height],
        [x + width * 0.45, -height],
        [x + width * 0.75, 2],
      ],
      far,
      0.2,
      Math.round(x),
    );
    box(sheet, x - width * 0.65, -height - 1, width * 1.3, width * 0.5, far, 0.1);
    cuts(sheet, farCut, [
      [x - width * 0.6, -height + width * 0.6, width * 1.2, 0.7],
      [x - width * 0.2, -height + width * 1.4, height * 0.35, 0.6, Math.PI / 2],
    ]);
  }
  for (let x = 0; x < STRIP - 40; x += 46) {
    const height = 40 + chance(x) * 30;
    box(sheet, x, -height, 47, height + 4, far, 0.3);
    shape(
      sheet,
      [
        [x, -height + 1],
        [x + 34, -height - 13],
        [x + 34, -height + 1],
      ],
      far,
      0.2,
    );
  }
}

function windowRows(
  sheet: Pen,
  area: { x: number; y: number; across: number; floors: number },
  { light, palette }: PlaceView,
): void {
  for (let at = 0; at < area.across * area.floors; at += 1) {
    const x = area.x + (at % area.across) * 11;
    const y = area.y + Math.floor(at / area.across) * 14;
    const lit = chance(at * 5 + area.x) < LAMPLIGHT[light] * 0.75;
    box(sheet, x, y, 5.6, 8, lit ? LIT : palette.middleCut, 0.1);
  }
}

/** A mill block with its clock, and the saw-toothed roofs of weaving sheds. */
function works(sheet: Pen, view: PlaceView): void {
  const { middle, middleCut } = view.palette;
  for (const [left, floors, across] of [
    [44, 6, 9],
    [452, 5, 12],
  ] as const) {
    const height = floors * 14 + 8;
    const width = across * 11 + 8;
    box(sheet, left, -height, width, height + 4, middle, 0.4);
    box(sheet, left - 3, -height - 4, width + 6, 5, middle, 0.2);
    box(sheet, left + width - 12, -height - 26, 20, height + 30, middle, 0.3);
    shape(
      sheet,
      [
        [left + width - 14, -height - 25],
        [left + width - 2, -height - 40],
        [left + width + 10, -height - 25],
      ],
      middle,
      0.2,
    );
    cuts(sheet, middleCut, [
      [left - 2, -height - 1.6, width + 4, 0.8],
      [left + width - 6, -height - 16, 8, 3.4],
    ]);
    windowRows(sheet, { x: left + 6, y: -height + 7, across: across - 1, floors }, view);
  }
  for (const start of [176, 250, 596, 670]) {
    box(sheet, start, -34, 74, 38, middle, 0.3);
    for (let tooth = 0; tooth < 3; tooth += 1) {
      const x = start + tooth * 25;
      shape(
        sheet,
        [
          [x, -33],
          [x + 20, -50],
          [x + 22, -33],
        ],
        middle,
        0.2,
      );
      cuts(sheet, middleCut, [[x + 20.8, -47, 13, 1.1, Math.PI / 2]]);
    }
    windowRows(sheet, { x: start + 6, y: -24, across: 6, floors: 1 }, view);
  }
}

function plumes(pen: Pen, { palette, pan, time }: PlaceView): void {
  roll(pan * 0.1, (left) => {
    STACKS.forEach(({ x, height, width }, index) => {
      const at = left + x;
      if (index % 3 !== 0 || at < -70 || at > 430) return;
      const plume = {
        x: at,
        y: -height - 2,
        puffs: 7,
        size: width * 0.62,
        rise: 34,
        wind: 42,
        seed: index,
        speed: 0.045,
      };
      smoke(pen, plume, time, palette.far, 0.85);
    });
  });
}

/** A town of mills: a wood of chimneys, and nearer, the mills and weaving sheds themselves. */
export const millTown: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, pan } = view;
    plumes(pen, view);
    drawStrip(pen, { key: `mill town stacks ${light}`, top: -192 }, pan * 0.1, (sheet) => chimneys(sheet, view));
    drawStrip(pen, { key: `mill town works ${light}`, top: -144 }, pan * 0.3, (sheet) => works(sheet, view));
  },
  ground: 'bare',
};
