import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { cuts, line, shape, type Gouge } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { PlaceView } from './place.js';
import { mirrored } from './sky.js';
import { drawStrip } from './strip.js';

/** The sea from its horizon down to the ground: the strokes on it grow as the water comes nearer. */
export function drawSea(pen: Pen, { light, palette, pan }: PlaceView, horizon: number): void {
  drawStrip(pen, { key: `sea ${light} ${horizon}`, top: horizon - 4 }, pan * 0.06, (sheet) => {
    sheet.beginPath();
    sheet.rect(0, horizon, STRIP + 2, 8 - horizon);
    sheet.fill(palette.water);
    const next = series(47);
    const swell: Gouge[] = [];
    const lights: Gouge[] = [];
    for (let index = 0; index < 340; index += 1) {
      const depth = next() ** 1.6;
      const x = next() * (STRIP - 60);
      const stroke: Gouge = [x, horizon + 1.6 + depth * -horizon, 6 + depth * 46, 0.4 + depth * 1.4];
      (index % 4 === 0 ? lights : swell).push(stroke);
    }
    cuts(sheet, palette.waterCut, swell);
    cuts(sheet, palette.farCut, lights);
  });
}

/** Crests that run across the sea, and under the sun or the moon their broken image. */
export function drawCrests(pen: Pen, view: PlaceView, horizon: number): void {
  const { palette, time, pan } = view;
  const depth = -horizon;
  const crests: Gouge[] = [];
  for (let index = 0; index < 16; index += 1) {
    const share = chance(index + 3);
    const x = (((chance(index + 37) * 520 + time * (4 + share * 9) - pan * 0.1) % 520) + 520) % 520;
    const rise = Math.sin(time * 1.3 + index * 2);
    if (rise > 0) crests.push([x - 60, horizon + 6 + share * (depth - 8), 8 + share * 24, rise * (0.8 + share)]);
  }
  cuts(pen, palette.farCut, crests);
  const there = mirrored(view);
  if (there === null) return;
  const sun = there.of === 'sun';
  const image: Gouge[] = [];
  for (let index = 0; index < 11; index += 1) {
    const share = index / 11;
    const width = (sun ? 18 : 8) + share * (sun ? 34 : 18) + Math.sin(time * 2.2 + index * 2) * 6;
    const x = (sun ? 292 : 345) - width / 2 + Math.sin(time + index) * 4;
    image.push([x, horizon + 3 + share * share * (depth - 8) + share * 4, width, 0.7 + share]);
  }
  pen.save();
  pen.fade(there.alpha);
  cuts(pen, sun ? '#F1E2B8' : '#8C9AA2', image);
  pen.restore();
}

/** Gulls, far off: two strokes each, turning on the wind. */
export function gulls(pen: Pen, { palette, time, pan }: PlaceView, at: number): void {
  for (let gull = 0; gull < 3; gull += 1) {
    const x = ((((at + gull * 46 + Math.sin(time * 0.4 + gull) * 22 - pan * 0.04) % 480) + 480) % 480) - 30;
    const y = -196 - gull * 17 + Math.sin(time * 0.9 + gull * 2) * 6;
    const wing = 2.6 + Math.sin(time * 3 + gull) * 2;
    line(
      pen,
      [
        [x - 8, y + 1],
        [x - 3.6, y - wing],
        [x, y],
        [x + 3.6, y - wing],
        [x + 8, y + 1],
      ],
      palette.near,
      1.2,
    );
  }
}

/** A headland running out into the sea from the side: its cliff, and the land on top. */
export function headland(
  pen: Pen,
  { palette }: PlaceView,
  { x, width, height, foot }: { x: number; width: number; height: number; foot: number },
): void {
  if (x > STAGE_WIDTH + 10 || x + width < -10) return;
  shape(
    pen,
    [
      [x, foot + 2],
      [x + width * 0.08, foot - height * 0.72],
      [x + width * 0.14, foot - height * 0.7],
      [x + width * 0.2, foot - height],
      [x + width * 0.46, foot - height * 0.88],
      [x + width * 0.66, foot - height * 0.95],
      [x + width * 0.72, foot - height * 0.62],
      [x + width * 0.85, foot - height * 0.5],
      [x + width * 0.88, foot - height * 0.16],
      [x + width * 1.04, foot + 2],
    ],
    palette.far,
    1.2,
    Math.round(width),
  );
  const cracks: Gouge[] = [];
  for (let at = 0; at < 9; at += 1) {
    const share = 0.08 + at * 0.085 + chance(at) * 0.04;
    cracks.push([x + width * share, foot - height * (0.62 + chance(at + 9) * 0.1), height * 0.4, 0.9, 1.62]);
  }
  cracks.push([x + width * 0.21, foot - height + 2, width * 0.24, 0.9, 0.12]);
  // Surf breaking at its foot.
  for (let at = 0; at < 7; at += 1) cracks.push([x + width * at * 0.15, foot + 1 + (at % 2) * 3, width * 0.13, 1.3]);
  cuts(pen, palette.farCut, cracks);
}
