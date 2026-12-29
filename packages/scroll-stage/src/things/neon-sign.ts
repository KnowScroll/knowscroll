import { fitLetters } from '@knowscroll/scroll-model/stage';
import { box, cuts, dot, line, type Spot } from '../pen/marks.js';
import { chance, TAU } from '../pen/numbers.js';
import type { Pen, Rgb } from '../pen/pen.js';
import { CREAM, PAPER, WARM, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

/** Unlit glass is grey; lit, its own colour with a whiter core, and a glow in the air round it. */
interface Gas {
  readonly glass: string;
  readonly core: string;
  readonly rgb: Rgb;
}

const gasOf = (look: Look): Gas =>
  look.thread
    ? { glass: YELLOW, core: YELLOW_LIGHT, rgb: YELLOW_RGB }
    : { glass: CREAM, core: PAPER, rgb: [255, 196, 120] };

/** A bent glass tube along `spots`, lit as far as `on`. */
function tube(pen: Pen, spots: readonly Spot[], on: number, gas: Gas): void {
  line(pen, spots, WARM[2], 2.6);
  if (on <= 0) return;
  pen.save();
  pen.fade(on);
  line(pen, spots, gas.glass, 3.4);
  line(pen, spots, gas.core, 1.2);
  pen.restore();
}

/** A rectangle with round corners, as a tube is bent to frame a sign. */
function frame(half: number, top: number, bottom: number): readonly Spot[] {
  const r = 7;
  const corners = [
    [half - r, top + r, -TAU / 4],
    [half - r, bottom - r, 0],
    [-half + r, bottom - r, TAU / 4],
    [-half + r, top + r, TAU / 2],
  ] as const;
  const spots = corners.flatMap(([x, y, from]) =>
    [0, 1, 2, 3].map((step): Spot => {
      const angle = from + (step / 3) * (TAU / 4);
      return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
    }),
  );
  return [...spots, spots[0]!];
}

/** The word in tubes; with none, the glass and straw that hang over a bar door. */
function words(pen: Pen, sign: string, on: number, gas: Gas): void {
  if (sign !== '') {
    const size = fitLetters(sign, 74, 24);
    const y = -86 + size * 0.36;
    const write = (colour: string): void => pen.text(sign, 0, y, { size, colour, align: 'center', face: 'display' });
    write(WARM[2]);
    if (on <= 0) return;
    pen.save();
    pen.fade(on);
    pen.glow(0, -86, 40, gas.rgb, 0.5);
    write(gas.glass);
    pen.restore();
    return;
  }
  for (const spots of [
    [
      [-16, -100],
      [0, -86],
      [16, -100],
      [-16, -100],
    ],
    [
      [0, -86],
      [0, -73],
    ],
    [
      [-9, -72],
      [9, -72],
    ],
    [
      [-3, -92],
      [12, -108],
    ],
  ] as const)
    tube(pen, spots, on, gas);
}

/** The arrow that points down to the door, its chevrons lighting one after another. */
function arrow(pen: Pen, on: number, gas: Gas, time: number): void {
  [-58, -50, -42].forEach((y, index) => {
    const turn = (((time * 1.6 - index / 3) % 1) + 1) % 1;
    const share = on * (turn < 0.66 ? 1 : 0.25);
    tube(
      pen,
      [
        [-11, y],
        [0, y + 7],
        [11, y],
      ],
      share,
      gas,
    );
  });
}

/** A sign of bent glass tubes on a post: dark by day, and buzzing with light. */
export const neonSign: DrawThing = (pen, look) => {
  const { ink, cut } = look.tones;
  const gas = gasOf(look);
  const lit = look.is('lit');
  // A tube that is catching stutters; a lit one only hums.
  const stutter = lit > 0 && lit < 1 && chance(Math.floor(look.time * 18 + lit * 20)) < 0.4 ? 0.25 : 1;
  const on = lit * stutter * (0.94 + Math.sin(look.time * 17) * 0.06);
  if (on > 0) pen.glow(0, -86, 76, gas.rgb, (look.thread ? 0.55 : 0.42) * on);
  box(pen, -4, -70, 8, 70, ink, 0.2);
  box(pen, -11, -4, 22, 5, ink, 0.2);
  cuts(pen, cut, [[-1.6, -30, 26, 0.6, Math.PI / 2]]);
  box(pen, -47, -117, 94, 54, ink, 0.3);
  for (const x of [-42, 42]) for (const y of [-112, -68]) dot(pen, x, y, 1.1, cut);
  tube(pen, frame(42.5, -112.5, -67.5), on, gas);
  words(pen, look.sign, on, gas);
  arrow(pen, on, gas, look.time);
  // The wire that feeds it.
  pen.beginPath();
  pen.moveTo(47, -74);
  pen.quadraticCurveTo(56, -40, 6, -30);
  pen.stroke(ink, 1);
};
