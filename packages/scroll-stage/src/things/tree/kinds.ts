import { blob, box, cuts, dot, limb, type Gouge, type Spot } from '../../pen/marks.js';
import { series, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

export type TreeKind = 'bare' | 'leafy' | 'pine' | 'palm';

/** A winter tree: a trunk that forks and forks again, each fork thinner than the one before. */
function bare(pen: Pen, tones: Tones, variant: number): void {
  const next = series(variant * 17 + 5);
  const branch = (x: number, y: number, angle: number, length: number, width: number, depth: number): void => {
    const end: Spot = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
    limb(pen, [x, y], end, width, width * 0.64, tones.ink);
    if (depth < 1) return;
    const forks = depth > 3 ? 2 : 2 + (next() > 0.55 ? 1 : 0);
    for (let fork = 0; fork < forks; fork += 1) {
      const spread = (fork - (forks - 1) / 2) * (0.66 + next() * 0.3) + (next() - 0.5) * 0.35;
      branch(...end, angle + spread, length * (0.66 + next() * 0.14), width * 0.62, depth - 1);
    }
  };
  pen.save();
  // Each variant forks its own way; the wider ones are drawn in, so that all keep to the width of a tree.
  pen.scale([0.86, 0.76, 0.8][variant] ?? 0.8, 1);
  branch(0, 3, -Math.PI / 2 + (variant - 1) * 0.07, 40, 11, 5);
  pen.restore();
  cuts(pen, tones.mid, [
    [-1.6, -6, 24, 0.6, -Math.PI / 2 + 0.05],
    [2, -12, 22, 0.5, -Math.PI / 2 - 0.02],
    [-3, 0, 14, 0.6, -Math.PI / 2 - 0.12],
  ]);
}

/** The crown of a leafy tree as clumps: x, y and radius. */
const CLUMPS = [
  [-27, -70, 25],
  [28, -72, 25],
  [-33, -92, 20],
  [33, -94, 19],
  [-16, -108, 25],
  [18, -110, 23],
  [1, -86, 30],
  [2, -118, 16],
] as const;

/** One clump of leaves with a ragged edge. */
function clump(pen: Pen, x: number, y: number, radius: number, colour: string, turn: number): void {
  const spots: Spot[] = Array.from({ length: 20 }, (_, index) => {
    const angle = turn + (index / 20) * TAU;
    const reach = radius * (index % 2 === 0 ? 1.06 : 0.9);
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach * 0.88];
  });
  blob(pen, spots, colour);
}

function leafy(pen: Pen, tones: Tones, variant: number): void {
  const { ink, cut, mid } = tones;
  const next = series(variant * 29 + 2);
  limb(pen, [0, 3], [0, -52], 14, 9, ink);
  limb(pen, [0, -40], [-20, -70], 8, 4, ink);
  limb(pen, [1, -46], [22, -74], 7, 3, ink);
  limb(pen, [-6, 1], [-13, 3], 5, 2, ink);
  limb(pen, [5, 1], [13, 3], 5, 2, ink);
  cuts(pen, mid, [
    [-3, -4, 34, 0.8, -Math.PI / 2 + 0.03],
    [3, -10, 26, 0.6, -Math.PI / 2 - 0.02],
  ]);
  CLUMPS.forEach(([x, y, radius], index) =>
    clump(pen, x + (next() - 0.5) * 5, y + (next() - 0.5) * 5, radius, ink, index + variant),
  );
  // Each clump is lit from above on the left: short leaf-shaped cuts follow its round.
  const leaves: Gouge[] = [];
  const shaded: Gouge[] = [];
  CLUMPS.forEach(([x, y, radius]) => {
    for (let leaf = 0; leaf < 9; leaf += 1) {
      const angle = Math.PI * 0.95 + next() * Math.PI * 0.8;
      const reach = radius * (0.34 + next() * 0.48);
      const at: Gouge = [
        x + Math.cos(angle) * reach,
        y + Math.sin(angle) * reach * 0.88,
        3.6 + next() * 3,
        1,
        angle + Math.PI / 2,
      ];
      (leaf < 5 ? leaves : shaded).push(at);
    }
  });
  cuts(pen, mid, shaded);
  cuts(pen, cut, leaves);
}

/** The tiers of a fir from the top down: how high each hem hangs and how far out it reaches. */
const TIERS = [
  [-102, 17],
  [-82, 27],
  [-62, 36],
  [-41, 45],
  [-19, 53],
] as const;

function pine(pen: Pen, tones: Tones, variant: number): void {
  const { ink, cut, mid } = tones;
  box(pen, -5, -24, 10, 27, ink, 0.4);
  const next = series(variant * 13 + 7);
  TIERS.toReversed().forEach(([hem, reach]) => {
    const top = hem - 32;
    const teeth: Spot[] = [];
    const count = Math.round(reach / 6);
    for (let tooth = 0; tooth <= count * 2; tooth += 1) {
      const x = reach - (tooth / (count * 2)) * reach * 2;
      const droop = Math.abs(x / reach) * 6;
      teeth.push([x, hem + (tooth % 2 === 0 ? droop + next() * 2.6 : droop - 4.6)]);
    }
    pen.beginPath();
    pen.moveTo(0, top);
    pen.quadraticCurveTo(reach * 0.34, hem - 9, reach, hem + 6);
    for (const spot of teeth) pen.lineTo(...spot);
    pen.quadraticCurveTo(-reach * 0.34, hem - 9, 0, top);
    pen.closePath();
    pen.fill(ink);
    const needles: Gouge[] = [];
    for (let stroke = 0; stroke < count * 2; stroke += 1) {
      const x = -reach * 0.72 + next() * reach * 1.44;
      needles.push([x * 0.5, hem - 16 + Math.abs(x) * 0.2 + next() * 6, 6 + next() * 6, 0.65, x < 0 ? 2.45 : 0.7]);
    }
    cuts(pen, mid, needles);
    cuts(pen, cut, [
      [-reach * 0.16, hem - 15, reach * 0.8, 0.8, 2.62],
      [-reach * 0.3, hem - 6, reach * 0.4, 0.55, 2.8],
    ]);
  });
  limb(pen, [0, -130], [0, -112], 1.4, 4, ink);
}

/** One frond: a rib that bends over and falls, with its leaflets as teeth along both edges. */
function frond(pen: Pen, from: Spot, angle: number, length: number, droop: number, tones: Tones): void {
  const tip: Spot = [from[0] + Math.cos(angle) * length, from[1] + Math.sin(angle) * length + droop];
  const bend: Spot = [from[0] + Math.cos(angle) * length * 0.55, from[1] + Math.sin(angle) * length * 0.55 - 14];
  const at = (share: number): Spot => [
    (1 - share) ** 2 * from[0] + 2 * (1 - share) * share * bend[0] + share ** 2 * tip[0],
    (1 - share) ** 2 * from[1] + 2 * (1 - share) * share * bend[1] + share ** 2 * tip[1],
  ];
  const leaves: Gouge[] = [];
  for (let leaf = 1; leaf < 11; leaf += 1) {
    const share = leaf / 11.5;
    const spot = at(share);
    const ahead = at(share + 0.05);
    const way = Math.atan2(ahead[1] - spot[1], ahead[0] - spot[0]);
    const long = 17 * (1 - share * 0.55);
    for (const side of [1.05, -1.05]) leaves.push([...spot, long, 2.3 * (1 - share * 0.4), way + side]);
  }
  cuts(pen, tones.ink, leaves);
  pen.beginPath();
  pen.moveTo(...from);
  pen.quadraticCurveTo(...bend, ...tip);
  pen.stroke(tones.ink, 2.6);
  pen.beginPath();
  pen.moveTo(...from);
  pen.quadraticCurveTo(...bend, ...at(0.9));
  pen.stroke(tones.cut, 0.6);
}

function palm(pen: Pen, tones: Tones, variant: number): void {
  const { ink, cut } = tones;
  const lean = (variant - 1) * 4;
  const trunk = (share: number): Spot => [
    -14 * (1 - share) ** 2 + 2 * (1 - share) * share * -16 + share ** 2 * (8 + lean),
    -share * 98,
  ];
  for (let ringAt = 0; ringAt < 14; ringAt += 1)
    limb(pen, trunk(ringAt / 14), trunk((ringAt + 1) / 14), 12.5 - ringAt * 0.42, 10.4 - ringAt * 0.42, ink);
  cuts(
    pen,
    cut,
    Array.from({ length: 12 }, (_, index): Gouge => {
      const [x, y] = trunk((index + 0.6) / 13);
      return [x - 4.4, y + 1, 8.6, 0.6, -0.16];
    }),
  );
  const head = trunk(1);
  for (const [angle, length, droop] of [
    [-Math.PI * 0.93, 46, 16],
    [-Math.PI * 0.74, 40, 5],
    [-Math.PI * 0.52, 28, -2],
    [-Math.PI * 0.27, 42, 5],
    [-Math.PI * 0.06, 46, 18],
    [Math.PI * 0.1, 36, 22],
    [Math.PI * 0.88, 36, 26],
  ] as const)
    frond(pen, head, angle, length, droop, tones);
  for (const [x, y] of [
    [-4, 5],
    [4, 6],
    [0, 9],
  ] as const) {
    dot(pen, head[0] + x, head[1] + y, 4.2, ink);
    cuts(pen, cut, [[head[0] + x - 2.6, head[1] + y - 1.4, 4, 0.7, -0.5]]);
  }
}

export const TREES: Readonly<Record<TreeKind, (pen: Pen, tones: Tones, variant: number) => void>> = {
  bare,
  leafy,
  pine,
  palm,
};

/**
 * The flames in the crown of each kind, `x, foot, width, height`, from the top down: each one below covers the foot of one above, so
 * that they burn as one fire and not as a row of lamps.
 */
export const BLAZES: Readonly<Record<TreeKind, readonly (readonly [number, number, number, number])[]>> = {
  bare: [
    [2, -96, 30, 46],
    [-32, -78, 24, 34],
    [31, -84, 24, 36],
    [-16, -68, 34, 52],
    [20, -62, 32, 48],
    [2, -44, 34, 56],
  ],
  leafy: [
    [4, -100, 34, 50],
    [-34, -82, 30, 44],
    [34, -86, 30, 46],
    [-14, -68, 40, 60],
    [20, -66, 38, 56],
    [-34, -54, 26, 36],
    [2, -50, 36, 52],
  ],
  pine: [
    [0, -94, 26, 44],
    [-13, -62, 30, 46],
    [15, -68, 28, 44],
    [-30, -30, 28, 40],
    [28, -34, 28, 42],
    [0, -24, 36, 58],
  ],
  palm: [
    [8, -108, 30, 40],
    [-20, -92, 26, 36],
    [34, -90, 26, 36],
    [-2, -84, 34, 44],
    [20, -86, 30, 40],
    [-6, -48, 18, 30],
  ],
};
