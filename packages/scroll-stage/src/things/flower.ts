import { blob, cuts, dot, line, type Spot } from '../pen/marks.js';
import { clamp, mix, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK, PAPER, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

/** Where each bloom of a bunch stands: across, and how high. The first is the tallest, in the middle. */
const BUNCH: readonly (readonly [x: number, tall: number])[] = [
  [0, 52],
  [-10, 39],
  [10, 43],
  [-4, 28],
  [5, 57],
  [12, 27],
  [-12, 54],
  [-13, 22],
  [3, 37],
  [13, 54],
  [-5, 45],
  [6, 20],
];

/** One petal from the heart outwards, pointed at its end. */
function petal(pen: Pen, angle: number, long: number, broad: number, squash: number, fill: string): void {
  const along = (share: number, side: number): Spot => {
    const x = Math.cos(angle) * long * share - Math.sin(angle) * broad * side;
    const y = Math.sin(angle) * long * share + Math.cos(angle) * broad * side;
    return [x, y * squash];
  };
  pen.beginPath();
  pen.moveTo(...along(0.05, 0));
  pen.bezierCurveTo(...along(0.3, 0.75), ...along(0.86, 0.66), ...along(1, 0));
  pen.bezierCurveTo(...along(0.86, -0.66), ...along(0.3, -0.75), ...along(0.05, 0));
  pen.closePath();
  pen.stroke(INK, long * 0.11);
  pen.fill(fill);
  pen.beginPath();
  pen.moveTo(...along(0.2, 0));
  pen.lineTo(...along(0.66, 0));
  pen.stroke(INK, long * 0.045);
}

/** A bud that opens into a flower seen a little from above: the petals leave the bunch and lie out flat. */
function head(pen: Pen, size: number, open: number, fill: string): void {
  const petals = 11;
  // Back petals first, so that the front ones lie over them.
  const order = Array.from({ length: petals }, (_, index) => index).sort(
    (one, other) => Math.sin((one / petals) * TAU) - Math.sin((other / petals) * TAU),
  );
  for (const index of order) {
    const around = (index / petals) * TAU;
    const shut = -Math.PI / 2 + Math.cos(around) * 0.36;
    const spread = -Math.PI / 2 + Math.atan2(Math.sin(around + Math.PI / 2), Math.cos(around + Math.PI / 2));
    // Turn the short way round, from upright in the bud to its own place in the ring.
    const turn = Math.atan2(Math.sin(spread - shut), Math.cos(spread - shut));
    const long = size * mix(1.16 - Math.abs(Math.cos(around)) * 0.12, 1, open);
    petal(pen, shut + turn * open, long, size * mix(0.3, 0.24, open), mix(1, 0.74, open), fill);
  }
  if (open > 0.05) {
    pen.beginPath();
    pen.ellipse(0, 0, size * 0.34 * open, size * 0.26 * open, 0, 0, TAU);
    pen.fill(INK);
    for (let seed = 0; seed < 7; seed += 1) {
      const angle = (seed / 6) * TAU;
      const reach = seed === 6 ? 0 : size * 0.19 * open;
      dot(pen, Math.cos(angle) * reach, Math.sin(angle) * reach * 0.76, size * 0.038 * open, PAPER);
    }
  }
  if (open < 0.95) {
    // The sepals that hold the bud.
    pen.save();
    pen.fade(1 - open);
    for (const side of [-1, 0, 1]) {
      blob(
        pen,
        [
          [side * size * 0.1, size * 0.2],
          [side * size * 0.42 - size * 0.16, -size * 0.16],
          [side * size * 0.36, -size * (side === 0 ? 0.62 : 0.5)],
          [side * size * 0.42 + size * 0.16, -size * 0.16],
        ],
        INK,
      );
    }
    pen.restore();
  }
}

function leaf(pen: Pen, from: Spot, long: number, angle: number, look: Look): void {
  pen.save();
  pen.translate(...from);
  pen.rotate(angle);
  blob(
    pen,
    [
      [0, 0],
      [long * 0.35, -long * 0.2],
      [long * 0.75, -long * 0.13],
      [long, 0],
      [long * 0.62, long * 0.15],
      [long * 0.25, long * 0.13],
    ],
    look.tones.ink,
  );
  cuts(pen, look.tones.cut, [[long * 0.1, 0.1, long * 0.72, long * 0.028]]);
  pen.restore();
}

/** A flower, or a clump of up to twelve: the more there are, the smaller each bloom. */
export const flower: DrawThing = (pen, look) => {
  const count = clamp(look.count, 1, BUNCH.length);
  const open = look.is('open');
  const size = clamp(17.5 / Math.sqrt(0.45 + count * 0.55), 6, 17.5);
  const fill = look.thread ? YELLOW : PAPER;
  const shown = BUNCH.slice(0, Math.ceil(count)).map(([x, tall], index) => ({ x, tall, index }));
  // One bloom stands as high as the box; in a clump each keeps its own height.
  const single = clamp(2 - count);
  for (const { x, tall, index } of shown.sort((one, other) => other.tall - one.tall)) {
    const grown = clamp(count - index);
    const sway = Math.sin(look.time * 1.1 + look.seed + index * 1.7) * 1.1;
    const top: Spot = [x * mix(1, 0.4, single) + sway, -mix(tall, 46, single) * mix(0.4, 1, grown)];
    pen.beginPath();
    pen.moveTo(x * 0.3, 1);
    pen.quadraticCurveTo(x * 0.25 - 3, top[1] * 0.55, ...top);
    pen.stroke(look.tones.ink, clamp(size * 0.16, 1.1, 2.4));
    if (index < 3) leaf(pen, [x * 0.28, -4 - index * 5], 16 - index * 2, index % 2 === 0 ? -0.75 : -2.4, look);
    if (count === 1) leaf(pen, [-1, -16], 14, -2.5, look);
    pen.save();
    pen.translate(...top);
    if (look.thread && index === 0) pen.glow(0, -size * 0.3, size * 2.4, YELLOW_RGB, 0.45);
    pen.rotate((x / 90) * (1 - single) + sway * 0.03);
    head(pen, size * grown, open, fill);
    pen.restore();
  }
  line(
    pen,
    [
      [-7, 0.5],
      [7, 0.5],
    ],
    look.tones.ink,
    1.6,
  );
};
