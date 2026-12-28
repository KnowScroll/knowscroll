import { curve, cuts, type Gouge, type Spot } from '../../pen/marks.js';
import { chance, clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawPiece, PieceLook } from '../look.js';
import { inked } from '../nature/edge.js';
import { along } from './along.js';

interface Size {
  /** Half the length, half the thickness of the thicker end, and half that of the shaft. */
  readonly long: number;
  readonly knob: number;
  readonly shaft: number;
}

/**
 * A thigh bone lying: to the left the round head on its neck, above the great knuckle; a waisted shaft; to the right
 * the two rounded ends that make the knee. Measured in the half length and the thickness of its ends.
 */
function whole({ long, knob, shaft }: Size): Spot[] {
  const end = Math.min(knob * 1.7, long * 0.55);
  const fromLeft = (share: number, high: number): Spot => [-long + end * share, knob * high];
  const fromRight = (share: number, high: number): Spot => [long - end * share, knob * high];
  return [
    fromLeft(0.34, -1),
    fromLeft(0.6, -0.9),
    fromLeft(0.64, -0.56),
    fromLeft(0.96, -0.44),
    fromLeft(1.16, -0.7),
    fromLeft(1.46, -0.5),
    [-long * 0.16, -shaft * 0.92],
    [long * 0.3, -shaft],
    fromRight(0.96, -0.62),
    fromRight(0.46, -0.9),
    fromRight(0.08, -0.62),
    fromRight(0, -0.2),
    fromRight(0.22, 0),
    fromRight(0.02, 0.24),
    fromRight(0.1, 0.66),
    fromRight(0.46, 0.88),
    fromRight(0.98, 0.6),
    [long * 0.3, shaft],
    [-long * 0.2, shaft * 0.94],
    fromLeft(1.5, 0.56),
    fromLeft(0.86, 0.72),
    fromLeft(0.46, 0.42),
    fromLeft(0.5, -0.14),
    fromLeft(0.3, -0.34),
    fromLeft(0.04, -0.46),
    fromLeft(0.02, -0.8),
  ];
}

/** The engraver's cuts: lines along the shaft, short arcs round the knobs, shade below. */
function engraving(pen: Pen, { long, knob, shaft }: Size, thread: boolean): void {
  const shade = thread ? INK : WARM[1];
  const marks: Gouge[] = [];
  const count = Math.round(clamp(long / 7, 4, 30));
  for (let index = 0; index < count; index += 1) {
    const x = -long * 0.66 + (index / count) * long * 1.32;
    marks.push([x, shaft * (0.42 + chance(index) * 0.34), 5 + chance(index + 5) * 9, 0.8]);
  }
  for (let index = 0; index < 4; index += 1) {
    marks.push([long - knob * (0.42 + index * 0.26), knob * (0.5 + index * 0.04), knob * 0.36, 0.8, 2.5]);
    marks.push([-long + knob * (1.2 + index * 0.24), knob * (0.36 - index * 0.03), knob * 0.32, 0.8, 0.6]);
  }
  cuts(pen, shade, marks);
  const end = Math.min(knob * 1.7, long * 0.55);
  pen.beginPath();
  pen.moveTo(-long + end * 0.56, -knob * 0.86);
  pen.quadraticCurveTo(-long + end * 0.44, -knob * 0.5, -long + end * 0.1, -knob * 0.44);
  pen.moveTo(long - end * 0.22, 0);
  pen.quadraticCurveTo(long - end * 0.62, knob * 0.06, long - end * 0.8, -knob * 0.2);
  pen.stroke(INK, 1.1);
  cuts(pen, INK, [
    [-long * 0.56, -shaft * 0.1, long * 0.5, 0.8, 0.02],
    [long * 0.08, shaft * 0.12, long * 0.42, 0.7, -0.03],
  ]);
}

function outlined(pen: Pen, size: Size, thread: boolean): void {
  curve(pen, whole(size));
  inked(pen, 2.6);
  pen.fill(thread ? YELLOW : CREAM);
  engraving(pen, size, thread);
}

/** One broken half: the bone cut off along a jagged line, its stump shown, shifted out of true. */
function stump(pen: Pen, side: -1 | 1, share: number, size: Size, thread: boolean): void {
  const { long, knob, shaft } = size;
  const jag = Array.from({ length: 5 }, (_, step): Spot => {
    const y = -shaft * 1.3 + (step / 4) * shaft * 2.6;
    return [(step % 2 === 0 ? -1 : 1) * shaft * 0.42 + side * share * 2, y];
  });
  pen.save();
  pen.translate(side * long, 0);
  pen.rotate(side * share * 0.1);
  pen.translate(-side * long, side * share * Math.min(4, knob * 0.14));
  pen.save();
  pen.beginPath();
  pen.moveTo(side * (long + 8), -knob - 8);
  for (const spot of jag) pen.lineTo(...spot);
  pen.lineTo(side * (long + 8), knob + 8);
  pen.closePath();
  pen.clip();
  outlined(pen, size, thread);
  pen.restore();
  pen.beginPath();
  for (const [index, [x, y]] of jag.entries()) {
    const held = clamp(y, -shaft, shaft);
    if (index === 0) pen.moveTo(x, held);
    else pen.lineTo(x, held);
  }
  inked(pen, 2);
  pen.restore();
}

function bone(pen: Pen, length: number, thick: number, look: PieceLook): void {
  const { thread } = look;
  const broken = look.is('broken');
  const knob = Math.min(thick / 2 - 3, length * 0.2);
  const size: Size = { long: length / 2 - 4, knob, shaft: knob * 0.52 };
  if (thread) pen.glow(0, 0, size.long * 0.7, YELLOW_RGB, 0.35);
  if (broken < 0.02) {
    outlined(pen, size, thread);
    return;
  }
  pen.save();
  pen.translate(-broken * 2, 0);
  stump(pen, -1, broken, size, thread);
  pen.translate(broken * 4, 0);
  stump(pen, 1, broken, size, thread);
  pen.restore();
  // Splinters at the break.
  cuts(pen, thread ? YELLOW : CREAM, [
    [-3, -size.shaft - 5 * broken, 6 * broken, 1.6, -1.1],
    [2, size.shaft + 4 * broken, 7 * broken, 1.4, 1.2],
  ]);
}

/** A bone along the longer side of its box, knobbed at both ends. */
export const drawBone: DrawPiece = (pen, look) => along(pen, look, (long, thick) => bone(pen, long, thick, look));
