import { blob, cuts, line, shape, type Spot } from '../../pen/marks.js';
import { mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, YELLOW, YELLOW_LIGHT } from '../../pen/tones.js';
import { cord, faded, stuffOf, threadGlow } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

const LEFT = -34;
const RIGHT = 34;
const TOP = -32;

/** A paper shape with its black edge: an envelope is nothing without its folds. */
function paper(pen: Pen, spots: readonly Spot[], colour: string): void {
  shape(pen, spots, colour, 0.25);
  line(pen, [...spots, spots[0]!], INK, 1.3);
}

/** Lines of handwriting: a run of small joined strokes, each line a little different. */
export function handwriting(
  pen: Pen,
  x: number,
  y: number,
  width: number,
  colour: string,
  seed: number,
  thick = 0.55,
): void {
  const spots: Spot[] = [];
  const steps = Math.floor(width / 2.2);
  for (let step = 0; step <= steps; step += 1) {
    const up = (step * 7 + seed * 3) % 5 === 0 ? -2 : step % 2 === 0 ? 0.2 : -0.9;
    spots.push([x + (step / steps) * width, y + up]);
  }
  cord(pen, spots, colour, thick);
}

/** The wax that seals it, pressed with a star; it breaks in two as the letter is opened. */
function drawSeal(pen: Pen, open: number, look: Look): void {
  const wax = look.thread ? YELLOW : INK;
  const press = look.thread ? INK : PAPER;
  for (const side of [-1, 1]) {
    pen.save();
    pen.translate(side * open * 3.4, -13 - open * (side < 0 ? 0 : 27));
    pen.rotate(side * open * 0.5);
    pen.beginPath();
    pen.arc(0, 0, 7.4, Math.PI / 2, (Math.PI * 3) / 2, side > 0);
    pen.closePath();
    pen.fill(wax);
    if (look.thread) pen.stroke(INK, 0.9);
    cuts(pen, press, [
      [0, 0, 4.6, 0.6, side < 0 ? Math.PI : 0],
      [0, 0, 4.4, 0.55, side < 0 ? 2.2 : 0.9],
      [0, 0, 4.4, 0.55, side < 0 ? 4.1 : -0.9],
    ]);
    pen.restore();
  }
}

/** A sealed envelope standing on its edge; opened, the flap lifts and the written sheet slides up out of it. */
export const letter: DrawThing = (pen, look) => {
  const open = look.is('open');
  const stuff = stuffOf(look);
  const skin = look.thread ? YELLOW : PAPER;
  const shade = look.thread ? '#E9BE25' : WARM[0];
  threadGlow(pen, stuff, 0, -20, 52);
  const tip = mix(-12, -50, ramp(0.05, 0.6, open));
  // The flap stands behind the sheet once it is past upright.
  if (tip < TOP)
    paper(
      pen,
      [
        [LEFT, TOP],
        [0, tip],
        [RIGHT, TOP],
      ],
      shade,
    );
  const rise = ramp(0.45, 1, open) * 15;
  if (rise > 0) {
    pen.save();
    pen.translate(0, -rise);
    paper(
      pen,
      [
        [-25, -27],
        [25, -27],
        [25, -4],
        [-25, -4],
      ],
      look.thread ? YELLOW_LIGHT : PAPER,
    );
    handwriting(pen, -21, -21.6, 30, INK, 1);
    handwriting(pen, -21, -16.6, 42, INK, 2);
    handwriting(pen, -21, -11.6, 38, INK, 3);
    pen.restore();
  }
  // The front, folded in from both sides and from below.
  paper(
    pen,
    [
      [LEFT, TOP],
      [0, -13],
      [RIGHT, TOP],
      [RIGHT, 0],
      [LEFT, 0],
    ],
    skin,
  );
  line(
    pen,
    [
      [LEFT, 0],
      [-6, -16],
    ],
    INK,
    0.9,
  );
  line(
    pen,
    [
      [RIGHT, 0],
      [6, -16],
    ],
    INK,
    0.9,
  );
  blob(
    pen,
    [
      [LEFT + 2, -1.4],
      [0, -13],
      [RIGHT - 2, -1.4],
      [0, -1],
    ],
    shade,
  );
  line(
    pen,
    [
      [LEFT, 0],
      [0, -14],
      [RIGHT, 0],
    ],
    INK,
    0.9,
  );
  if (tip >= TOP)
    paper(
      pen,
      [
        [LEFT, TOP],
        [RIGHT, TOP],
        [0, tip],
      ],
      skin,
    );
  // The shadow of the folds.
  cuts(pen, WARM[1], [
    [LEFT + 3, -6, 9, 0.7, -1.2],
    [RIGHT - 3, -6, 9, 0.7, -1.94],
  ]);
  faded(pen, 1 - ramp(0.6, 1, open), () => drawSeal(pen, ramp(0, 0.45, open), look));
};
