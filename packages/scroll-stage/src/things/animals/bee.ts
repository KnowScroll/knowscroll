import { blob, dot, line, type Spot } from '../../pen/marks.js';
import { chance, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, YELLOW } from '../../pen/tones.js';
import { herd } from '../herd.js';
import type { DrawThing, Look } from '../look.js';
import { segment } from '../segment.js';

/** A wing of gauze with its veins. `angle` is how it is held from the root. */
function wing(pen: Pen, angle: number, long: number, look: Look): void {
  const { ink, paper } = look.tones;
  pen.save();
  pen.rotate(angle);
  pen.beginPath();
  pen.ellipse(long / 2, 0, long / 2, long * 0.25, 0, 0, TAU);
  pen.save();
  pen.fade(0.85);
  pen.fill(paper);
  pen.restore();
  pen.stroke(ink, 0.7);
  line(
    pen,
    [
      [1, 0],
      [long * 0.55, -0.6],
      [long * 0.86, -1.4],
    ],
    ink,
    0.35,
  );
  segment(pen, [long * 0.3, -0.3], [long * 0.6, 1.6], ink, 0.35);
  pen.restore();
}

function legsOf(pen: Pen, flying: number, look: Look): void {
  const { ink } = look.tones;
  // Six legs: hanging in the air, braced when it sits.
  const settled = 1 - flying;
  const legs: readonly (readonly Spot[])[] = [
    [
      [3, 2.6],
      [6.4, 5.4],
      [mix(6.4, 8.6, flying), 8 + settled * 1.6],
    ],
    [
      [0.4, 2.6],
      [1, 6.4],
      [mix(-0.6, 1.8, flying), 9 + settled],
    ],
    [
      [-2, 2.6],
      [-5, 5.6],
      [mix(-7, -6.6, flying), 8.4 + settled * 1.4],
    ],
  ];
  for (const spots of legs) line(pen, spots, ink, 0.9);
}

function stripedTail(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  const band = look.thread ? YELLOW : CREAM;
  // The striped tail, with its sting.
  blob(
    pen,
    [
      [-1.6, -2],
      [-6, -4.6],
      [-11, -2.6],
      [-13.4, 1.4],
      [-10, 5],
      [-5, 5],
      [-1.6, 2],
    ],
    ink,
  );
  for (const x of [-4.6, -9]) {
    blob(
      pen,
      [
        [x + 1, -4],
        [x - 1.2, -3.4],
        [x - 2, 1],
        [x - 1, 4.6],
        [x + 1.2, 4.6],
        [x + 0.2, 1],
      ],
      band,
    );
  }
  segment(pen, [-12.8, 1.8], [-14.8, 2.8], ink, 0.8);
}

function headAndThorax(pen: Pen, look: Look): void {
  const { ink, cut, paper } = look.tones;
  // The furry middle and the head with its great eye.
  dot(pen, 1, 0, 3.8, ink);
  for (let hair = 0; hair < 12; hair += 1) {
    const angle = -2.9 + hair * 0.3;
    segment(
      pen,
      [1 + Math.cos(angle) * 3.4, Math.sin(angle) * 3.4],
      [1 + Math.cos(angle) * 5, Math.sin(angle) * 5],
      ink,
      0.5,
    );
    if (hair % 2 === 0) dot(pen, -0.6 + chance(hair) * 3.6, -2 + chance(hair + 3) * 3, 0.35, cut);
  }
  dot(pen, 6.6, 0.6, 3.1, ink);
  dot(pen, 7.6, -0.2, 1.3, paper);
  dot(pen, 7.9, -0.2, 0.6, ink);
  line(
    pen,
    [
      [7.6, -2],
      [9, -6.4],
      [12.4, -7.4],
    ],
    ink,
    0.7,
  );
  line(
    pen,
    [
      [6, -2.2],
      [6.2, -6.8],
      [8.8, -9],
    ],
    ink,
    0.7,
  );
}

/** One bee about its own middle, head to the right. `flying` 1 beats its wings, 0 has them folded. */
function beeOne(pen: Pen, flying: number, phase: number, look: Look): void {
  const beat = Math.sin(look.time * 38 + phase) * flying;
  pen.save();
  pen.translate(1.5, -3.4);
  wing(pen, mix(Math.PI - 0.02, -2.05 + beat * 0.34, flying), 11, look);
  pen.restore();
  legsOf(pen, flying, look);
  stripedTail(pen, look);
  headAndThorax(pen, look);
  pen.save();
  pen.translate(0.4, -3);
  wing(pen, mix(Math.PI + 0.08, -2.3 + beat * 0.45, flying), 12.6, look);
  pen.restore();
}

/** A bee, or a swarm: on the wing, or settled with its wings folded. */
export const bee: DrawThing = (pen, look) => {
  const flying = 1 - look.is('sitting');
  herd(pen, look.count, { width: 30, height: 24, one: [28, 22], strew: mix(0.15, 1, flying) }, ({ index }) => {
    const phase = index > 0 ? chance(index) * 6 : look.seed;
    pen.save();
    pen.translate(
      Math.sin(look.time * 5 + phase) * 0.5 * flying,
      -10.6 + Math.cos(look.time * 6.3 + phase) * 0.7 * flying,
    );
    beeOne(pen, flying, phase, look);
    pen.restore();
  });
};
