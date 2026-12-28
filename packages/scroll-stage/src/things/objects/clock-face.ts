import { cuts, dot, line, ring, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM } from '../../pen/tones.js';
import type { Look } from '../look.js';

export interface Dial {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** A hand of a clock, from a little behind the middle to `reach`, broad at the boss and pointed. */
function pointer(pen: Pen, { x, y }: Dial, angle: number, reach: number, width: number): void {
  const at = (far: number, side: number): Spot => [
    x + Math.sin(angle) * far + Math.cos(angle) * side,
    y - Math.cos(angle) * far + Math.sin(angle) * side,
  ];
  pen.beginPath();
  pen.moveTo(...at(-reach * 0.24, -width * 0.5));
  pen.lineTo(...at(reach * 0.2, -width));
  pen.lineTo(...at(reach, 0));
  pen.lineTo(...at(reach * 0.2, width));
  pen.lineTo(...at(-reach * 0.24, width * 0.5));
  pen.closePath();
  pen.fill(INK);
}

/**
 * The white face with its twelve marks and two hands. While the clock runs the hands go round; a stopped one keeps the time it
 * stopped at, and a broken one has a crack in its glass besides.
 */
export function drawDial(pen: Pen, dial: Dial, look: Look): void {
  const { x, y, radius } = dial;
  const running = look.is('running');
  dot(pen, x, y, radius, PAPER);
  ring(pen, x, y, radius * 0.86, radius * 0.025, WARM[1]);
  for (let hour = 0; hour < 12; hour += 1) {
    const angle = (hour / 12) * TAU;
    const long = hour % 3 === 0;
    const from = radius * (long ? 0.66 : 0.76);
    line(
      pen,
      [
        [x + Math.sin(angle) * from, y - Math.cos(angle) * from],
        [x + Math.sin(angle) * radius * 0.86, y - Math.cos(angle) * radius * 0.86],
      ],
      INK,
      radius * (long ? 0.09 : 0.045),
    );
  }
  const passed = look.time * running;
  // Ten past ten at rest: the hands stand apart and are read at once.
  pointer(pen, dial, -TAU / 6 + passed * 0.05, radius * 0.5, radius * 0.085);
  pointer(pen, dial, TAU / 6 + passed * 0.6, radius * 0.74, radius * 0.062);
  if (running > 0)
    line(
      pen,
      [
        [x, y],
        [x + Math.sin(2.6 + passed * 6) * radius * 0.8, y - Math.cos(2.6 + passed * 6) * radius * 0.8],
      ],
      INK,
      radius * 0.022,
    );
  dot(pen, x, y, radius * 0.085, INK);
  dot(pen, x, y, radius * 0.03, PAPER);
  drawCrack(pen, dial, look.is('broken'));
}

/** The crack in the glass of a broken clock. */
function drawCrack(pen: Pen, { x, y, radius }: Dial, broken: number): void {
  if (broken <= 0.02) return;
  const at = (across: number, down: number): Spot => [x + across * radius, y + down * radius];
  pen.save();
  pen.fade(broken);
  line(
    pen,
    [at(0.14, -0.98), at(0.3, -0.56), at(0.16, -0.3), at(0.44, 0.08), at(0.34, 0.36), at(0.62, 0.78)],
    INK,
    radius * 0.05,
  );
  line(pen, [at(0.3, -0.56), at(0.68, -0.56), at(0.92, -0.38)], INK, radius * 0.035);
  line(pen, [at(0.44, 0.08), at(0.14, 0.36), at(-0.18, 0.42)], INK, radius * 0.03);
  pen.restore();
}

/** Two small arcs of cuts beside a running clock: it ticks. */
export function drawTicks(pen: Pen, dial: Dial, colour: string, look: Look, reach: number): void {
  const running = look.is('running');
  if (running <= 0.02) return;
  const beat = 1 + Math.sin(look.time * TAU) * 0.06;
  const { x, y } = dial;
  pen.save();
  pen.fade(running);
  cuts(
    pen,
    colour,
    [-1, 1].flatMap((side) =>
      [-0.42, 0, 0.42].map((lean) => {
        const angle = (side > 0 ? 0 : Math.PI) + lean * side;
        return [x + Math.cos(angle) * reach * beat, y + Math.sin(angle) * reach * beat, 4.6, 0.7, angle] as const;
      }),
    ),
  );
  pen.restore();
}
