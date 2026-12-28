import { blob, curve, cuts, dot, line, ring, shape } from '../../pen/marks.js';
import { chance, TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, PAPER, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { segment } from '../segment.js';

/** The broad rubber track under the back, its lugs running round it. */
function track(pen: Pen, run: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  const belt = (): void => {
    pen.beginPath();
    pen.moveTo(-40, -18);
    pen.lineTo(-2, -20);
    pen.bezierCurveTo(9, -20, 10, -1.6, -2, -1.6);
    pen.lineTo(-36, -1.6);
    pen.bezierCurveTo(-48, -1.6, -50, -18, -40, -18);
  };
  belt();
  pen.stroke(ink, 4);
  pen.fill(paper);
  belt();
  pen.stroke(cut, 1.2, [1.6, 4]);
  // Lugs that bite the snow.
  for (let lug = 0; lug < 7; lug += 1) {
    const x = -40 + ((((lug * 6.4 - run) % 44.8) + 44.8) % 44.8);
    segment(pen, [x, -1.4], [x - 1, 0.2], ink, 2.6);
  }
  for (const [x, y, radius] of [
    [-36, -9, 6],
    [-20, -7, 4.4],
    [-2, -10, 7],
  ] as const) {
    ring(pen, x, y, radius, 1.8, ink);
    dot(pen, x, y, 1.6, ink);
    segment(pen, [x, y], [x + Math.cos(run / radius) * radius, y + Math.sin(run / radius) * radius], ink, 0.9);
  }
  segment(pen, [-36, -9], [-2, -10], ink, 1.4);
}

/** The ski it steers by, turned up at the point, on its strut. */
function ski(pen: Pen, { tones }: Look): void {
  const { ink, cut } = tones;
  segment(pen, [24, -20], [30, -4], ink, 3.6);
  segment(pen, [18, -16], [28, -9], ink, 1.8);
  curve(
    pen,
    [
      [13, -1.6],
      [30, -1.4],
      [42, -2.2],
      [46.4, -5],
      [47, -9],
    ],
    false,
  );
  pen.stroke(ink, 3.4);
  curve(
    pen,
    [
      [15, -2.6],
      [30, -2.6],
      [42, -3.4],
    ],
    false,
  );
  pen.stroke(cut, 0.7);
}

/** Its driver, hooded and bent to the handlebars. */
function rider(pen: Pen, { tones }: Look): void {
  const { ink, cut, paper } = tones;
  blob(
    pen,
    [
      [-23, -27],
      [-19, -41],
      [-9, -45],
      [-3, -38],
      [-12, -27],
    ],
    ink,
  );
  line(
    pen,
    [
      [-9, -39],
      [1, -35],
      [8, -36],
    ],
    ink,
    4.6,
  );
  line(
    pen,
    [
      [-17, -28],
      [-3, -30],
      [3, -20],
    ],
    ink,
    6,
  );
  dot(pen, -4.6, -44.6, 5.2, ink);
  blob(
    pen,
    [
      [-2.6, -47],
      [1, -45],
      [0, -42],
      [-3, -42.6],
    ],
    paper,
  );
  cuts(pen, cut, [
    [-20, -34, 11, 0.6, -1.1],
    [-9, -47, 5, 0.5, -0.3],
  ]);
}

function snowSpray(pen: Pen, look: Look): void {
  const { ink } = look.tones;
  const going = look.is('driving');
  // Snow thrown up behind.
  if (going > 0.02) {
    pen.save();
    pen.fade(going);
    for (let lump = 0; lump < 20; lump += 1) {
      const age = (((look.time * 1.9 + chance(lump)) % 1) + 1) % 1;
      const x = -38 - age * (8 + chance(lump + 4) * 8);
      const y = -3 - Math.sin(age * 3) * (6 + chance(lump + 8) * 20);
      dot(pen, x, y, 2.2 - age * 1.4, ink);
      dot(pen, x, y, 1.4 - age, PAPER);
    }
    pen.restore();
    pen.glow(36, -26, 20, look.thread ? YELLOW_RGB : EMBER_RGB, 0.65 * going);
  }
}

function cowl(pen: Pen, look: Look): void {
  const { ink, cut } = look.tones;
  // Seat, running board and the long sloping cowl.
  blob(
    pen,
    [
      [-42, -20],
      [-40, -27],
      [-32, -30],
      [-12, -27],
      [0, -30],
      [-2, -20],
    ],
    ink,
  );
  segment(pen, [-37, -26.4], [-14, -24.6], cut, 1.1);
  blob(
    pen,
    [
      [-4, -16],
      [-2, -30],
      [8, -35],
      [24, -33],
      [35, -26],
      [37, -20],
      [24, -16],
      [8, -14],
    ],
    ink,
  );
  cuts(pen, cut, [
    [2, -29, 22, 1.1, 0.05],
    [6, -22, 26, 0.7, -0.04],
  ]);
  pen.beginPath();
  pen.arc(10, -20, 3.4, 0, TAU);
  pen.stroke(cut, 0.8);
}

function screenAndLamp(pen: Pen, look: Look): void {
  const { ink, paper } = look.tones;
  shape(
    pen,
    [
      [11, -34],
      [6, -46],
      [12, -47],
      [22, -33],
    ],
    paper,
    0.2,
  );
  line(
    pen,
    [
      [11, -34],
      [6, -46],
      [12, -47],
      [22, -33],
    ],
    ink,
    1.4,
  );
  line(
    pen,
    [
      [5, -33],
      [8, -38],
      [4, -39.6],
    ],
    ink,
    2.2,
  );
  dot(pen, 33, -25.6, 2.6, look.thread ? YELLOW : CREAM);
}

/** A snow scooter: a track behind, a ski before, a sloping cowl and a screen. */
export const snowmobile: DrawThing = (pen, look) => {
  const going = look.is('driving');
  const run = look.moving > 0 ? look.travelled : look.time * 34 * going;
  pen.save();
  snowSpray(pen, look);
  pen.translate(0, Math.sin(look.time * 14) * 0.5 * going);
  track(pen, run, look);
  ski(pen, look);
  if (going > 0.5) rider(pen, look);
  cowl(pen, look);
  screenAndLamp(pen, look);
  pen.restore();
};
