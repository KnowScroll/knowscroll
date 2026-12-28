import { dot, line, shape, type Spot } from '../../pen/marks.js';
import { mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import { cord, faded } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A spot on the cloth as it lies on the table seen at a slant: `u` across and `v` from the far edge to the near one. */
function lying(u: number, v: number): Spot {
  const half = mix(48, 63, v);
  const ripple = Math.sin(u * 9 + v * 2) * 1.6 * v + Math.sin(v * 7 + u * 3) * 1.1;
  return [(u * 2 - 1) * half, mix(-46, -5, v) + ripple];
}

/** The checks woven into it: two broad and two thin lines each way, which follow the folds. */
function checks(pen: Pen, from: number, to: number): void {
  const run = (spot: (share: number) => Spot, width: number, colour: string): void =>
    cord(
      pen,
      Array.from({ length: 7 }, (_, step) => spot(step / 6)),
      colour,
      width,
    );
  for (const u of [0.14, 0.86]) if (u > from && u < to) run((v) => lying(u, v), 4.2, WARM[1]);
  for (const u of [0.22, 0.78]) if (u > from && u < to) run((v) => lying(u, v), 1.1, INK);
  for (const v of [0.17, 0.82]) run((share) => lying(mix(from, to, share), v), 4.2, WARM[1]);
  for (const v of [0.3, 0.69]) run((share) => lying(mix(from, to, share), v), 1.1, INK);
}

/** One flat part of the cloth between two shares of its width, its torn side ragged, with its hem stitched round. */
function panel(pen: Pen, from: number, to: number, ragged: 'left' | 'right' | 'none'): void {
  const tooth = (step: number): number => (step % 2 === 0 ? -0.024 : 0.024);
  const top = Array.from({ length: 7 }, (_, step) => lying(mix(from, to, step / 6), 0));
  const right = Array.from({ length: 7 }, (_, step) => lying(to + (ragged === 'right' ? tooth(step) : 0), step / 6));
  const bottom = Array.from({ length: 7 }, (_, step) => lying(mix(to, from, step / 6), 1));
  const left = Array.from({ length: 7 }, (_, step) =>
    lying(from + (ragged === 'left' ? tooth(step) : 0), 1 - step / 6),
  );
  const round = [...top, ...right, ...bottom, ...left];
  shape(pen, round, PAPER, 0.2);
  checks(pen, from, to);
  line(pen, [...round, round[0]!], INK, 1.3);
  // The hem, along the edges that were not torn.
  const inset = (u: number): number => Math.min(Math.max(u, 0.035), 0.965);
  for (const v of [0.07, 0.93])
    line(
      pen,
      Array.from({ length: 9 }, (_, step) => lying(inset(mix(from, to, step / 8)), v)),
      INK,
      0.7,
      [2.4, 1.8],
    );
}

/** Folded in quarters: the top face with its checks, and the folds stacked along the front. */
function folded(pen: Pen): void {
  const top: readonly Spot[] = [
    [-27, -38],
    [28, -38.6],
    [36, -20],
    [-35, -19],
  ];
  shape(
    pen,
    [
      [-35, -20],
      [36, -21],
      [37, -2],
      [-33, -0.6],
      [-36, -10],
    ],
    PAPER,
    0.4,
  );
  line(
    pen,
    [
      [-35, -20],
      [36, -21],
      [37, -2],
      [-33, -0.6],
      [-36, -10],
      [-35, -20],
    ],
    INK,
    1.3,
  );
  for (const y of [-14, -7.6])
    cord(
      pen,
      [
        [-35.6, y],
        [-26, y + 2],
        [6, y + 0.6],
        [37, y - 0.4],
      ],
      INK,
      1.1,
    );
  cord(
    pen,
    [
      [-29, -17],
      [-33, -13],
      [-29, -9],
    ],
    INK,
    0.9,
  );
  cord(
    pen,
    [
      [-28, -6],
      [-32, -3.6],
      [-28, -1.6],
    ],
    INK,
    0.9,
  );
  shape(pen, top, PAPER, 0.4);
  for (const share of [0.2, 0.74]) {
    line(
      pen,
      [
        [mix(-27, 28, share), -38],
        [mix(-35, 36, share), -19.6],
      ],
      WARM[1],
      4.6,
    );
    line(
      pen,
      [
        [mix(-27, 28, share + 0.09), -38],
        [mix(-35, 36, share + 0.09), -19.6],
      ],
      INK,
      1.1,
    );
    line(
      pen,
      [
        [mix(-35, 36, share), -19],
        [mix(-35, 36, share) + 0.6, -1.6],
      ],
      WARM[1],
      4.6,
    );
  }
  line(
    pen,
    [
      [-31, -29.6],
      [32, -30.4],
    ],
    WARM[1],
    4,
  );
  line(pen, [...top, top[0]!], INK, 1.3);
}

/** The two halves pulled apart, with threads standing out of the torn edges. */
function torn(pen: Pen, apart: number): void {
  for (const side of [-1, 1]) {
    pen.save();
    pen.translate(side * apart * 8, 0);
    panel(pen, side < 0 ? 0 : 0.5, side < 0 ? 0.5 : 1, side < 0 ? 'right' : 'left');
    if (apart > 0.1)
      for (let step = 1; step < 7; step += 1) {
        const [x, y] = lying(0.5 + (step % 2 === 0 ? -0.024 : 0.024), step / 7);
        cord(
          pen,
          [
            [x, y],
            [x - side * 4, y + 0.6],
            [x - side * (5 + (step % 3) * 1.6), y + 3.4],
          ],
          INK,
          0.8,
        );
      }
    pen.restore();
  }
}

/** The tear closed again with big crossed stitches, and the needle left in it. */
function stitches(pen: Pen, share: number): void {
  const seam = Array.from({ length: 7 }, (_, step) =>
    lying(0.5 + (step % 2 === 0 ? -0.012 : 0.012), 0.04 + step * 0.153),
  );
  line(pen, seam, INK, 1.4);
  seam.forEach(([x, y], index) => {
    if (index >= share * seam.length) return;
    line(
      pen,
      [
        [x - 6, y - 2.4],
        [x + 6, y + 2.4],
      ],
      INK,
      1.8,
    );
    line(
      pen,
      [
        [x - 6, y + 2.4],
        [x + 6, y - 2.4],
      ],
      INK,
      1.8,
    );
  });
  faded(pen, share, () => {
    line(
      pen,
      [
        [8, -13],
        [27, -2],
      ],
      INK,
      2.8,
    );
    line(
      pen,
      [
        [9, -12.4],
        [26, -2.6],
      ],
      PAPER,
      1,
    );
    cord(
      pen,
      [
        [9, -12.6],
        [1, -6],
        [-9, -10],
        [-18, -4],
        [-27, -5],
      ],
      INK,
      1.1,
    );
    dot(pen, 10, -11.8, 0.8, PAPER);
  });
}

/** Cloth: folded, spread out, torn in two, or sewn up again. */
export const cloth: DrawThing = (pen, look) => {
  const isTorn = look.is('torn');
  const sewn = look.is('sewn');
  const open = Math.min(1, look.is('spread') + isTorn + sewn);
  faded(pen, 1 - ramp(0.3, 0.7, open), () => folded(pen));
  faded(pen, ramp(0.3, 0.7, open), () => {
    // Sewing closes the two halves as the stitches go in.
    if (isTorn > 0.01) torn(pen, ramp(0, 1, isTorn));
    else panel(pen, 0, 1, 'none');
    if (sewn > 0.01) stitches(pen, ramp(0, 1, sewn));
  });
};
