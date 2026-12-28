import { curve, cuts, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { FLESH, RUST, WARM, WATER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';

/** The two ventricles: the apex points down to the viewer's right, as in a plate of anatomy. */
const MUSCLE: readonly Spot[] = [
  [-30, -62],
  [-16, -70],
  [4, -66],
  [22, -68],
  [34, -56],
  [36, -40],
  [30, -22],
  [22, -6],
  [14, -2],
  [2, -6],
  [-14, -14],
  [-28, -28],
  [-34, -46],
];
/** The two ears of the upper chambers, lying over the top. */
const RIGHT_EAR: readonly Spot[] = [
  [-30, -76],
  [-18, -78],
  [-8, -68],
  [-12, -58],
  [-18, -63],
  [-22, -55],
  [-27, -61],
  [-34, -52],
  [-39, -62],
  [-37, -72],
];
const LEFT_EAR: readonly Spot[] = [
  [16, -70],
  [28, -74],
  [37, -68],
  [37, -58],
  [31, -62],
  [28, -54],
  [23, -61],
  [17, -59],
];

/** A great vessel: a tube with a mouth, shaded down one side. */
function vessel(pen: Pen, spots: readonly Spot[], width: number, colour: string, ink: string): void {
  line(pen, spots, ink, width + 2.6);
  line(pen, spots, colour, width);
  line(
    pen,
    spots.map(([x, y]): Spot => [x + width * 0.24, y]),
    ink,
    0.7,
  );
  const [end] = spots.slice(-1);
  if (!end) return;
  pen.beginPath();
  pen.ellipse(end[0], end[1], width / 2, width / 5, 0, 0, Math.PI * 2);
  pen.fill(ink);
}

/** A branching artery that creeps over the muscle. */
function artery(pen: Pen, spots: readonly Spot[], colour: string, edge: string, width: number): void {
  curve(pen, spots, false);
  pen.stroke(edge, width + 1.4);
  pen.stroke(colour, width);
}

function hatch(pen: Pen, ink: string): void {
  // Lines that follow the wind of the muscle fibres round to the apex.
  for (let row = 0; row < 8; row += 1) {
    const y = -52 + row * 6;
    pen.beginPath();
    pen.moveTo(-32 + row * 2.4, y);
    pen.quadraticCurveTo(-20 + row * 3.4, y + 12, -4 + row * 3.6, y + 13 - row * 0.6);
    pen.stroke(ink, 0.6, [9, 2.4, 4, 2.4]);
  }
  cuts(pen, ink, [
    [31, -52, 18, 1.1, 1.72],
    [27, -48, 24, 1.1, 1.92],
    [22, -40, 24, 1, 2.05],
    [-31, -52, 14, 1, 1.32],
  ]);
}

function heartOf(pen: Pen, look: Look, still: number): void {
  const { ink, paper } = look.tones;
  const flesh = still > 0.5 ? WARM[1] : FLESH;
  const deep = still > 0.5 ? WARM[2] : RUST;
  const blue = still > 0.5 ? WARM[2] : WATER;
  // Behind: the great veins that come in and the arch that goes out.
  vessel(
    pen,
    [
      [-27, -62],
      [-28, -82],
      [-27, -98],
    ],
    11,
    blue,
    ink,
  );
  vessel(
    pen,
    [
      [-25, -34],
      [-27, -18],
      [-24, -8],
    ],
    10,
    blue,
    ink,
  );
  vessel(
    pen,
    [
      [-6, -60],
      [-10, -80],
      [-6, -92],
      [6, -94],
      [17, -86],
      [18, -68],
    ],
    13,
    deep,
    ink,
  );
  for (const [x, top] of [
    [-8, -103],
    [2, -104],
    [12, -101],
  ] as const) {
    vessel(
      pen,
      [
        [x * 0.75, -92],
        [x, top],
      ],
      5,
      deep,
      ink,
    );
  }
  vessel(
    pen,
    [
      [8, -60],
      [6, -74],
      [14, -80],
      [30, -82],
    ],
    11,
    blue,
    ink,
  );
  curve(pen, MUSCLE);
  pen.stroke(ink, 2.6);
  pen.fill(flesh);
  pen.save();
  curve(pen, MUSCLE);
  pen.clip();
  hatch(pen, ink);
  pen.restore();
  for (const ear of [RIGHT_EAR, LEFT_EAR]) {
    curve(pen, ear);
    pen.stroke(ink, 2.2);
    pen.fill(deep);
  }
  for (const [x, y] of [
    [-30, -68],
    [-24, -69],
    [27, -66],
  ] as const) {
    line(
      pen,
      [
        [x, y],
        [x + 8, y - 4],
      ],
      paper,
      0.6,
    );
  }
  const blood = look.thread ? YELLOW : deep;
  artery(
    pen,
    [
      [2, -63],
      [8, -50],
      [6, -36],
      [13, -24],
      [13, -8],
    ],
    blood,
    ink,
    2.8,
  );
  artery(
    pen,
    [
      [7, -46],
      [18, -40],
      [22, -29],
      [29, -24],
    ],
    blood,
    ink,
    1.6,
  );
  artery(
    pen,
    [
      [7, -30],
      [-1, -23],
      [-3, -14],
    ],
    blood,
    ink,
    1.2,
  );
  artery(
    pen,
    [
      [-10, -62],
      [-23, -52],
      [-26, -40],
      [-22, -30],
    ],
    blood,
    ink,
    2.2,
  );
  artery(
    pen,
    [
      [-25, -46],
      [-15, -40],
      [-12, -32],
    ],
    blood,
    ink,
    1.2,
  );
  artery(
    pen,
    [
      [10, -52],
      [-2, -46],
      [-7, -46],
    ],
    blue,
    ink,
    1.4,
  );
}

/** The squeeze of a beat: a quick double knock and a long rest. `rate` is beats in a second. */
function knock(time: number, rate: number): number {
  const phase = (((time * rate + 0.08) % 1) + 1) % 1;
  const bump = (at: number, wide: number): number => Math.max(0, 1 - ((phase - at) / wide) ** 2);
  return bump(0.1, 0.1) + bump(0.32, 0.12) * 0.55;
}

/** Curved strokes beside it that say it is knocking. */
function throb(pen: Pen, strength: number, reach: number, { tones }: Look): void {
  if (strength < 0.02) return;
  pen.save();
  pen.fade(Math.min(1, strength));
  for (const side of [-1, 1] as const) {
    for (const out of [0, 7]) {
      pen.beginPath();
      pen.arc(
        side < 0 ? 4 : -4,
        -44,
        46 + out + reach,
        side < 0 ? Math.PI - 0.4 : -0.4,
        side < 0 ? Math.PI + 0.4 : 0.4,
      );
      pen.stroke(tones.ink, out === 0 ? 2 : 1.2);
    }
  }
  pen.restore();
}

/** A heart as an anatomist draws it: beating, beating slowly, or still. */
export const heart: DrawThing = (pen, look) => {
  const still = look.is('still');
  const slow = look.is('slow');
  const fast = Math.max(0, 1 - still - slow);
  const beat = knock(look.time, 1.25) * fast + knock(look.time, 0.5) * slow;
  if (look.thread) pen.glow(0, -50, 68, YELLOW_RGB, 0.6 + beat * 0.3);
  // A quick heart is marked by two strokes to each side, a slow one by the faint ghost of them.
  throb(pen, fast * (0.75 + beat * 0.25) + slow * 0.4, beat * 4, look);
  pen.save();
  pen.translate(0, -48);
  pen.scale(1 + beat * 0.055, 1 - beat * 0.035);
  pen.translate(0, 48);
  heartOf(pen, look, still);
  pen.restore();
};
