import { cuts, gouge, line, outline, shape, type Spot } from '../../pen/marks.js';
import { series } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER } from '../../pen/tones.js';
import type { Look } from '../look.js';
import { hatch } from './rockface.js';

const HEADLAND: readonly Spot[] = [
  [-149, 2],
  [-146, -52],
  [-120, -82],
  [-88, -94],
  [-55, -122],
  [-12, -138],
  [28, -147],
  [60, -152],
  [86, -151],
  [92, -140],
  [81, -122],
  [89, -96],
  [78, -84],
  [85, -54],
  [76, -36],
  [86, -12],
  [96, 2],
];

function chalkMarks(pen: Pen, look: Look): void {
  const { ink, mid } = look.tones;
  // Buttresses that stand out from the face throw their shadows to the right.
  for (const [x, top, foot, wide] of [
    [52, -144, -46, 9],
    [66, -146, -86, 8],
    [59, -92, -2, 10],
    [74, -62, -4, 7],
  ] as const) {
    shape(
      pen,
      [
        [x, top],
        [x + wide * 0.4, top + 14],
        [x + wide, (top + foot) / 2],
        [x + wide * 0.5, foot - 12],
        [x + wide * 0.8, foot],
        [x + 1, foot - 6],
        [x + wide * 0.35, (top + foot) / 2],
      ],
      mid,
      1.1,
      x,
    );
  }
  const next = series(17);
  pen.beginPath();
  // Upright cracks, long ones from the top and short ones standing on the fallen stone.
  for (let crack = 0; crack < 17; crack += 1) {
    const x = 41 + crack * 2.6 + next() * 3;
    const fromTop = crack % 3 !== 1;
    const long = 18 + next() * (fromTop ? 62 : 34);
    gouge(
      pen,
      x,
      fromTop ? -143 + next() * 8 : -4,
      long,
      1.1 + next(),
      (fromTop ? 1 : -1) * (1.57 + (next() - 0.5) * 0.2),
    );
  }
  // A few beds of darker stone, broken where the cracks cross them.
  for (const [x, y, long] of [
    [40, -112, 22],
    [64, -110, 14],
    [44, -68, 16],
    [66, -38, 12],
    [46, -26, 20],
  ] as const) {
    gouge(pen, x, y, long, 2, -0.08);
  }
  pen.fill(ink);
}

/** The pale face of the drop: beds of stone lying level, broken by upright cracks. */
function face(pen: Pen, look: Look): void {
  const { paper } = look.tones;
  shape(
    pen,
    [
      [44, -143],
      [84, -147],
      [88, -140],
      [77, -121],
      [85, -97],
      [74, -84],
      [81, -55],
      [72, -36],
      [82, -12],
      [88, -2],
      [38, -2],
      [46, -30],
      [36, -52],
      [46, -78],
      [38, -104],
    ],
    paper,
    1,
    6,
  );
  chalkMarks(pen, look);
}

export function cliffBody(pen: Pen, look: Look): void {
  const { ink, cut, mid } = look.tones;
  outline(pen, HEADLAND, 1.2, 9);
  pen.fill(ink);
  face(pen, look);
  hatch(pen, mid, { from: [-20, -118], to: [-118, -28], rows: 10, length: 28, angle: 2.5, seed: 4 });
  hatch(pen, mid, { from: [16, -116], to: [6, -22], rows: 8, length: 24, angle: 1.62, seed: 8 });
  // The turf along the top, which the light catches.
  cuts(pen, cut, [
    [-116, -80, 32, 1.1, -0.34],
    [-80, -97, 34, 1.1, -0.66],
    [-46, -122, 36, 1.1, -0.33],
    [-6, -136, 36, 1.1, -0.2],
    [32, -145, 50, 1.2, -0.06],
  ]);
  pen.beginPath();
  const next = series(5);
  for (let tuft = 0; tuft < 22; tuft += 1) {
    const x = -20 + next() * 104;
    const y = x < 28 ? -138 - (x + 12) * 0.22 : -147 - (x - 28) * 0.13;
    for (const lean of [-0.4, 0, 0.45]) gouge(pen, x, y + 2, 5 + next() * 3, 0.8, -Math.PI / 2 + lean);
  }
  pen.fill(ink);
  // Fallen blocks at the foot.
  for (const [x, size] of [
    [102, 13],
    [120, 8],
    [134, 5],
  ] as const) {
    shape(
      pen,
      [
        [x - size, 2],
        [x - size * 0.7, -size * 0.8],
        [x + size * 0.2, -size],
        [x + size, -size * 0.3],
        [x + size * 0.9, 2],
      ],
      ink,
      0.6,
      x,
    );
    cuts(pen, cut, [[x - size * 0.5, -size * 0.7, size, 0.7, 0.3]]);
  }
}

/** Gulls off the edge and the sea breaking at the foot: they tell how far the drop is. */
export function cliffLife(pen: Pen, { time, tones }: Look): void {
  for (let gull = 0; gull < 4; gull += 1) {
    const x = 104 + gull * 11 + Math.sin(time * 0.7 + gull * 2) * 6;
    const y = -124 + ((gull * 29) % 58) + Math.sin(time * 1.3 + gull) * 3;
    const wing = 2 + Math.sin(time * 5 + gull * 2) * 1.8;
    line(
      pen,
      [
        [x - 6, y - wing],
        [x - 2, y - 1],
        [x, y + 0.6],
        [x + 2, y - 1],
        [x + 6, y - wing],
      ],
      tones.ink,
      1.4,
    );
  }
  pen.beginPath();
  for (let surf = 0; surf < 7; surf += 1) {
    gouge(pen, 74 + surf * 9 + Math.sin(time * 1.8 + surf) * 3, -2 - (surf % 3) * 2.4, 14, 1.4, -0.05);
  }
  pen.fill(PAPER);
}
