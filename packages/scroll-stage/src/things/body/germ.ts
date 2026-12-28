import { curve, dot, line, ring, type Spot } from '../../pen/marks.js';
import { chance, mix, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { PAPER, RUST, WARM, WATER } from '../../pen/tones.js';
import { herd } from '../herd.js';
import type { DrawThing, Look } from '../look.js';
import { segment } from '../segment.js';

/** A virus: a ball crowned all round with knobbed spikes. Dead, it sags, cracks and its spikes droop. */
function virus(pen: Pen, dead: number, phase: number, { tones, time }: Look): void {
  const { ink, paper } = tones;
  const turn = time * 0.5 * (1 - dead) + phase;
  for (let spike = 0; spike < 14; spike += 1) {
    const angle = turn + (spike / 14) * TAU;
    const long = mix(30 + Math.sin(time * 4 + spike) * 1.2, 24 + chance(spike) * 5, dead);
    const droop = dead * (chance(spike + 5) - 0.3) * 1.1;
    const root: Spot = [Math.cos(angle) * 20, Math.sin(angle) * 20];
    const tip: Spot = [Math.cos(angle + droop * 0.4) * long, Math.sin(angle + droop * 0.4) * long + dead * 3];
    if (dead > 0.5 && spike % 4 === 0) continue;
    segment(pen, root, tip, ink, 2.6);
    dot(pen, tip[0], tip[1], 3.8, ink);
    dot(pen, tip[0], tip[1], 2, dead > 0.5 ? WARM[2] : RUST);
  }
  const shell = Array.from({ length: 16 }, (_, index): Spot => {
    const angle = (index / 16) * TAU;
    const reach = 22 - dead * (index % 3 === 0 ? 7 : chance(index) * 2);
    return [Math.cos(angle) * reach, Math.sin(angle) * reach * (1 - dead * 0.14) + dead * 3];
  });
  curve(pen, shell);
  pen.stroke(ink, 2.6);
  pen.fill(dead > 0.5 ? WARM[1] : paper);
  ring(pen, 0, dead * 3, 16, 1, ink);
  // The thread of its own instructions coiled inside.
  const coil = Array.from({ length: 22 }, (_, index): Spot => {
    const angle = index * 1.25 + turn;
    const reach = 3 + (index % 5) * 2;
    return [Math.cos(angle) * reach, Math.sin(angle * 1.3) * reach + dead * 3];
  });
  curve(pen, coil, false);
  pen.stroke(ink, 1.5);
  if (dead > 0.02) {
    pen.save();
    pen.fade(dead);
    line(
      pen,
      [
        [-6, -19],
        [1, -9],
        [-5, -1],
        [4, 8],
        [0, 24],
      ],
      ink,
      3,
    );
    segment(pen, [1, -9], [11, -12], ink, 1.8);
    pen.restore();
  }
}

function whips(pen: Pen, dead: number, phase: number, look: Look): void {
  const { tones, time } = look;
  const { ink } = tones;
  const live = 1 - dead;
  for (const [row, long] of [
    [-6, 17],
    [1, 20],
    [8, 14],
  ] as const) {
    const tail = Array.from({ length: 9 }, (_, step): Spot => {
      const share = step / 8;
      const wave = Math.sin(share * 9 - time * 9 * live + phase + row) * 4.6 * share * live;
      return [-19 - share * long * mix(1, 0.6, dead), row * (1 + share * 0.7) + wave + dead * share * share * 14];
    });
    curve(pen, tail, false);
    pen.stroke(ink, 1.6);
  }
}

function innards(pen: Pen, dead: number, look: Look): void {
  const { tones } = look;
  const { ink } = tones;
  const body: readonly Spot[] = [
    [-20, -8],
    [-12, -13.6],
    [0, -12 + dead * 6],
    [12, -13.6],
    [22, -9],
    [25, 0],
    [22, 9],
    [12, 13],
    [0, 12 - dead * 7],
    [-12, 13],
    [-20, 8],
    [-22, 0],
  ];
  if (dead < 0.5) {
    curve(
      pen,
      body.map(([x, y]): Spot => [x * 0.82, y * 0.7]),
    );
    pen.fill(WATER);
    const loop = Array.from({ length: 12 }, (_, index): Spot => {
      const angle = (index / 12) * TAU;
      return [Math.cos(angle) * (8 + (index % 3) * 2.4), Math.sin(angle) * (3 + (index % 2) * 3.4)];
    });
    curve(pen, loop);
    pen.stroke(ink, 1.6);
    for (let grain = 0; grain < 9; grain += 1) dot(pen, -15 + chance(grain) * 32, -6 + chance(grain + 9) * 12, 1, ink);
  } else {
    // What was inside spills out through the break.
    for (let drop = 0; drop < 8; drop += 1) {
      const x = -4 + chance(drop + 2) * 20;
      const y = 13 + chance(drop + 7) * 12;
      dot(pen, x, y, 1.2 + chance(drop) * 1.8, ink);
    }
    line(
      pen,
      [
        [-12, -3],
        [-5, 2],
        [-9, 7],
      ],
      ink,
      1.2,
    );
  }
}

/** A bacterium: a rod with fine hairs and long whipping tails. Dead, it is burst, limp and empty. */
function bacterium(pen: Pen, dead: number, phase: number, look: Look): void {
  const { tones } = look;
  const { ink, paper } = tones;
  whips(pen, dead, phase, look);
  const body: readonly Spot[] = [
    [-20, -8],
    [-12, -13.6],
    [0, -12 + dead * 6],
    [12, -13.6],
    [22, -9],
    [25, 0],
    [22, 9],
    [12, 13],
    [0, 12 - dead * 7],
    [-12, 13],
    [-20, 8],
    [-22, 0],
  ];
  for (let hair = 0; hair < 26; hair += 1) {
    const [x, y] = body[hair % body.length] ?? [0, 0];
    const lean = ((hair / body.length) | 0) * 2.4 - 1.2;
    segment(pen, [x, y], [x * 1.18 + lean, y * mix(1.45, 1.2, dead)], ink, 0.8);
  }
  curve(pen, body);
  pen.stroke(ink, 3, dead > 0.5 ? [9, 3.6] : undefined);
  pen.fill(dead > 0.5 ? WARM[1] : paper);
  innards(pen, dead, look);
  dot(pen, 17, -5, 2, dead > 0.5 ? ink : PAPER);
}

/** A germ or many: virus or bacterium, alive or done for. */
export const germ: DrawThing = (pen, look) => {
  const dead = look.is('dead');
  const rod = look.look === 'bacterium';
  herd(pen, look.count, { width: 70, height: 70, one: [66, 66], strew: 0.7 }, ({ index }) => {
    const phase = index * 2.1 + look.seed;
    pen.save();
    pen.translate(
      Math.sin(look.time * 2 + phase) * 1.6 * (1 - dead),
      -34 + Math.cos(look.time * 2.6 + phase) * 1.6 * (1 - dead),
    );
    if (rod) {
      pen.translate(5, 0);
      pen.rotate((chance(index + 3) - 0.5) * 1.4 * (index > 0 ? 1 : 0.2) + dead * 0.3);
      pen.scale(0.82);
      bacterium(pen, dead, phase, look);
    } else virus(pen, dead, chance(index) * 6, look);
    pen.restore();
  });
};
