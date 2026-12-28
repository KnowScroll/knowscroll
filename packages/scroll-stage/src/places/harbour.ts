import { box, cuts, line, shape, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { gulls } from './ocean.js';
import { drawSky } from './sky.js';
import { drawStrip, LAMPLIGHT, LIT } from './strip.js';
import { drawGlints, drawShallows, drawWater } from './water.js';

const QUAY = -46;

/** The town climbing the far side of the harbour. */
function town(sheet: Pen, { light, palette }: PlaceView): void {
  const { far, farCut } = palette;
  const next = series(78);
  for (let x = 4; x < STRIP - 34; x += 22 + next() * 14) {
    const height = 20 + next() * 40 + Math.max(0, Math.sin((x / STRIP) * Math.PI * 4)) * 30;
    const width = 26;
    box(sheet, x, QUAY - height, width, height + 4, far, 0.4);
    shape(
      sheet,
      [
        [x - 2, QUAY - height + 1],
        [x + width / 2, QUAY - height - 9 - next() * 6],
        [x + width + 2, QUAY - height + 1],
      ],
      far,
      0.3,
    );
    for (let floor = 0; floor < Math.floor(height / 16); floor += 1) {
      for (const at of [5, 15]) {
        const lit = next() < LAMPLIGHT[light] * 0.45;
        box(sheet, x + at, QUAY - height + 6 + floor * 14, 4, 6, lit ? LIT : farCut, 0.1);
      }
    }
  }
}

/** A mast with its yards and stays; the hull is hidden behind the quay. */
function mast(sheet: Pen, x: number, height: number, colour: string): void {
  line(
    sheet,
    [
      [x, QUAY],
      [x, QUAY - height],
    ],
    colour,
    2.2,
  );
  for (const [share, half] of [
    [0.56, 17],
    [0.8, 12],
  ] as const) {
    const y = QUAY - height * share;
    line(
      sheet,
      [
        [x - half, y + 1.4],
        [x + half, y],
      ],
      colour,
      1.6,
    );
    line(
      sheet,
      [
        [x - half + 2, y + 3.4],
        [x + half - 2, y + 2],
      ],
      colour,
      3,
    );
  }
  line(
    sheet,
    [
      [x - 30, QUAY],
      [x, QUAY - height + 3],
      [x + 30, QUAY],
    ],
    colour,
    0.7,
  );
}

/** The stone quay across the water, its bollards, and the ships that lie along it. */
function moorings(sheet: Pen, { palette }: PlaceView): void {
  const { middle, middleCut } = palette;
  for (const [x, height] of [
    [74, 108],
    [108, 84],
    [316, 96],
    [548, 118],
    [586, 90],
    [746, 78],
  ] as const) {
    mast(sheet, x, height, middle);
  }
  box(sheet, 0, QUAY - 9, STRIP + 2, 13, middle, 0.5);
  const stones: Gouge[] = [[2, QUAY - 7.4, STRIP - 4, 0.8]];
  for (let x = 14; x < STRIP - 14; x += 26) stones.push([x, QUAY - 5, 8, 0.9, Math.PI / 2]);
  cuts(sheet, middleCut, stones);
  for (let x = 44; x < STRIP - 20; x += 132) box(sheet, x, QUAY - 15, 7, 8, middle, 0.6);
}

/** A harbour: the town across the water, masts along its quay, still water this side. */
export const harbour: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `harbour town ${light}`, top: QUAY - 108 }, pan * 0.1, (sheet) => town(sheet, view));
    drawStrip(pen, { key: `harbour quay ${light}`, top: QUAY - 124 }, pan * 0.2, (sheet) => moorings(sheet, view));
    drawWater(pen, view, QUAY + 2);
    drawGlints(pen, view, QUAY + 2);
    if (light !== 'night') gulls(pen, view, 120);
  },
  front: (pen, view) => drawShallows(pen, view, 1.2),
  ground: 'bare',
};
