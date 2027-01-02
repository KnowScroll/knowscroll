import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { cuts, type Gouge } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { PlaceView } from './place.js';
import { mirrored } from './sky.js';
import { drawStrip } from './strip.js';

/** The low sun in the water: the colour of its disc. */
const GLINT = '#F1E2B8';

/** Still water from `top` down to the ground, with long quiet strokes on it. */
export function drawWater(pen: Pen, { light, palette, pan }: PlaceView, top: number): void {
  drawStrip(pen, { key: `water ${light} ${top}`, top: top - 4 }, pan * 0.2, (sheet) => {
    sheet.beginPath();
    sheet.rect(0, top, STRIP + 2, 8 - top);
    sheet.fill(palette.water);
    const next = series(91);
    const strokes: Gouge[] = [];
    for (let index = 0; index < 190; index += 1) {
      const depth = next();
      const x = next() * (STRIP - 60);
      strokes.push([x, top + 2 + depth * -top, 9 + depth * 40, 0.5 + depth * 0.9]);
    }
    cuts(sheet, palette.waterCut, strokes);
  });
}

/** Light that moves on the water, and the image of what hangs in the sky. */
export function drawGlints(pen: Pen, view: PlaceView, top: number): void {
  const { palette, time, pan } = view;
  const strokes: Gouge[] = [];
  for (let index = 0; index < 22; index += 1) {
    const x = (((chance(index + 37) * 520 + time * (3 + chance(index) * 5) - pan * 0.25) % 520) + 520) % 520;
    const y = top + 5 + chance(index + 3) * (-top - 9);
    strokes.push([x - 60, y, 8 + chance(index + 2) * 22, 0.55 + 0.35 * Math.sin(time * 1.7 + index)]);
  }
  cuts(pen, palette.farCut, strokes);
  const there = mirrored(view);
  if (there === null) return;
  // The broken image of the sun or the moon, under where it stands.
  const sun = there.of === 'sun';
  const image: Gouge[] = [];
  for (let line = 0; line < 8; line += 1) {
    const width = (sun ? 46 - line * 4 : 22 - line * 2) + Math.sin(time * 2.2 + line * 2) * (sun ? 7 : 4);
    const x = (sun ? 292 : 345) - width / 2 + Math.sin(time + line) * 3;
    image.push([x, top + 4 + line * ((-top - 8) / 8), width, sun ? 1.3 : 0.8]);
  }
  pen.save();
  pen.fade(there.alpha);
  cuts(pen, sun ? GLINT : '#8C9AA2', image);
  pen.restore();
}

/** The water nearest the reader, which a hull sits in. */
export function drawShallows(pen: Pen, { palette, time, pan }: PlaceView, swell: number): void {
  const edge = (x: number): number =>
    -6 + Math.sin((x + pan) * 0.07 + time * 1.4) * swell + Math.sin((x + pan) * 0.19 - time * 2.1) * swell * 0.4;
  pen.beginPath();
  pen.moveTo(0, 6);
  for (let x = 0; x <= STAGE_WIDTH + 6; x += 6) pen.lineTo(x, edge(x));
  pen.lineTo(STAGE_WIDTH + 6, 6);
  pen.fill(palette.water);
  const foam: Gouge[] = [];
  for (let index = 0; index < 18; index += 1) {
    const x = (((index * 27 + chance(index) * 20 - pan) % 486) + 486) % 486;
    foam.push([x - 40, edge(x - 40) + 1.6 + (index % 3) * 1.6, 10 + chance(index + 8) * 14, 0.7]);
  }
  cuts(pen, palette.farCut, foam);
}
