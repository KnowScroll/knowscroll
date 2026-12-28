import { curve, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { between } from './rig.js';

/** The neck from where it leaves the coils to the head. */
const RAISED: readonly Spot[] = [
  [-6, -9],
  [5, -11],
  [6, -18],
  [1, -25],
  [2, -33],
  [8, -37],
];
const RESTING: readonly Spot[] = [
  [-12, -10],
  [-6, -16],
  [1, -18.6],
  [7, -19],
  [11, -19.4],
  [14, -19.6],
];

/** The place on a smooth line through the spots, `share` of the way along. */
function along(spots: readonly Spot[], share: number): Spot {
  const last = spots.length - 1;
  const at = Math.min(last - 0.001, share * last);
  const index = Math.floor(at);
  const t = at - index;
  const get = (step: number): Spot => spots[Math.max(0, Math.min(last, index + step))] ?? [0, 0];
  const [a, b, c, d] = [get(-1), get(0), get(1), get(2)];
  const blend = (i: 0 | 1): number =>
    0.5 *
    (2 * b[i] +
      (c[i] - a[i]) * t +
      (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t +
      (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t);
  return [blend(0), blend(1)];
}

/** A length of snake: a smooth body as thick as `widths` say, edged, with its scales cut across it. */
function length(pen: Pen, spine: readonly Spot[], [start, end]: readonly [number, number], look: Look): void {
  const { ink, cut } = look.tones;
  const steps = 36;
  const left: Spot[] = [];
  const right: Spot[] = [];
  const scales: (readonly [number, number, number, number, number])[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const share = step / steps;
    const [x, y] = along(spine, share);
    const [aheadX, aheadY] = along(spine, Math.min(1, share + 0.02));
    const [backX, backY] = along(spine, Math.max(0, share - 0.02));
    const angle = Math.atan2(aheadY - backY, aheadX - backX);
    const half = (start + (end - start) * share) / 2;
    left.push([x - Math.sin(angle) * half, y + Math.cos(angle) * half]);
    right.push([x + Math.sin(angle) * half, y - Math.cos(angle) * half]);
    if (step % 2 === 1 && half > 1.6) scales.push([x, y, half * 1.1, 0.34, angle + 2.1]);
  }
  curve(pen, [...left, ...right.reverse()]);
  pen.stroke(cut, 1.3);
  pen.fill(ink);
  cuts(pen, cut, scales);
}

/** One round of the body lying on the ground: once about, and a little over to hide the join. */
function coil(pen: Pen, cx: number, cy: number, wide: number, thick: number, look: Look): void {
  const spine = Array.from({ length: 16 }, (_, step): Spot => {
    const angle = (step / 13) * Math.PI * 2 - 0.5;
    return [cx + Math.cos(angle) * wide, cy + Math.sin(angle) * 3.6];
  });
  length(pen, spine, [thick, thick], look);
}

/** The cobra's hood, spread wide and turned to us, with the two rings of its spectacle mark. */
function hood(pen: Pen, spread: number, { tones }: Look): void {
  const { ink, cut, paper } = tones;
  if (spread < 0.02) return;
  pen.save();
  pen.translate(2.4, -27);
  pen.scale(spread, 1);
  curve(pen, [
    [0, -12],
    [7, -10],
    [11.6, -3],
    [9.4, 5],
    [4, 11],
    [0, 12.6],
    [-4, 11],
    [-9.4, 5],
    [-11.6, -3],
    [-7, -10],
  ]);
  pen.stroke(cut, 1.3);
  pen.fill(ink);
  for (let rib = 0; rib < 5; rib += 1) {
    for (const side of [-1, 1] as const) {
      line(
        pen,
        [
          [side * 2.4, -7 + rib * 3.4],
          [side * (9.4 - rib * 0.9), -6 + rib * 4],
        ],
        cut,
        0.45,
      );
    }
  }
  for (const x of [-3, 3]) {
    pen.beginPath();
    pen.arc(x, -4, 2.4, 0, Math.PI * 2);
    pen.stroke(paper, 1.1);
  }
  pen.beginPath();
  pen.arc(0, -2.4, 3, 0.5, 2.6);
  pen.stroke(paper, 1);
  pen.restore();
}

function head(pen: Pen, raised: number, cobra: boolean, { tones, time, seed }: Look): void {
  const { ink, cut, paper } = tones;
  const flick = Math.max(0, Math.sin(time * 3.4 + seed)) * 0.6 + raised * 0.7;
  if (flick > 0.05) {
    const tip = 8 + flick * 6;
    line(
      pen,
      [
        [7, 0.6],
        [tip, 1.4],
      ],
      ink,
      0.8,
    );
    line(
      pen,
      [
        [tip, 1.4],
        [tip + 2.6, 0],
      ],
      ink,
      0.6,
    );
    line(
      pen,
      [
        [tip, 1.4],
        [tip + 2.4, 3.4],
      ],
      ink,
      0.6,
    );
  }
  curve(pen, [
    [-4, -2.6],
    [1, -4],
    [6, -2.6],
    [9.4, 0.2],
    [7.6, 2.2],
    [2, 3],
    [-3.6, 2.6],
  ]);
  pen.stroke(cut, 1.1);
  pen.fill(ink);
  dot(pen, 3.4, -1.2, 1.25, paper);
  dot(pen, 3.7, -1.2, 0.55, ink);
  line(
    pen,
    [
      [9, 0.8],
      [3, 1.2],
      [0, 0.4],
    ],
    cut,
    0.45,
  );
  // A grass snake is known by the pale collar behind its head.
  if (!cobra)
    shape(
      pen,
      [
        [-2.4, -3.6],
        [0.4, -3.4],
        [-1.4, 0],
        [0, 3],
        [-3, 3.2],
        [-4.4, -0.2],
      ],
      paper,
      0,
    );
}

/** A snake: drawn up to strike, or wound round upon itself. */
export const snake: DrawThing = (pen, look) => {
  const cobra = look.look !== 'grass';
  const raised = 1 - look.is('coiled');
  const thick = cobra ? 7.4 : 5.6;
  const sway = Math.sin(look.time * 1.6 + look.seed) * 1.6 * raised;
  length(
    pen,
    [
      [-28.4, -1],
      [-22, -0.6],
      [-16, -3.4],
      [-6, -4],
    ],
    [0.6, thick],
    look,
  );
  coil(pen, -2, -4.6, 19, thick, look);
  coil(pen, -4, -9.4 - (1 - raised) * 0.6, 14 + (1 - raised) * 1.4, thick, look);
  if (raised < 0.5) coil(pen, -4, -14.6, 11, thick * 0.94, look);
  const neck = between(RESTING, RAISED, raised).map(([x, y], index): Spot => [
    x + sway * (index / 5) ** 2 - (cobra ? 0 : (index === 3 ? 3 : 0) * raised),
    y,
  ]);
  length(pen, neck, [thick, thick * 0.66], look);
  // Hides the edge across the root of the neck, so that it grows out of the coils.
  const [root] = neck;
  if (root) dot(pen, root[0], root[1] + 0.2, thick / 2 + 0.3, look.tones.ink);
  if (cobra) {
    pen.save();
    pen.translate(sway * 0.6, 0);
    hood(pen, raised, look);
    pen.restore();
  }
  const [x, y] = neck[neck.length - 1] ?? [8, -37];
  pen.save();
  pen.translate(x + 0.6, y - 0.4);
  pen.rotate(raised * 0.08);
  head(pen, raised, cobra, look);
  pen.restore();
};
