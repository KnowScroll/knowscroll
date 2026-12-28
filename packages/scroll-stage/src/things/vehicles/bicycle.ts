import { blob, dot, line, ring, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { DrawThing, Look } from '../look.js';
import { drawLeg, FAR } from '../animals/rig.js';

const CRANK: Spot = [-3, -17];

/** A wheel of wire: thin tyre, rim and fine spokes. */
function wheel(pen: Pen, x: number, turn: number, { tones }: Look): void {
  ring(pen, x, -17, 15.6, 2.6, tones.ink);
  ring(pen, x, -17, 13, 0.9, tones.cut);
  for (let spoke = 0; spoke < 12; spoke += 1) {
    const angle = turn + (spoke / 12) * TAU;
    line(
      pen,
      [
        [x, -17],
        [x + Math.cos(angle) * 13, -17 + Math.sin(angle) * 13],
      ],
      tones.ink,
      0.6,
    );
  }
  dot(pen, x, -17, 2, tones.ink);
}

const pedalAt = (angle: number): Spot => [CRANK[0] + Math.cos(angle) * 6, CRANK[1] + Math.sin(angle) * 6];

function frame(pen: Pen, turn: number, { tones }: Look): void {
  const { ink, cut } = tones;
  const tubes: readonly (readonly Spot[])[] = [
    [[-23, -17], CRANK, [-9, -35], [-23, -17]],
    [[-9, -33], [15, -36], CRANK],
    [
      [14, -40],
      [17, -30],
      [23, -17],
    ],
  ];
  for (const tube of tubes) line(pen, tube, ink, 2.6);
  // A thread of light on each tube, or the frame is lost against the night.
  for (const tube of tubes) line(pen, tube, cut, 0.6);
  line(
    pen,
    [
      [-9, -34],
      [-10, -39],
    ],
    ink,
    2,
  );
  blob(
    pen,
    [
      [-15, -40.6],
      [-7, -41],
      [-3, -39.4],
      [-9, -37.8],
      [-14, -38],
    ],
    ink,
  );
  line(
    pen,
    [
      [14, -38],
      [13, -44],
      [19, -45],
      [21, -41.6],
    ],
    ink,
    2.2,
  );
  ring(pen, CRANK[0], CRANK[1], 4.6, 1.4, ink);
  line(
    pen,
    [
      [CRANK[0], CRANK[1] - 4.6],
      [-23, -19],
    ],
    ink,
    0.8,
  );
  line(
    pen,
    [
      [CRANK[0], CRANK[1] + 4.6],
      [-23, -15],
    ],
    ink,
    0.8,
  );
  dot(pen, CRANK[0], CRANK[1], 1.2, cut);
  const [x, y] = pedalAt(turn);
  line(pen, [CRANK, [x, y]], ink, 1.8);
  line(
    pen,
    [
      [x - 2.6, y],
      [x + 2.6, y],
    ],
    ink,
    1.8,
  );
}

function riderLeg(pen: Pen, angle: number, colour: string): void {
  const [x, y] = pedalAt(angle);
  drawLeg(pen, {
    hip: [-9, -40],
    foot: [x, y - 0.6],
    upper: 15,
    lower: 14,
    bend: 1,
    widths: [6, 3.8, 3],
    end: 'paw',
    colour,
  });
}

/** A cyclist bent over the bars, legs going round. */
function rider(pen: Pen, look: Look): void {
  const { ink, cut } = look.tones;
  blob(
    pen,
    [
      [-13, -40],
      [-6, -47],
      [6, -50.6],
      [9, -47],
      [1, -42],
      [-6, -38],
    ],
    ink,
  );
  line(
    pen,
    [
      [6, -48],
      [9, -42],
      [15, -44],
    ],
    ink,
    3.4,
  );
  dot(pen, 10, -53.6, 4.4, ink);
  blob(
    pen,
    [
      [5.6, -55],
      [9, -58.4],
      [14, -56.4],
      [15.4, -54],
    ],
    ink,
  );
  line(
    pen,
    [
      [-7, -45],
      [4, -49],
    ],
    cut,
    0.7,
  );
}

/** A bicycle, leaning on its stand or ridden along. */
export const bicycle: DrawThing = (pen, look) => {
  const going = look.is('rolling');
  const run = look.moving > 0 ? look.travelled : look.time * 30 * going;
  const turn = run / 16;
  const pedal = going > 0 ? run / 12 : 0.5;
  pen.save();
  pen.scale(0.93);
  if (going > 0.5) riderLeg(pen, pedal + Math.PI, FAR);
  wheel(pen, -23, turn, look);
  wheel(pen, 23, turn, look);
  if (going < 0.98) {
    pen.save();
    pen.fade(1 - going);
    line(pen, [CRANK, [-11, 0]], look.tones.ink, 2.2);
    pen.restore();
  }
  frame(pen, pedal, look);
  if (going > 0.5) {
    rider(pen, look);
    riderLeg(pen, pedal, look.tones.ink);
  }
  pen.restore();
};
