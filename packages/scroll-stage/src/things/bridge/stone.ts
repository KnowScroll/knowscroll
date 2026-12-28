import { box, bricks, cuts, shape, type Gouge, type Spot } from '../../pen/marks.js';
import { chance, clamp, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';

const ARCH = { half: 42, spring: -18, rise: 44 } as const;

/** The top of the parapet: the road humps over the middle of the river. */
const topAt = (x: number): number => -98 + (x / 180) ** 2 * 12;
const under = (x: number, middle: number): number =>
  ARCH.spring - ARCH.rise * Math.sqrt(Math.max(0, 1 - ((x - middle) / ARCH.half) ** 2));

/** The hole of an arch from right to left, as the outline passes under it. */
const arch = (middle: number): Spot[] => [
  [middle + ARCH.half, 2],
  ...Array.from({ length: 13 }, (_, step): Spot => {
    const angle = (step / 12) * Math.PI;
    return [middle + Math.cos(angle) * ARCH.half, ARCH.spring - Math.sin(angle) * ARCH.rise];
  }),
  [middle - ARCH.half, 2],
];

/** The broken ends on both sides of the middle arch, from the top down. */
const LEFT: readonly Spot[] = [
  [-16, topAt(-16)],
  [-25, -84],
  [-17, -76],
  [-26, -66],
  [-22, under(-22, 0)],
];
const RIGHT: readonly Spot[] = [
  [20, topAt(20)],
  [13, -86],
  [23, -76],
  [16, -68],
  [24, under(24, 0)],
];

const road = (from: number, to: number): Spot[] =>
  Array.from({ length: 9 }, (_, step): Spot => {
    const x = from + ((to - from) * step) / 8;
    return [x, topAt(x)];
  });

function dressing(pen: Pen, side: -1 | 1, tones: Tones): void {
  // Wedge stones round the whole arch, the road, and the coping of the parapet.
  const wedges: Gouge[] = [];
  for (let step = 0; step <= 10; step += 1) {
    const angle = (step / 10) * Math.PI;
    const x = side * 104 + Math.cos(angle) * (ARCH.half + 1.5);
    const y = ARCH.spring - Math.sin(angle) * (ARCH.rise + 1.5);
    wedges.push([x, y, 9, 0.9, Math.atan2(-Math.sin(angle) * ARCH.half, Math.cos(angle) * ARCH.rise)]);
  }
  for (let step = 0; step <= 4; step += 1) {
    const angle = (step / 10) * Math.PI;
    const x = -side * Math.cos(angle) * -(ARCH.half + 1.5);
    const y = ARCH.spring - Math.sin(angle) * (ARCH.rise + 1.5);
    wedges.push([x, y, 9, 0.9, Math.atan2(-Math.sin(angle) * ARCH.half, side * Math.cos(angle) * ARCH.rise)]);
  }
  const from = side === -1 ? -178 : 22;
  for (let x = from; x < from + 150; x += 13) {
    wedges.push([x, topAt(x) + 1.6, 10, 0.8, (x / 180) * 0.13]);
    wedges.push([x + 3, topAt(x) + 11, 11, 0.55, (x / 180) * 0.13]);
  }
  cuts(pen, tones.cut, wedges);
}

function cutwater(pen: Pen, pier: number, tones: Tones): void {
  // The pier has a sharp nose against the water.
  shape(
    pen,
    [
      [pier - 13, 2],
      [pier - 8, -24],
      [pier, -34],
      [pier + 8, -24],
      [pier + 13, 2],
    ],
    tones.ink,
    0.3,
  );
  cuts(pen, tones.cut, [
    [pier, -31, 30, 0.7, Math.PI / 2],
    [pier - 7, -23, 10, 0.6, -0.75],
  ]);
}

/** One side of the bridge: its abutment, pier and arch, up to the broken end over the middle. */
function half(pen: Pen, side: -1 | 1, tones: Tones): void {
  const end = side === -1 ? LEFT : RIGHT;
  const jag = end.slice(1);
  const hollow = arch(0).slice(1, -1);
  // Each side reaches a hair under the crown, so that no light shows through the joints of a whole bridge.
  const spots: Spot[] =
    side === -1
      ? [
          [-180, 2],
          ...road(-180, -16),
          ...jag.map(([x, y]): Spot => [x + 1, y]),
          ...hollow.filter(([x]) => x < -22),
          [-42, 2],
          [-62, 2],
          ...arch(-104),
        ]
      : [
          ...road(20, 180),
          [180, 2],
          ...arch(104),
          [62, 2],
          [42, 2],
          ...hollow.filter(([x]) => x > 24),
          ...jag.map(([x, y]): Spot => [x - 1, y]).toReversed(),
        ];
  shape(pen, spots, tones.ink, 0.35, side + 3);
  dressing(pen, side, tones);
  bricks(pen, { x: side === -1 ? -178 : 148, y: -68, width: 30, height: 64 }, tones.mid, 16, 4);
  cutwater(pen, side * 52, tones);
}

export function stoneSides(pen: Pen, tones: Tones): void {
  half(pen, -1, tones);
  half(pen, 1, tones);
}

/** The crown of the middle arch in three great pieces, which fit into the two broken ends until they fall. */
const CROWN: readonly (readonly Spot[])[] = [
  [...LEFT, [-8, under(-8, 0)], [-4, -80], [-8, topAt(-8)]],
  [
    [-8, topAt(-8)],
    [-4, -80],
    [-8, under(-8, 0)],
    [0, under(0, 0)],
    [10, under(10, 0)],
    [6, -78],
    [10, topAt(10)],
  ],
  [[10, topAt(10)], [6, -78], [10, under(10, 0)], ...RIGHT.toReversed()],
];
/** Where each piece comes to lie: how far it moves, and how it tips. */
const LIE = [
  { x: -8, y: 62, turn: -0.55 },
  { x: 3, y: 66, turn: 0.2 },
  { x: 8, y: 64, turn: 0.7 },
] as const;

export function stoneCrown(pen: Pen, broken: number, tones: Tones): void {
  CROWN.forEach((spots, index) => {
    const lie = LIE[index];
    if (lie === undefined) return;
    const middle = spots.reduce((total, [x]) => total + x, 0) / spots.length;
    const high = spots.reduce((total, [, y]) => total + y, 0) / spots.length;
    // The middle piece goes first.
    const gone = clamp(broken * 1.3 - (index === 1 ? 0 : 0.3));
    const fallen = gone ** 2;
    pen.save();
    pen.translate(middle + lie.x * gone, high + lie.y * fallen);
    pen.rotate(lie.turn * gone);
    shape(
      pen,
      spots.map(([x, y]): Spot => [x - middle, y - high]),
      tones.ink,
      mix(0, 0.9, gone),
      index + 7,
    );
    cuts(pen, tones.cut, [[-7, topAt(middle) - high + 2, 13, 0.8]]);
    pen.restore();
  });
  if (broken <= 0.5) return;
  const settled = clamp(broken * 2 - 1);
  for (let stone = 0; stone < 9; stone += 1) {
    const x = -34 + stone * 8 + chance(stone) * 6;
    const size = (3 + chance(stone + 3) * 5) * settled;
    box(pen, x, -size + 2, size * 1.3, size, tones.ink, 1.6);
  }
}
