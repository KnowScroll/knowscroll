import { blob, cuts, dot, line, type Spot } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { herd } from '../herd.js';
import type { DrawThing, Look } from '../look.js';
import { bob, drawLeg, footAt, phaseOf, type Stride } from './rig.js';

/** The fleece: a body whose edge is all round locks of wool. */
function fleece(pen: Pen, { tones }: Look): void {
  const [cx, cy, wide, high] = [-3.5, -17.6, 15.4, 9.4];
  const locks = 17;
  const at = (turn: number, grow: number): Spot => {
    const angle = (turn / locks) * TAU;
    return [cx + Math.cos(angle) * wide * grow, cy + Math.sin(angle) * high * grow];
  };
  pen.beginPath();
  pen.moveTo(...at(0, 1));
  for (let lock = 0; lock < locks; lock += 1) pen.quadraticCurveTo(...at(lock + 0.5, 1.22), ...at(lock + 1, 1));
  pen.closePath();
  pen.fill(tones.paper);
  pen.stroke(tones.ink, 1.3);
  // Curls within the wool, thicker underneath where it is in shade.
  for (let curl = 0; curl < 16; curl += 1) {
    const x = cx + (chance(curl) - 0.5) * wide * 1.55;
    const y = cy + (chance(curl + 30) - 0.34) * high * 1.3;
    if (((x - cx) / wide) ** 2 + ((y - cy) / high) ** 2 > 0.72) continue;
    pen.beginPath();
    pen.arc(x, y, 1.7, 0.1, 2.7);
    pen.stroke(tones.ink, y > cy ? 0.8 : 0.5);
  }
}

/** A dark face held forward, with a woolly poll and an ear out to the side. */
function head(pen: Pen, { tones }: Look): void {
  const { ink, cut, paper } = tones;
  blob(
    pen,
    [
      [-3.6, -3],
      [0.6, -4.6],
      [4.6, -2.4],
      [8, 3],
      [7.4, 5.6],
      [4.2, 6],
      [0.4, 3.6],
      [-3.4, 2.4],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-1.6, -1.6],
      [-6.8, -1],
      [-8.6, 1.6],
      [-4.4, 1.8],
    ],
    ink,
  );
  dot(pen, 1.8, -1.2, 0.9, paper);
  dot(pen, 2.1, -1.2, 0.4, ink);
  line(
    pen,
    [
      [6, 3.6],
      [7.2, 4.6],
    ],
    paper,
    0.5,
  );
  cuts(pen, cut, [[-7, 0.6, 3, 0.3, 0.1]]);
  // The tuft of wool that falls over its forehead.
  pen.beginPath();
  pen.moveTo(-4.6, -2);
  pen.quadraticCurveTo(-6, -5.6, -2.4, -5.2);
  pen.quadraticCurveTo(-1, -7.8, 1.2, -5.4);
  pen.quadraticCurveTo(4.4, -5.6, 3, -3);
  pen.quadraticCurveTo(0, -3.8, -4.6, -2);
  pen.closePath();
  pen.fill(paper);
  pen.stroke(ink, 0.7);
}

function sheepOne(pen: Pen, look: Look, index: number): void {
  const walking = look.is('walking');
  const stride: Stride = {
    phase: phaseOf(look.travelled, look.moving, 9, 0.66, 0.08) + chance(index + 4) * (index > 0 ? 1 : 0),
    go: walking,
    length: 9,
    lift: 2.8,
    duty: 0.66,
  };
  const leg = (x: number, hind: boolean, side: 0 | 1): void =>
    drawLeg(pen, {
      hip: [x, -12],
      foot: footAt([x + (hind ? -0.6 : 0.4), 0], stride, side * 0.5 + (hind ? 0 : 0.25)),
      upper: 6.4,
      lower: 6,
      bend: hind ? -1 : 1,
      widths: [3.4, 2.1, 1.8],
      end: 'hoof',
      colour: look.tones.ink,
    });
  pen.save();
  pen.translate(0, bob(stride, 0.7));
  leg(7.2, false, 1);
  leg(-11.4, true, 1);
  leg(4, false, 0);
  leg(-14.4, true, 0);
  blob(
    pen,
    [
      [-17.6, -21],
      [-21.4, -17],
      [-20.2, -12.6],
      [-17, -15],
    ],
    look.tones.ink,
  );
  fleece(pen, look);
  pen.save();
  // Some of a flock put their heads down to graze.
  const grazing = index % 3 === 2 ? 1 - walking : 0;
  pen.translate(12.6 + grazing * 2, -23.4 + grazing * 14 + Math.sin(look.time * 1.1 + index) * 0.3);
  pen.rotate(grazing * 0.55);
  head(pen, look);
  pen.restore();
  pen.restore();
}

/** A sheep, or a flock of up to twelve. */
export const sheep: DrawThing = (pen, look) => {
  herd(pen, look.count, { width: 44, height: 32, one: [44, 32], strew: 0.25 }, ({ index }) =>
    sheepOne(pen, look, index),
  );
};
