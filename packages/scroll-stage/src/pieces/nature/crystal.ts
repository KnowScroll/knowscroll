import { cuts, line, shape, type Spot } from '../../pen/marks.js';
import { chance, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, WATER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from './edge.js';

/** One column of the cluster: where its foot is, how broad and tall it is, and how it leans, as parts of the box. */
const COLUMNS = [
  { x: -0.22, wide: 0.24, tall: 0.62, lean: -0.3 },
  { x: 0.24, wide: 0.22, tall: 0.54, lean: 0.34 },
  { x: 0.01, wide: 0.33, tall: 0.9, lean: 0.02 },
] as const;

/** A closed outline whose corners are rounded off by `round`: 0 leaves them sharp, 1 makes a lump of them. */
function outline(pen: Pen, spots: readonly Spot[], round: number): void {
  const toward = ([x, y]: Spot, [toX, toY]: Spot): Spot => {
    const share = round * 0.46;
    return [mix(x, toX, share), mix(y, toY, share)];
  };
  pen.beginPath();
  spots.forEach((corner, index) => {
    const before = spots[(index + spots.length - 1) % spots.length]!;
    const after = spots[(index + 1) % spots.length]!;
    const [start, end] = [toward(corner, before), toward(corner, after)];
    if (index === 0) pen.moveTo(...start);
    else pen.lineTo(...start);
    pen.quadraticCurveTo(corner[0], corner[1], ...end);
  });
  pen.closePath();
}

/** A six-sided column with its point, standing on 0,0. Melting, it shrinks and its corners round off. */
function column(pen: Pen, wide: number, tall: number, melt: number, thread: boolean): void {
  const high = tall * (1 - melt * 0.46);
  const half = (wide / 2) * (1 - melt * 0.16);
  const point = wide * mix(0.62, 0.48, melt);
  const spots: readonly Spot[] = [
    [-half, 0],
    [-half, -high + point],
    [-half * 0.1, -high],
    [half, -high + point * 0.8],
    [half, 0],
  ];
  outline(pen, spots, melt * 0.82);
  inked(pen, 2.6);
  pen.fill(thread ? YELLOW : PAPER);
  // The shaded face, and the edges where the faces meet. Melting, the edges are the first thing to go.
  pen.save();
  outline(pen, spots, melt * 0.82);
  pen.clip();
  shape(
    pen,
    [
      [half * 0.22, 0],
      [half * 0.22, -high + point * 1.15],
      [half, -high + point * 0.8],
      [half, 0],
    ],
    thread ? '#C99A17' : WARM[0],
    0,
  );
  pen.fade(1 - melt);
  for (const edge of [
    [
      [-half, -high + point],
      [half * 0.22, -high + point * 1.15],
      [half, -high + point * 0.8],
    ],
    [
      [-half * 0.1, -high],
      [half * 0.22, -high + point * 1.15],
      [half * 0.22, 0],
    ],
  ] as const)
    line(pen, edge, INK, 1.2);
  cuts(pen, INK, [
    [-half * 0.62, -high * 0.7, high * 0.22, 0.8, 1.57],
    [-half * 0.4, -high * 0.36, high * 0.14, 0.7, 1.57],
    [half * 0.5, -high * 0.4, half * 0.4, 0.8, -0.5],
  ]);
  pen.restore();
  if (melt <= 0.04) return;
  // Wet: a long gleam down the face.
  pen.save();
  pen.fade(melt);
  line(
    pen,
    [
      [-half * 0.56, -high * 0.66],
      [-half * 0.6, -high * 0.2],
    ],
    WATER,
    2.4,
  );
  pen.restore();
}

/** A drop hanging by its tail, its round end down. */
function drop(pen: Pen, x: number, y: number, size: number, thread: boolean): void {
  pen.beginPath();
  pen.moveTo(x, y - size * 2.2);
  pen.quadraticCurveTo(x + size * 1.3, y - size * 0.2, x + size * 0.8, y + size * 0.4);
  pen.quadraticCurveTo(x, y + size * 1.4, x - size * 0.8, y + size * 0.4);
  pen.quadraticCurveTo(x - size * 1.3, y - size * 0.2, x, y - size * 2.2);
  pen.closePath();
  inked(pen, 1.6);
  pen.fill(thread ? '#FFF0A0' : '#C9DAD8');
}

/** The water of what has melted: a wide puddle round the foot, and drops running down the faces into it. */
function melted(pen: Pen, melt: number, { width, height, time, thread }: PieceLook): void {
  const foot = height / 2 - 3;
  const reach = width * (0.2 + melt * 0.28);
  const deep = Math.max(3, height * 0.075) * melt;
  pen.beginPath();
  pen.moveTo(-reach, foot);
  pen.bezierCurveTo(-reach * 0.7, foot - deep * 1.4, -reach * 0.3, foot - deep * 0.3, 0, foot - deep * 0.9);
  pen.bezierCurveTo(reach * 0.35, foot - deep * 1.5, reach * 0.75, foot - deep * 0.6, reach, foot);
  pen.quadraticCurveTo(reach * 0.5, foot + 3, 0, foot + 2);
  pen.quadraticCurveTo(-reach * 0.55, foot + 3, -reach, foot);
  pen.closePath();
  inked(pen, 1.8);
  pen.fill(thread ? '#FFF0A0' : WATER);
  cuts(pen, PAPER, [
    [-reach * 0.62, foot - deep * 0.3, reach * 0.3, 0.9, 0],
    [reach * 0.28, foot - deep * 0.45, reach * 0.34, 0.9, 0],
  ]);
  const size = Math.max(2, Math.min(5, width * 0.035)) * melt;
  for (const [index, x] of [-0.27, 0.29, 0.05].entries()) {
    const fall = (((time * 0.4 + chance(index + 3)) % 1) + 1) % 1;
    drop(pen, width * x, mix(foot - height * 0.24, foot - deep - size, fall * fall), size, thread);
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
