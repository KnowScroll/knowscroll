import { box, line, shape, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import { drawFlames } from '../flame.js';
import type { DrawThing, Look } from '../look.js';
import { between } from '../animals/rig.js';
import { segment } from '../segment.js';

/** The outline of the bag, from its mouth round over the crown: full, and then torn and collapsing. */
const FULL: readonly Spot[] = [
  [-9, -46],
  [-26, -62],
  [-42, -86],
  [-42, -108],
  [-28, -129],
  [0, -139],
  [28, -129],
  [42, -108],
  [42, -86],
  [26, -62],
  [9, -46],
];
const LIMP: readonly Spot[] = [
  [-9, -46],
  [-13, -66],
  [-30, -84],
  [-16, -100],
  [-34, -124],
  [-4, -112],
  [12, -137],
  [20, -108],
  [36, -112],
  [12, -74],
  [9, -46],
];

function bagPath(pen: Pen, spots: readonly Spot[]): void {
  const [first, ...rest] = spots;
  if (!first) return;
  pen.beginPath();
  pen.moveTo(...first);
  rest.forEach((spot, index) => {
    const after = rest[index + 1];
    if (after) pen.quadraticCurveTo(spot[0], spot[1], (spot[0] + after[0]) / 2, (spot[1] + after[1]) / 2);
    else pen.lineTo(...spot);
  });
  pen.closePath();
}

function gores(pen: Pen, look: Look): void {
  const { ink, cut } = look.tones;
  // Every other gore dark, each a slice of the round.
  const bulge = [-58, -40, -13, 13, 40, 58];
  for (let gore = 0; gore < bulge.length - 1; gore += 2) {
    const [left, right] = [bulge[gore] ?? 0, bulge[gore + 1] ?? 0];
    pen.beginPath();
    pen.moveTo(left * 0.14, -44);
    pen.bezierCurveTo(left * 1.25, -70, left * 1.25, -124, 0, -142);
    pen.bezierCurveTo(right * 1.25, -124, right * 1.25, -70, right * 0.14, -44);
    pen.closePath();
    pen.fill(ink);
  }
  line(
    pen,
    [
      [-50, -82],
      [0, -76],
      [50, -82],
    ],
    cut,
    4,
  );
  line(
    pen,
    [
      [-50, -82],
      [0, -76],
      [50, -82],
    ],
    ink,
    1,
  );
}

/** The bag in gores of two colours, with a band round its middle. */
function bag(pen: Pen, falling: number, look: Look): void {
  const { ink, paper, cut } = look.tones;
  const flutter = Math.sin(look.time * 11) * 2.4 * falling;
  const spots = between(FULL, LIMP, falling).map(([x, y], index): Spot => [
    x + (index % 2 === 0 ? flutter : -flutter),
    y,
  ]);
  bagPath(pen, spots);
  pen.fill(look.thread ? YELLOW : paper);
  pen.save();
  bagPath(pen, spots);
  pen.clip();
  gores(pen, look);
  pen.restore();
  bagPath(pen, spots);
  pen.stroke(ink, 2);
  if (falling > 0.3) {
    for (const crease of [
      [
        [-20, -96],
        [-6, -88],
        [-10, -70],
      ],
      [
        [18, -104],
        [8, -90],
        [16, -84],
      ],
    ] as const) {
      line(pen, crease, cut, 1.3);
    }
  }
}

function basket(pen: Pen, { tones }: Look): void {
  const { ink, cut } = tones;
  shape(
    pen,
    [
      [-13, -18],
      [13, -18],
      [10.6, -1],
      [-10.6, -1],
    ],
    ink,
    0.3,
  );
  box(pen, -14.4, -20.6, 28.8, 4, ink);
  for (let weave = 0; weave < 3; weave += 1)
    line(
      pen,
      [
        [-10.6, -13 + weave * 4.6],
        [10.6, -13 + weave * 4.6],
      ],
      cut,
      0.8,
      [3, 2.4],
    );
}

function ropesAndBurner(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  const falling = look.is('falling');
  const glow = look.thread ? YELLOW_RGB : EMBER_RGB;
  for (const [top, foot] of [
    [-9, -13],
    [-3, -5],
    [3, 5],
    [9, 13],
  ] as const) {
    line(
      pen,
      [
        [top, -46],
        [(top + foot) / 2 + falling * 5, -32],
        [foot, -20],
      ],
      ink,
      0.9,
    );
  }
  if (falling < 0.6) {
    pen.save();
    pen.fade(1 - falling);
    pen.glow(0, -38, 18, glow, 0.8);
    drawFlames(pen, { x: 0, y: -29, width: 9, height: 18, seed: 4 }, look.time, look.thread);
    pen.restore();
  }
  box(pen, -7, -30, 14, 3, ink);
  basket(pen, look);
}

function rushingAir(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  const falling = look.is('falling');
  // The air rushing past as it drops.
  if (falling > 0.02) {
    pen.save();
    pen.fade(falling);
    for (let streak = 0; streak < 6; streak += 1) {
      const age = (((look.time * 1.5 + chance(streak)) % 1) + 1) % 1;
      const x = (streak < 3 ? -44 : 30) + (streak % 3) * 7;
      const y = -18 - age * 100;
      segment(pen, [x, y], [x, y - 16], ink, 1);
    }
    // Pieces of the torn cloth.
    for (let rag = 0; rag < 3; rag += 1) {
      const turn = look.time * 4 + rag * (TAU / 3);
      const [x, y] = [-34 + rag * 34, -128 - rag * 3];
      shape(
        pen,
        [
          [x, y],
          [x + Math.cos(turn) * 7, y + Math.sin(turn) * 4],
          [x + 2, y + 6],
        ],
        rag === 1 ? CREAM : WARM[1],
        0.3,
        rag + 1,
      );
    }
    pen.restore();
  }
}

/** A hot-air balloon: sailing with its burner lit, or coming down with the bag torn and empty. */
export const balloon: DrawThing = (pen, look) => {
  const falling = look.is('falling');
  const sway = Math.sin(look.time * 0.9 + look.seed) * 0.03;
  pen.save();
  pen.translate(0, -70);
  pen.rotate(sway + falling * (0.22 + Math.sin(look.time * 3) * 0.05));
  pen.translate(0, 70);
  const glow = look.thread ? YELLOW_RGB : EMBER_RGB;
  if (look.thread) pen.glow(0, -95, 72, glow, 0.6);
  bag(pen, falling, look);
  ropesAndBurner(pen, look);
  pen.restore();
  rushingAir(pen, look);
};
