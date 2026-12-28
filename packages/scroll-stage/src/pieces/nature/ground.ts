import { curve, cuts, type Gouge, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, RUST, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

/** Where the surface lies, below the top of the box, to leave room for what grows on it. */
const surfaceOf = (height: number): number => -height / 2 + Math.min(height * 0.12, 9);

/** The wavy bottom of a layer at a share of the depth. */
function bed(pen: Pen, share: number, { width, height, seed }: PieceLook, colour: string): void {
  const top = surfaceOf(height);
  const level = top + (height / 2 - top) * share;
  const steps = Math.max(3, Math.round(width / 28));
  pen.beginPath();
  pen.moveTo(-width / 2, height / 2);
  for (let step = 0; step <= steps; step += 1) {
    const x = -width / 2 + (step / steps) * width;
    const wave = (chance(step + seed + share * 40) - 0.5) * Math.min(9, height * 0.08);
    pen.lineTo(x, level + wave);
  }
  pen.lineTo(width / 2, height / 2);
  pen.closePath();
  pen.fill(colour);
  pen.stroke(INK, 1.4);
}

/** Stones in the clay, and roots' crumbs in the dark earth above. */
function stones(pen: Pen, { width, height, seed }: PieceLook): void {
  const top = surfaceOf(height);
  const deep = height / 2 - top;
  const count = Math.round(clamp((width * deep) / 1100, 3, 30));
  for (let index = 0; index < count; index += 1) {
    const x = -width / 2 + chance(index * 5 + seed) * width;
    const y = top + deep * (0.34 + chance(index * 7 + 1) * 0.3);
    const size = clamp(deep * 0.05, 2, 6) * (0.7 + chance(index + 9) * 0.8);
    pen.beginPath();
    pen.ellipse(x, y, size * 1.3, size, chance(index) * 2, 0, TAU);
    pen.stroke(INK, 1.4);
    pen.fill(index % 3 === 0 ? CREAM : WARM[0]);
  }
}

/** The grain of the dark earth and the joints of the rock under it. */
function grain(pen: Pen, { width, height, seed, thread }: PieceLook): void {
  const top = surfaceOf(height);
  const deep = height / 2 - top;
  const count = Math.round(clamp((width * deep) / 320, 6, 110));
  const crumbs: Gouge[] = [];
  for (let index = 0; index < count; index += 1) {
    const x = -width / 2 + chance(index * 3 + seed) * (width - 8);
    crumbs.push([x, top + 4 + chance(index * 11 + 2) * deep * 0.24, 3 + chance(index) * 5, 0.8]);
  }
  cuts(pen, thread ? INK : WARM[0], crumbs);
  const blocks = Math.round(clamp(width / 34, 2, 14));
  pen.beginPath();
  for (let index = 0; index < blocks; index += 1) {
    const x = -width / 2 + ((index + 0.2 + chance(index + seed) * 0.6) / blocks) * width;
    const y = top + deep * (0.74 + chance(index + 4) * 0.08);
    pen.moveTo(x, y);
    pen.lineTo(x + 3 - chance(index + 6) * 8, height / 2);
    pen.moveTo(x, y + deep * 0.08);
    pen.lineTo(x + 9 + chance(index + 8) * 8, y + deep * 0.1);
  }
  pen.stroke(INK, 1.1);
}

/** Tufts of grass along the top. */
function tufts(pen: Pen, { width, height, seed, time, thread }: PieceLook): void {
  const top = surfaceOf(height);
  const rise = Math.min(height * 0.12, 9);
  const count = Math.round(clamp(width / 26, 2, 16));
  pen.beginPath();
  for (let index = 0; index < count; index += 1) {
    const x = -width / 2 + 4 + ((index + chance(index + seed) * 0.7) / count) * (width - 8);
    const sway = Math.sin(time * 0.9 + index) * 0.8;
    for (const lean of [-3, 0.5, 3.5]) {
      pen.moveTo(x + lean * 0.3, top + 1);
      pen.quadraticCurveTo(x + lean * 0.5, top - rise * 0.6, x + lean + sway, top - rise * (lean === 0.5 ? 1 : 0.72));
    }
  }
  inked(pen, 1.3, thread ? YELLOW : INK, thread ? INK : PAPER);
}

/** All the layers, over the whole width of the box. */
function layers(pen: Pen, look: PieceLook): void {
  const { width, height, thread } = look;
  const top = surfaceOf(height);
  pen.beginPath();
  pen.rect(-width / 2, top, width, height / 2 - top);
  pen.fill(thread ? YELLOW : WARM[3]);
  bed(pen, 0.3, look, thread ? CREAM : RUST);
  bed(pen, 0.68, look, WARM[1]);
  stones(pen, look);
  grain(pen, look);
}

/** One side of the crack: from the edge of the box to the broken line, `gap` wide at the top and closed at the foot. */
function side(pen: Pen, which: -1 | 1, gap: number, { width, height, seed }: PieceLook): void {
  const top = surfaceOf(height);
  const crack = Array.from({ length: 7 }, (_, step): Spot => {
    const share = step / 6;
    const jag = (chance(step * 3 + seed) - 0.5) * Math.min(14, width * 0.1);
    return [jag + which * gap * mix(0.5, 0.06, share), mix(top, height / 2, share)];
  });
  pen.beginPath();
  pen.moveTo((which * width) / 2, top);
  for (const spot of crack) pen.lineTo(...spot);
  pen.lineTo((which * width) / 2, height / 2);
  pen.closePath();
}

/** The ground cut open: grass, dark earth, clay with stones, and rock. Split, a crack runs down through it. */
export const drawGround: DrawPiece = (pen, look) => {
  const { width, height, thread } = look;
  const split = look.is('split');
  const gap = split * clamp(width * 0.16, 7, 46);
  const halves = split > 0.01 ? ([-1, 1] as const) : ([0] as const);
  for (const half of halves) {
    const path = (): void => {
      if (half === 0) {
        pen.beginPath();
        pen.rect(-width / 2 + 0.8, surfaceOf(height), width - 1.6, height / 2 - surfaceOf(height) - 0.8);
      } else side(pen, half, gap, look);
    };
    path();
    inked(pen, 2);
    pen.save();
    path();
    pen.clip();
    layers(pen, look);
    pen.restore();
    path();
    pen.stroke(INK, 1.6);
  }
  if (split <= 0.01) tufts(pen, look);
  else {
    // Grass stays on either lip, and crumbs hang in the crack.
    for (const half of [-1, 1] as const) {
      pen.save();
      pen.beginPath();
      pen.rect(half < 0 ? -width / 2 : gap / 2 + 4, -height / 2, width / 2 - gap / 2 - 4, height);
      pen.clip();
      tufts(pen, look);
      pen.restore();
    }
    for (let index = 0; index < 4; index += 1) {
      const y = mix(surfaceOf(height) + 6, height * 0.2, chance(index + 70));
      curve(pen, [
        [-3 + index, y - 2.6],
        [1 + index, y],
        [-2 + index, y + 2.4],
      ]);
      pen.fill(thread ? YELLOW : INK);
    }
  }
};
