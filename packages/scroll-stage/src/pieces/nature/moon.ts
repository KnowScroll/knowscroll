import { blob, gouge, type Spot } from '../../pen/marks.js';
import { chance, clamp, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, WARM, YELLOW } from '../../pen/tones.js';
import type { DrawPiece } from '../look.js';
import { disc } from './edge.js';

/** The dark seas, in parts of the radius. */
const SEAS: readonly (readonly Spot[])[] = [
  [
    [-0.6, -0.5],
    [-0.3, -0.7],
    [0, -0.6],
    [-0.05, -0.35],
    [-0.35, -0.25],
    [-0.55, -0.3],
  ],
  [
    [0.1, -0.55],
    [0.4, -0.5],
    [0.5, -0.25],
    [0.25, -0.1],
    [0.05, -0.3],
  ],
  [
    [-0.8, -0.15],
    [-0.55, -0.2],
    [-0.4, 0.1],
    [-0.55, 0.4],
    [-0.8, 0.3],
  ],
  [
    [-0.25, 0],
    [0.05, -0.1],
    [0.15, 0.15],
    [-0.1, 0.25],
  ],
];

/** Craters, biggest first: a small moon has only the first few. */
const CRATERS = [
  [0.2, 0.6, 0.17],
  [0.6, -0.45, 0.11],
  [-0.45, 0.55, 0.1],
  [0.7, 0.45, 0.085],
  [-0.1, -0.83, 0.08],
  [0.45, 0.76, 0.065],
  [0.8, -0.05, 0.07],
  [-0.7, -0.6, 0.06],
  [-0.05, 0.8, 0.055],
] as const;

function craters(pen: Pen, radius: number): void {
  const count = Math.round(clamp(radius / 6, 3, CRATERS.length));
  for (const [x, y, size] of CRATERS.slice(0, count)) {
    const round = Math.max(1.6, radius * size);
    pen.beginPath();
    pen.arc(x * radius, y * radius, round, 0.6, 3.9);
    pen.stroke(WARM[2], 1.3);
    pen.beginPath();
    pen.arc(x * radius, y * radius, round, 3.9, 6.6);
    pen.stroke(WARM[1], 0.9);
  }
}

/** The Moon, full, with its seas and craters. */
export const drawMoon: DrawPiece = (pen, { width, thread }) => {
  const radius = width / 2 - 2.4;
  disc(pen, 0, 0, radius, thread ? YELLOW : CREAM);
  for (const sea of SEAS) {
    blob(
      pen,
      sea.map(([x, y]): Spot => [x * radius, y * radius]),
      thread ? '#C99A17' : WARM[0],
    );
  }
  craters(pen, radius);
  // The round of it turns away: short cuts along the edge, thickest at the lower right.
  const count = Math.round(clamp(radius * 0.8, 6, 60));
  pen.beginPath();
  for (let index = 0; index < count; index += 1) {
    const angle = -0.6 + chance(index) * 3 + (chance(index + 7) < 0.15 ? Math.PI : 0);
    const reach = radius * (0.93 - chance(index + 30) * chance(index + 31) * 0.22);
    const long = Math.min(radius * 0.3, 4 + chance(index + 60) * 6);
    gouge(pen, Math.cos(angle) * reach, Math.sin(angle) * reach, long, 0.8, angle + TAU / 4);
  }
  pen.fill(INK);
};
