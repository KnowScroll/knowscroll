import { blob, cuts, dot, limb, line, ring, smoke, type Spot } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
import { EMBER_RGB, PAPER, WARM, YELLOW_RGB } from '../pen/tones.js';
import type { Pen } from '../pen/pen.js';
import { drawFlames } from './flame.js';
import type { DrawThing, Look } from './look.js';

/** A split log with its sawn end: bark along it, rings on the cut. */
function log(pen: Pen, from: Spot, to: Spot, thick: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  limb(pen, from, to, thick, thick * 0.94, ink);
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  cuts(pen, cut, [
    [from[0] + (to[0] - from[0]) * 0.14, from[1] + (to[1] - from[1]) * 0.14 - 2, long * 0.5, 0.6, angle],
    [from[0] + (to[0] - from[0]) * 0.4, from[1] + (to[1] - from[1]) * 0.4 + 2.4, long * 0.4, 0.5, angle],
  ]);
  ring(pen, from[0], from[1], thick * 0.3, 0.8, paper);
  dot(pen, from[0], from[1], thick * 0.08, paper);
}

/** Stones round the hearth keep the fire in. */
function hearth(pen: Pen, look: Look): void {
  const { ink, cut } = look.tones;
  for (let index = 0; index < 7; index += 1) {
    const x = -39 + index * 13;
    const high = 6 + chance(index) * 4;
    blob(
      pen,
      [
        [x - 6.6, 1],
        [x - 5, -high * 0.8],
        [x + 0.5, -high],
        [x + 5.6, -high * 0.7],
        [x + 6.6, 1],
      ],
      ink,
    );
    cuts(pen, cut, [[x - 3.6, -high * 0.66, 6, 0.6, 0.12]]);
  }
}

function burning(pen: Pen, strength: number, look: Look): void {
  if (strength < 0.02) return;
  const colour = look.thread ? YELLOW_RGB : EMBER_RGB;
  pen.glow(0, -30, 78, colour, (look.thread ? 0.5 : 0.28) * strength * (1 + Math.sin(look.time * 9) * 0.06));
  const flames = [
    [-20, -12, 30, 52, 2],
    [21, -12, 32, 58, 5],
    [1, -14, 46, 82, 9],
  ] as const;
  for (const [x, y, width, height, seed] of flames) {
    drawFlames(pen, { x, y, width, height: height * strength, seed }, look.time, look.thread);
  }
}

/** What is left: a bed of ash and one thread of smoke. */
function ashes(pen: Pen, amount: number, look: Look): void {
  if (amount < 0.02) return;
  pen.save();
  pen.fade(amount);
  smoke(pen, { x: -2, y: -18, puffs: 11, size: 3, rise: 62, wind: 9, seed: 8, speed: 0.07 }, look.time, WARM[2], 0.8);
  blob(
    pen,
    [
      [-28, -3],
      [-14, -11],
      [2, -14],
      [18, -10],
      [29, -3],
      [0, 0],
    ],
    WARM[1],
  );
  cuts(pen, PAPER, [
    [-19, -7, 13, 1, -0.3],
    [-2, -10, 15, 1.1, 0.2],
    [9, -6, 14, 0.9, 0.1],
  ]);
  pen.restore();
}

/** A wood fire on its hearth: burning, or out, black and smoking. */
export const fire: DrawThing = (pen, look) => {
  const out = look.is('out');
  const { ink } = look.tones;
  log(pen, [-30, -20], [20, -8], 9, look);
  log(pen, [31, -21], [-19, -7], 9, look);
  burning(pen, 1 - out, look);
  ashes(pen, out, look);
  log(pen, [-36, -8], [8, -13], 10, look);
  log(pen, [37, -9], [-6, -14], 10, look);
  // When it is out the burnt ends are broken off.
  if (out > 0.02) {
    pen.save();
    pen.fade(out);
    line(
      pen,
      [
        [-6, -17],
        [-12, -27],
      ],
      ink,
      3.4,
    );
    line(
      pen,
      [
        [9, -15],
        [17, -24],
      ],
      ink,
      2.8,
    );
    pen.restore();
  }
  hearth(pen, look);
};
