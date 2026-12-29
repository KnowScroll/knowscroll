import { box, cuts, dot, line, shape, smoke, type Spot } from '../pen/marks.js';
import { chance, clamp, mix, ramp, TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { CREAM, EMBER_RGB, INK, PAPER, WARM, YELLOW, YELLOW_RGB } from '../pen/tones.js';
import { faded, turned } from './kit.js';
import type { DrawThing, Look } from './look.js';

/** Where the light hangs once the rocket has burst. */
const HIGH = -122;

/** The frame the rocket is fired from: a tube on three legs, waist high. */
function stand(pen: Pen, { tones }: Look): void {
  const { ink, cut } = tones;
  for (const foot of [-19, 0, 19])
    line(
      pen,
      [
        [0, -30],
        [foot, 0],
      ],
      ink,
      3.2,
    );
  box(pen, -6, -42, 12, 18, ink, 0.2);
  box(pen, -8, -43, 16, 3.4, ink, 0.1);
  cuts(pen, cut, [
    [-4, -38, 12, 0.6, Math.PI / 2],
    [-6.6, -42, 13, 0.6],
  ]);
}

/** A rocket on its long stick: a paper case with a pointed cap, its foot at 0,0. */
function rocket(pen: Pen, { tones, thread }: Look): void {
  const { ink, paper } = tones;
  line(
    pen,
    [
      [-4, 36],
      [-4, -22],
    ],
    ink,
    2.2,
  );
  const body: readonly Spot[] = [
    [-5.4, -30],
    [5.4, -30],
    [5.4, 0],
    [-5.4, 0],
  ];
  shape(pen, body, thread ? YELLOW : paper, 0.15);
  line(pen, [...body, body[0]!], INK, 1.2);
  for (const y of [-22, -9]) box(pen, -5.4, y, 10.8, 3.4, INK, 0);
  shape(
    pen,
    [
      [-7, -29.4],
      [0, -44],
      [7, -29.4],
    ],
    ink,
    0.2,
  );
  line(
    pen,
    [
      [-7, -30],
      [0, -44],
      [7, -30],
    ],
    paper,
    0.7,
  );
}

/** The fuse hanging from the rocket, and the spark that runs up it as it catches. */
function fuse(pen: Pen, lit: number, look: Look): void {
  const y = -38;
  pen.beginPath();
  pen.moveTo(2, y - 2);
  pen.bezierCurveTo(14, y + 6, 8, y + 16, 17, y + 17);
  pen.stroke(look.tones.ink, 0.9);
  if (lit <= 0) return;
  const at: Spot = [mix(17, 6, lit), mix(y + 17, y + 3, lit)];
  pen.glow(...at, 11, EMBER_RGB, 0.9);
  for (let spark = 0; spark < 7; spark += 1) {
    const angle = (spark / 7) * TAU + look.time * 5;
    line(pen, [at, [at[0] + Math.cos(angle) * 6, at[1] + Math.sin(angle) * 6]], INK, 0.9);
  }
  dot(pen, ...at, 2, CREAM);
}

/** The way the rocket went: a curl of smoke and a tail of sparks. */
function trail(pen: Pen, top: number, share: number, look: Look): void {
  faded(pen, share, () => {
    for (let index = 0; index < 16; index += 1) {
      const up = index / 16;
      const y = mix(-44, top + 8, up);
      const x = Math.sin(up * 5 + look.time * 0.8) * 4 * (1 - up);
      dot(pen, x, y, mix(5.4, 1.6, up), WARM[1]);
      const drift = chance(index + 3) * 12 - 6;
      line(
        pen,
        [
          [x + drift, y],
          [x + drift * 1.2, y + 6],
        ],
        INK,
        0.9,
      );
    }
  });
}

/** The blaze at the heart: ragged spikes of no two lengths, black-edged so that they show against a pale sky. */
function blaze(pen: Pen, size: number, colour: string, time: number): void {
  const spikes = 17;
  const spots = Array.from({ length: spikes * 2 }, (_, index): Spot => {
    const angle = (index / (spikes * 2)) * TAU;
    const flicker = 1 + Math.sin(time * 11 + index * 2.3) * 0.08;
    const reach = index % 2 === 0 ? (19 + chance(index) * 14) * flicker : 11.5;
    return [Math.cos(angle) * reach * size, HIGH + Math.sin(angle) * reach * size];
  });
  shape(pen, spots, colour, 0.3, 5);
  line(pen, [...spots, spots[0]!], INK, 0.9);
  dot(pen, 0, HIGH, 8 * size, PAPER);
}

/** Burning stuff thrown out of the blaze, which arcs over and drips down. */
function streamers(pen: Pen, size: number, colour: string, time: number): void {
  for (let index = 0; index < 6; index += 1) {
    const side = index % 2 === 0 ? 1 : -1;
    const out = (19 + chance(index + 2) * 9) * side * size;
    const lift = (8 + chance(index + 5) * 22 - index * 2) * size;
    const fall = (8 + chance(index + 9) * 30) * size;
    const end: Spot = [out, HIGH + fall];
    for (const [ink, width] of [
      [INK, 2.6],
      [colour, 1.2],
    ] as const) {
      pen.beginPath();
      pen.moveTo(0, HIGH);
      pen.quadraticCurveTo(out * 0.9, HIGH - lift * 1.6, ...end);
      // Broken into sparks, so that they are not taken for legs.
      pen.stroke(ink, width, [5, 3]);
    }
    const age = (((time * 0.5 + chance(index)) % 1) + 1) % 1;
    faded(pen, 1 - age, () => {
      dot(pen, end[0], end[1] + age * 16, 2.3, INK);
      dot(pen, end[0], end[1] + age * 16, 1.3, colour);
    });
  }
}

/** The light itself, hanging high. */
function burst(pen: Pen, size: number, look: Look): void {
  if (size <= 0.02) return;
  const colour = look.thread ? YELLOW : CREAM;
  pen.glow(0, HIGH, 66 * size, look.thread ? YELLOW_RGB : EMBER_RGB, 0.8 * size);
  streamers(pen, size, colour, look.time);
  blaze(pen, size, colour, look.time);
}

/** A signal rocket: waiting in its stand, or gone up and burning high as a distress light. */
export const flare: DrawThing = (pen, look) => {
  const burning = look.is('burning');
  // First the fuse burns, then it climbs, then it bursts.
  const lit = clamp(burning / 0.2);
  const climb = ramp(0.2, 0.75, burning);
  const open = clamp((burning - 0.7) / 0.3);
  trail(pen, mix(-44, HIGH, climb), climb, look);
  stand(pen, look);
  if (open < 0.5) turned(pen, 0, mix(-40, HIGH + 14, climb), 0, () => rocket(pen, look));
  if (burning < 0.25) fuse(pen, lit, look);
  burst(pen, open, look);
  if (burning > 0.3)
    smoke(pen, { x: 0, y: -42, puffs: 5, size: 3, rise: 16, wind: 18, seed: 8 }, look.time, WARM[1], 0.8 * burning);
};
