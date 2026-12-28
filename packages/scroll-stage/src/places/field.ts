import { blob, box, cuts, shape, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { drawHills, STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { birds } from './road.js';
import { drawSky } from './sky.js';
import { drawStrip, LAMPLIGHT, LIT } from './strip.js';

/** A village far off on the hill: a few roofs and a steeple. */
function village(sheet: Pen, { light, palette }: PlaceView): void {
  const { middle, middleCut } = palette;
  const next = series(12);
  for (const at of [252, 270, 290, 330, 350]) {
    const height = 62 + next() * 10;
    box(sheet, at, -height, 17, height, middle, 0.2);
    shape(
      sheet,
      [
        [at - 2, -height],
        [at + 8.5, -height - 9],
        [at + 19, -height],
      ],
      middle,
      0.2,
    );
    box(sheet, at + 5, -height + 3, 3, 4, next() < LAMPLIGHT[light] ? LIT : middleCut, 0);
  }
  box(sheet, 312, -94, 12, 94, middle, 0.2);
  shape(
    sheet,
    [
      [311, -93],
      [318, -116],
      [325, -93],
    ],
    middle,
    0.2,
  );
  cuts(sheet, middleCut, [[315, -88, 9, 1.6, Math.PI / 2]]);
}

/** A hedge: a run of small round bushes. */
function hedge(sheet: Pen, { from, to, y }: { from: number; to: number; y: number }, colour: string): void {
  const next = series(from);
  for (let x = from; x < to; x += 7 + next() * 5) {
    const size = 3.4 + next() * 3.6;
    blob(
      sheet,
      [
        [x - size, y + 2],
        [x - size * 0.6, y - size],
        [x + size * 0.5, y - size * 1.1],
        [x + size, y + 2],
      ],
      colour,
    );
  }
}

/** Stubble and furrows running away from the reader, between two hedges. */
function acres(sheet: Pen, { palette }: PlaceView): void {
  const { far, farCut, middle } = palette;
  box(sheet, 0, -27, STRIP + 2, 32, far, 0.6);
  // Each furrow runs towards a point beyond the hedge, so that the land lies flat and goes away from the reader.
  const furrows: Gouge[] = [];
  for (let x = 8; x < STRIP - 8; x += 17) {
    const towards = (Math.floor(x / (STRIP / 2)) + 0.5) * (STRIP / 2);
    const angle = Math.atan2(-46, towards - x);
    furrows.push([x, 0, Math.min(46, 25 / -Math.sin(angle)), 1.4, angle]);
  }
  cuts(sheet, middle, furrows);
  cuts(
    sheet,
    farCut,
    furrows.map(([x, y, length, width, angle]): Gouge => [x + 8, y, length * 0.8, width * 0.6, angle]),
  );
  hedge(sheet, { from: 8, to: 318, y: -27 }, middle);
  hedge(sheet, { from: 392, to: 806, y: -27 }, middle);
}

/** Open fields: rolling hills, a village far off, hedges and furrows. */
export const field: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, palette, pan } = view;
    drawHills(pen, { height: 72, swing: 18, colour: palette.far, cut: palette.farCut, seed: 0.7 }, pan * 0.08);
    drawStrip(pen, { key: `field village ${light}`, top: -122 }, pan * 0.08, (sheet) => village(sheet, view));
    drawHills(pen, { height: 42, swing: 13, colour: palette.middle, cut: palette.middleCut, seed: 2.9 }, pan * 0.18);
    drawStrip(pen, { key: `field acres ${light}`, top: -44 }, pan * 0.4, (sheet) => acres(sheet, view));
    if (light !== 'night') birds(pen, view);
  },
  ground: 'grass',
};
