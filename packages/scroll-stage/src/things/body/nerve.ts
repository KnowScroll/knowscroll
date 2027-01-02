import { curve, dot, line, ring, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { EMBER_RGB, FLESH, PAPER, RUST, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { taper } from '../animals/tail.js';

const BODY: Spot = [-108, -55];
const END: Spot = [126, -55];

/** A branch that forks and forks again, thinning as it goes. */
function dendrite(
  pen: Pen,
  from: Spot,
  angle: number,
  long: number,
  width: number,
  colour: string,
  seed: number,
): void {
  const to: Spot = [from[0] + Math.cos(angle) * long, from[1] + Math.sin(angle) * long];
  const bend: Spot = [
    (from[0] + to[0]) / 2 + (chance(seed) - 0.5) * long * 0.45,
    (from[1] + to[1]) / 2 + (chance(seed + 1) - 0.5) * long * 0.45,
  ];
  taper(pen, { from, bend, to, start: width, end: width * 0.55 }, colour);
  if (width < 2.2) {
    dot(pen, to[0], to[1], 1.1, colour);
    return;
  }
  dendrite(pen, to, angle - 0.5 - chance(seed + 2) * 0.25, long * 0.68, width * 0.55, colour, seed * 2 + 3);
  dendrite(pen, to, angle + 0.5 + chance(seed + 3) * 0.25, long * 0.68, width * 0.55, colour, seed * 2 + 7);
}

/** Where the axon runs, `share` of the way from the cell to its end. */
const axonAt = (share: number): Spot => [
  BODY[0] + 18 + (END[0] - BODY[0] - 18) * share,
  BODY[1] + Math.sin(share * TAU) * 7,
];

/** The long arm in its beads of fat, with the narrow waists between them. */
function axon(pen: Pen, look: Look): void {
  const { ink, paper } = look.tones;
  const spine = Array.from({ length: 25 }, (_, step) => axonAt(step / 24));
  line(pen, spine, ink, 4.6);
  for (let bead = 0; bead < 7; bead += 1) {
    const from = axonAt(0.07 + bead * 0.128);
    const to = axonAt(0.07 + bead * 0.128 + 0.096);
    line(pen, [from, to], ink, 15);
    line(pen, [from, to], paper, 11.6);
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    for (const share of [0.3, 0.55, 0.8]) {
      const [x, y] = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
      pen.beginPath();
      pen.arc(x - Math.cos(angle) * 3, y - Math.sin(angle) * 3, 5.4, angle - 0.9, angle + 0.9);
      pen.stroke(ink, 0.7);
    }
  }
}

/** The twigs at the far end, each with its button. */
function terminals(pen: Pen, colour: string, { tones }: Look): void {
  for (const [x, y] of [
    [145, -82],
    [147, -63],
    [146, -43],
    [141, -25],
  ] as const) {
    taper(pen, { from: END, bend: [134, (y - 55) * 0.3 - 55], to: [x, y], start: 4.4, end: 1.8 }, tones.ink);
    dot(pen, x, y, 4.4, tones.ink);
    dot(pen, x, y, 2.6, colour);
  }
}

function soma(pen: Pen, colour: string, { tones }: Look): void {
  const [x, y] = BODY;
  const { ink } = tones;
  [3.9, 2.9, 4.75, 2.1, 5.5, 1.1].forEach((angle, branch) => {
    dendrite(pen, [x + Math.cos(angle) * 10, y + Math.sin(angle) * 10], angle, 17, 6.4, ink, branch * 11 + 2);
  });
  curve(pen, [
    [x - 19, y - 9],
    [x - 5, y - 21],
    [x + 9, y - 14],
    [x + 24, y - 3],
    [x + 24, y + 3],
    [x + 9, y + 15],
    [x - 5, y + 20],
    [x - 17, y + 10],
  ]);
  pen.stroke(ink, 2.4);
  pen.fill(colour);
  dot(pen, x - 2, y, 8.4, ink);
  dot(pen, x - 2, y, 6.4, RUST);
  dot(pen, x - 4, y - 2, 2, ink);
  for (let grain = 0; grain < 22; grain += 1) {
    const [angle, out] = [chance(grain) * TAU, 10 + chance(grain + 30) * 7];
    dot(pen, x - 1 + Math.cos(angle) * out, y + Math.sin(angle) * out * 0.9, 0.8, ink);
  }
}

/** The signal: a bright knot that races from the body down the arm to its end. */
function signal(pen: Pen, amount: number, { time, thread, tones }: Look): void {
  if (amount < 0.02) return;
  const colour = thread ? YELLOW : PAPER;
  const share = (((time * 0.85 + 0.45) % 1) + 1) % 1;
  pen.save();
  pen.fade(amount);
  for (let trail = 3; trail >= 0; trail -= 1) {
    const [x, y] = axonAt(Math.max(0, share - trail * 0.07));
    pen.glow(x, y, 30 - trail * 5, thread ? YELLOW_RGB : EMBER_RGB, 0.95 - trail * 0.2);
    if (trail > 0) continue;
    pen.beginPath();
    for (let ray = 0; ray <= 20; ray += 1) {
      const angle = (ray / 20) * TAU;
      const reach = ray % 2 === 0 ? 17 : 8;
      const [px, py] = [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
      if (ray === 0) pen.moveTo(px, py);
      else pen.lineTo(px, py);
    }
    pen.stroke(tones.ink, 2);
    pen.fill(colour);
  }
  // Each button lets go a little cloud of its messenger.
  for (const [x, y] of [
    [145, -82],
    [147, -63],
    [146, -43],
    [141, -25],
  ] as const) {
    for (let drop = 0; drop < 3; drop += 1) {
      const out = 6 + ((((time * 1.4 + drop / 3) % 1) + 1) % 1);
      dot(pen, x + out * 0.6, y + (drop - 1) * 3.6, 1.1, tones.ink);
    }
    ring(pen, x, y, 6.6, 1, colour);
  }
  pen.restore();
}

/** One nerve cell: the branching body, its long arm, and the signal that runs down it. */
export const nerve: DrawThing = (pen, look) => {
  const firing = look.is('firing');
  const colour = look.thread ? YELLOW : FLESH;
  if (look.thread) pen.glow(BODY[0], BODY[1], 56, YELLOW_RGB, 0.7);
  axon(pen, look);
  terminals(pen, colour, look);
  soma(pen, colour, look);
  signal(pen, firing, look);
};
