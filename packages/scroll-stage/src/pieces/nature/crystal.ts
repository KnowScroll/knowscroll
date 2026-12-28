import { cuts, line, shape, type Spot } from '../../pen/marks.js';
import { chance, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, PAPER, WARM, WATER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { body, inked } from './edge.js';

/** One column of the cluster: where its foot is, how broad and tall it is, and how it leans, as parts of the box. */
const COLUMNS = [
  { x: -0.22, wide: 0.24, tall: 0.62, lean: -0.3 },
  { x: 0.24, wide: 0.22, tall: 0.54, lean: 0.34 },
  { x: 0.01, wide: 0.33, tall: 0.9, lean: 0.02 },
] as const;

/** A six-sided column with its point, standing on 0,0. Melting, it sinks and its corners round off. */
function column(pen: Pen, wide: number, tall: number, melt: number, thread: boolean): void {
  const high = tall * (1 - melt * 0.48);
  const half = (wide / 2) * (1 + melt * 0.14);
  const point = wide * mix(0.62, 0.16, melt);
  const spots: Spot[] = [
    [-half, 0],
    [-half * (1 - melt * 0.14), -high + point],
    [-half * 0.1, -high],
    [half * (1 - melt * 0.14), -high + point * 0.8],
    [half, 0],
  ];
  pen.beginPath();
  spots.forEach((spot, index) => (index === 0 ? pen.moveTo(...spot) : pen.lineTo(...spot)));
  pen.closePath();
  inked(pen, 2.6);
  pen.fill(thread ? YELLOW : PAPER);
  // The shaded face, and the edges where the faces meet.
  shape(
    pen,
    [
      [half * 0.22, 0],
      [half * 0.22, -high + point * 1.15],
      [half * (1 - melt * 0.14), -high + point * 0.8],
      [half, 0],
    ],
    thread ? '#C99A17' : WARM[0],
    0,
  );
  line(
    pen,
    [
      [-half * (1 - melt * 0.14), -high + point],
      [half * 0.22, -high + point * 1.15],
      [half * (1 - melt * 0.14), -high + point * 0.8],
    ],
    INK,
    1.2,
  );
  line(
    pen,
    [
      [half * 0.22, -high + point * 1.15],
      [half * 0.22, 0],
    ],
    INK,
    1.2,
  );
  line(
    pen,
    [
      [-half * 0.1, -high],
      [half * 0.22, -high + point * 1.15],
    ],
    INK,
    0.9,
  );
  cuts(pen, INK, [
    [-half * 0.62, -high * 0.7, high * 0.22, 0.8, 1.57],
    [-half * 0.4, -high * 0.36, high * 0.14, 0.7, 1.57],
    [half * 0.5, -high * 0.4, half * 0.4, 0.8, -0.5],
    [half * 0.46, -high * 0.24, half * 0.36, 0.7, -0.5],
  ]);
}

/** The water of what has melted: a puddle at the foot and drops running down. */
function melted(pen: Pen, melt: number, { width, height, time, thread }: PieceLook): void {
  const foot = height / 2 - 3;
  const reach = width * (0.24 + melt * 0.24);
  body(
    pen,
    [
      [-reach, foot],
      [-reach * 0.6, foot - height * 0.06 * melt],
      [0, foot - height * 0.03],
      [reach * 0.64, foot - height * 0.07 * melt],
      [reach, foot + 0.5],
      [0, foot + 2],
    ],
    thread ? '#FFF0A0' : WATER,
    1.8,
  );
  for (let drop = 0; drop < 3; drop += 1) {
    const fall = (((time * 0.45 + chance(drop + 3)) % 1) + 1) % 1;
    const x = width * [-0.3, 0.33, 0.12][drop]!;
    const y = mix(-height * 0.05, foot - 5, fall * fall);
    body(
      pen,
      [
        [x, y - 6 * melt],
        [x + 2.6 * melt, y],
        [x, y + 2.8 * melt],
        [x - 2.6 * melt, y],
      ],
      thread ? '#FFF0A0' : CREAM,
      1.4,
    );
  }
}

/** A cluster of crystals. Melting, they sink, round off and stand in their own water. */
export const drawCrystal: DrawPiece = (pen, look) => {
  const { width, height, time, seed, thread } = look;
  const melt = look.is('melting');
  const foot = height / 2 - 3;
  if (thread) pen.glow(0, 0, width * 0.6, YELLOW_RGB, 0.4);
  for (const { x, wide, tall, lean } of COLUMNS) {
    pen.save();
    pen.translate(x * width, foot - height * 0.02);
    pen.rotate(lean);
    column(pen, wide * width, tall * height * 0.98, melt, thread);
    pen.restore();
  }
  if (melt > 0.04) melted(pen, melt, look);
  // A spark of light that comes and goes on the tallest point.
  const spark = Math.max(0, Math.sin(time * 1.6 + seed)) * (1 - melt);
  if (spark > 0.05) {
    const [x, y] = [width * 0.01, foot - height * 0.8];
    const size = 3 + spark * 4;
    line(
      pen,
      [
        [x - size, y],
        [x + size, y],
      ],
      INK,
      1,
    );
    line(
      pen,
      [
        [x, y - size],
        [x, y + size],
      ],
      INK,
      1,
    );
  }
};
