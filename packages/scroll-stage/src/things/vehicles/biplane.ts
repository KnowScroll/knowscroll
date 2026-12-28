import { blob, cuts, dot, line, ring, shape, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { YELLOW } from '../../pen/tones.js';
import type { Look } from '../look.js';
import { spoked } from './tyre.js';

const BODY: readonly Spot[] = [
  [-64, -34],
  [-30, -40],
  [10, -41],
  [38, -40],
  [46, -35],
  [46, -26],
  [36, -22],
  [6, -21],
  [-30, -26],
  [-64, -31],
];

/** One wing seen a little from the side, with its ribs. */
function wing(pen: Pen, x: number, y: number, { tones, thread }: Look): void {
  blob(
    pen,
    [
      [x - 30, y + 1],
      [x - 26, y - 3],
      [x + 20, y - 4.4],
      [x + 30, y - 1.6],
      [x + 26, y + 2.4],
      [x - 24, y + 3.6],
    ],
    tones.paper,
  );
  pen.stroke(tones.ink, 1.8);
  for (let rib = 0; rib < 6; rib += 1)
    line(
      pen,
      [
        [x - 20 + rib * 8.6, y - 3],
        [x - 22 + rib * 8.6, y + 2.6],
      ],
      tones.ink,
      0.6,
    );
  if (thread)
    line(
      pen,
      [
        [x - 24, y],
        [x + 24, y - 1.4],
      ],
      YELLOW,
      2,
    );
}

/** The airscrew: two blades when still, a shimmering disc when it turns. */
function screw(pen: Pen, flying: number, { tones, time }: Look): void {
  const { ink, cut } = tones;
  if (flying > 0.02) {
    pen.save();
    pen.fade(flying * 0.45);
    pen.beginPath();
    pen.ellipse(52, -31, 3.6, 19, 0, 0, TAU);
    pen.fill(cut);
    pen.restore();
    pen.beginPath();
    pen.ellipse(52, -31, 3.6, 19, 0, time * 17, time * 17 + 4.2);
    pen.stroke(ink, 0.8);
  }
  const length = flying > 0.5 ? 18 * Math.abs(Math.sin(time * 29)) + 1 : 19;
  blob(
    pen,
    [
      [50, -31],
      [50.6, -31 - length],
      [53.4, -31 - length],
      [53.6, -31],
    ],
    ink,
  );
  blob(
    pen,
    [
      [50, -31],
      [50.6, -31 + length],
      [53.4, -31 + length],
      [53.6, -31],
    ],
    ink,
  );
  dot(pen, 52, -31, 3, ink);
}

function pilot(pen: Pen, { tones, time }: Look): void {
  const { ink, paper } = tones;
  const flap = Math.sin(time * 9) * 2;
  blob(
    pen,
    [
      [-12, -42],
      [-24, -46 + flap],
      [-34, -43 - flap],
      [-24, -42 + flap],
      [-12, -39],
    ],
    paper,
  );
  pen.stroke(ink, 0.9);
  dot(pen, -8, -44.6, 4.4, ink);
  dot(pen, -5.6, -45.4, 1.5, paper);
  ring(pen, -5.6, -45.4, 1.8, 0.6, ink);
}

/** An aeroplane of wood and canvas: two wings, struts and wires, fixed wheels. */
export function biplane(pen: Pen, flying: number, look: Look): void {
  const { ink, cut } = look.tones;
  pen.save();
  // On the ground it rests back on its tail skid.
  pen.translate(0, -2 * flying);
  pen.rotate(-0.075 * (1 - flying));
  wing(pen, 14, -55, look);
  for (const x of [0, 28])
    line(
      pen,
      [
        [x, -53],
        [x - 4, -23],
      ],
      ink,
      2,
    );
  line(
    pen,
    [
      [0, -53],
      [24, -23],
    ],
    ink,
    0.6,
  );
  line(
    pen,
    [
      [28, -53],
      [-4, -23],
    ],
    ink,
    0.6,
  );
  line(
    pen,
    [
      [8, -53],
      [12, -40],
    ],
    ink,
    1.6,
  );
  shape(
    pen,
    [
      [-54, -34],
      [-70, -54],
      [-61, -56],
      [-44, -36],
    ],
    ink,
    0.2,
  );
  if (flying > 0.5) pilot(pen, look);
  blob(pen, BODY, ink);
  cuts(pen, cut, [
    [-52, -33, 36, 0.8, -0.05],
    [-12, -26, 40, 0.8, 0.08],
    [20, -37, 16, 0.7, 0.02],
  ]);
  ring(pen, -36, -32, 4.4, 1.4, cut);
  line(
    pen,
    [
      [36, -39],
      [36, -24],
    ],
    cut,
    0.8,
  );
  shape(
    pen,
    [
      [-58, -31],
      [-76, -30],
      [-74, -27],
      [-52, -30],
    ],
    ink,
    0,
  );
  wing(pen, 8, -21, look);
  screw(pen, flying, look);
  // Legs and wheels.
  line(
    pen,
    [
      [14, -22],
      [22, -8],
      [30, -22],
    ],
    ink,
    2,
  );
  spoked(pen, { x: 22, y: -8, radius: 8, turn: 0.3 }, 8, look.tones);
  line(
    pen,
    [
      [-60, -30],
      [-66, -18],
    ],
    ink,
    2,
  );
  pen.restore();
}
