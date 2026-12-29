import { box, cuts, limb, shape, type Gouge, type Spot } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { fillRidge, heightAt, type Ridge } from './ridge.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';

const FAR: Ridge = [
  [0, 34],
  [90, 58],
  [210, 30],
  [330, 66],
  [430, 36],
  [560, 52],
  [700, 28],
  [824, 34],
];
const DUNES: Ridge = [
  [0, 30],
  [60, 52],
  [112, 16],
  [240, 24],
  [352, 8],
  [500, 62],
  [552, 20],
  [690, 14],
  [770, 34],
  [824, 30],
];

/** Flat-topped hills of rock, far off: worn into steps, with cracks running down them. */
function mesas(sheet: Pen, { palette }: PlaceView): void {
  const { far, farCut } = palette;
  const next = series(3);
  for (const [x, width, height] of [
    [262, 84, 108],
    [356, 20, 80],
    [636, 58, 94],
  ] as const) {
    shape(
      sheet,
      [
        [x - 40, 0],
        [x - 12, -height * 0.42],
        [x - 7, -height * 0.66],
        [x, -height * 0.7],
        [x + 2, -height],
        [x + width * 0.34, -height - 4],
        [x + width * 0.4, -height + 5],
        [x + width - 3, -height + 1],
        [x + width + 2, -height * 0.62],
        [x + width + 12, -height * 0.56],
        [x + width + 44, 0],
      ],
      far,
      1.6,
      x,
    );
    const strata: Gouge[] = [];
    for (let at = 0; at < 3; at += 1) {
      const from = x + 2 + next() * width * 0.6;
      strata.push([from, -height * (0.62 - at * 0.13), 14 + next() * 30, 0.8, 0.03]);
    }
    strata.push([x + width * (0.2 + next() * 0.2), -height + 3, height * 0.42, 0.9, 1.6]);
    strata.push([x + width * (0.65 + next() * 0.2), -height + 6, height * 0.26, 0.8, 1.52]);
    cuts(sheet, farCut, strata);
  }
  fillRidge(sheet, FAR, far, true);
}

/** A dry bush, bare twigs from one root: it grows in every desert, where a cactus would say America. */
function bush(sheet: Pen, x: number, foot: number, height: number, colour: string): void {
  for (const [lean, share] of [
    [-0.95, 0.62],
    [-0.5, 0.88],
    [-0.08, 1],
    [0.36, 0.9],
    [0.85, 0.66],
  ] as const) {
    const tip: Spot = [x + lean * height, foot - height * share];
    limb(sheet, [x, foot + 3], tip, 1.8, 0.7, colour);
    const fork: Spot = [x + lean * height * 0.55, foot - height * share * 0.55];
    limb(sheet, fork, [fork[0] + height * 0.22, fork[1] - height * 0.34], 1.1, 0.5, colour);
    limb(sheet, fork, [fork[0] - height * 0.24, fork[1] - height * 0.28], 1.1, 0.5, colour);
  }
}

/** Dunes with sharp crests: one face in the light, the other combed by the wind. */
function dunes(sheet: Pen, { palette }: PlaceView): void {
  const { middle, middleCut } = palette;
  fillRidge(sheet, DUNES, middle, true);
  const crests: Gouge[] = [];
  for (const [x, height] of [
    [60, 52],
    [500, 62],
    [770, 34],
  ] as const) {
    for (let line = 0; line < 6; line += 1) {
      crests.push([x, -height + 2 + line * 1.6, 56 - line * 6, 1.3 - line * 0.14, Math.PI - 0.34 - line * 0.07]);
    }
  }
  cuts(sheet, middleCut, crests);
  const next = series(26);
  const ripples: Gouge[] = [];
  for (let at = 0; at < 80; at += 1) {
    const x = next() * (STRIP - 40);
    ripples.push([x, -heightAt(DUNES, x) + 9 + next() * 24, 10 + next() * 22, 0.6, 0.08]);
  }
  cuts(sheet, middleCut, ripples);
  for (const [x, height] of [
    [186, 24],
    [214, 15],
    [668, 21],
  ] as const) {
    bush(sheet, x, -heightAt(DUNES, x) + 6, height, middle);
  }
}

/** The sand underfoot: rippled, with a stone here and there. */
function sand(sheet: Pen, { palette }: PlaceView): void {
  const { far, middle } = palette;
  box(sheet, 0, -13, STRIP + 2, 18, far, 0.8);
  const next = series(19);
  const ripples: Gouge[] = [];
  for (let at = 0; at < 120; at += 1)
    ripples.push([next() * (STRIP - 30), -11 + next() * 10, 8 + next() * 20, 0.8, -0.04]);
  cuts(sheet, middle, ripples);
  for (let x = 40; x < STRIP - 30; x += 90 + next() * 130) {
    const size = 3 + next() * 5;
    shape(
      sheet,
      [
        [x - size, 1],
        [x - size * 0.5, -size],
        [x + size * 0.6, -size * 0.8],
        [x + size, 1],
      ],
      middle,
      0.6,
      Math.round(x),
    );
  }
}

/** A desert: rock far off, dune behind dune, and a dry bush or two. */
export const desert: PlaceArt = {
  back: drawSky,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `desert rock ${light}`, top: -112 }, pan * 0.07, (sheet) => mesas(sheet, view));
    drawStrip(pen, { key: `desert dunes ${light}`, top: -96 }, pan * 0.2, (sheet) => dunes(sheet, view));
    drawStrip(pen, { key: `desert sand ${light}`, top: -18 }, pan * 0.5, (sheet) => sand(sheet, view));
  },
  ground: 'bare',
};
