import { blob, curve, dot, line, shape, type Spot } from '../../pen/marks.js';
import { TAU } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { driverHead, fumes } from './road.js';
import { spoked, tyre } from './tyre.js';
import { segment } from '../segment.js';

function oldCab(pen: Pen, going: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  blob(
    pen,
    [
      [-35, -43],
      [-28, -45.6],
      [8, -45],
      [13, -42],
      [-10, -42],
    ],
    ink,
  );
  shape(
    pen,
    [
      [-34, -43],
      [12, -43],
      [15, -27],
      [15, -12],
      [-36, -12],
      [-37, -30],
    ],
    ink,
    0.3,
  );
  for (const [x, width] of [
    [-31, 17],
    [-11, 19],
  ] as const) {
    shape(
      pen,
      [
        [x, -39.6],
        [x + width, -39.6],
        [x + width, -27],
        [x, -27],
      ],
      paper,
      0.3,
    );
  }
  if (going > 0.5) driverHead(pen, 0, -33, look);
  segment(pen, [-30, -22], [10, -22], cut, 0.8);
  segment(pen, [-13, -24], [-13, -13], cut, 0.6);
  dot(pen, -16, -20, 0.9, paper);
}

function bonnet(pen: Pen, look: Look): void {
  const { ink, cut, paper } = look.tones;
  // The long bonnet with its louvres, and the radiator before it.
  shape(
    pen,
    [
      [14, -29],
      [36, -28],
      [37, -13],
      [14, -13],
    ],
    ink,
    0.2,
  );
  for (let slot = 0; slot < 6; slot += 1) segment(pen, [19 + slot * 2.8, -24], [19 + slot * 2.8, -16], cut, 0.7);
  shape(
    pen,
    [
      [36, -30],
      [41, -30],
      [41, -12],
      [36, -12],
    ],
    ink,
    0,
  );
  segment(pen, [38.5, -27], [38.5, -15], paper, 1.2);
  dot(pen, 38.5, -31.6, 1.6, ink);
  dot(pen, 45, -23, 4.4, ink);
  dot(pen, 46, -23, 2.7, look.thread ? YELLOW : CREAM);
}

function runningGear(pen: Pen, turn: number, look: Look): void {
  const { ink, cut } = look.tones;
  for (const x of [-27, 31]) spoked(pen, { x, y: -11, radius: 11, turn }, 10, look.tones);
  // Mudguards sweeping over the wheels and down into the running board.
  for (const spots of [
    [
      [-42, -13],
      [-38, -23],
      [-27, -26],
      [-17, -22],
      [-13, -10],
      [-8, -8.6],
    ],
    [
      [-8, -8.6],
      [15, -8.6],
      [19, -20],
      [30, -26],
      [41, -23],
      [46, -12],
    ],
  ] as const) {
    curve(pen, spots, false);
    pen.stroke(ink, 3.6);
    curve(
      pen,
      spots.map(([x, y]): Spot => [x, y - 0.8]),
      false,
    );
    pen.stroke(cut, 0.6);
  }
}

/** An early motor car: tall cab, curved mudguards over spoked wheels, a running board and a great round lamp. */
function oldCar(pen: Pen, turn: number, going: number, look: Look): void {
  // The spare wheel carried behind.
  tyre(pen, { x: -43, y: -21, radius: 8.6, turn: 0 }, look.tones);
  oldCab(pen, going, look);
  bonnet(pen, look);
  runningGear(pen, turn, look);
}

function shell(pen: Pen, going: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  blob(
    pen,
    [
      [-51, -10],
      [-52, -21],
      [-47, -26],
      [-33, -28],
      [-21, -40],
      [-8, -44.4],
      [9, -43.6],
      [27, -29],
      [44, -26],
      [51, -20],
      [52, -10],
      [44, -7],
      [-44, -7],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-29, -28.6],
      [-19, -38.4],
      [-7, -41.4],
      [-4, -41.2],
      [-4, -28.6],
    ],
    paper,
  );
  blob(
    pen,
    [
      [0, -41.2],
      [9, -40.6],
      [22, -30],
      [21, -28.6],
      [0, -28.6],
    ],
    paper,
  );
  if (going > 0.5) driverHead(pen, 9, -33, look);
  line(
    pen,
    [
      [-46, -23],
      [-20, -25.4],
      [20, -25],
      [49, -20],
    ],
    cut,
    1,
  );
  segment(pen, [-2, -26], [-2, -9], cut, 0.6);
  for (const x of [-12, 8]) segment(pen, [x, -22], [x + 5, -22], paper, 1.1);
}

function lampsAndWheels(pen: Pen, turn: number, look: Look): void {
  const { ink, paper } = look.tones;
  blob(
    pen,
    [
      [42, -23.6],
      [50, -20.6],
      [49, -17.4],
      [42, -20],
    ],
    look.thread ? YELLOW : CREAM,
  );
  blob(
    pen,
    [
      [-51.4, -22],
      [-46, -23],
      [-46, -18],
      [-51.6, -17],
    ],
    WARM[1],
  );
  // Dark arches, then the wheels set into them.
  for (const x of [-31, 32]) {
    pen.beginPath();
    pen.arc(x, -10.6, 13.4, Math.PI, TAU);
    pen.fill(paper);
    pen.beginPath();
    pen.arc(x, -10.6, 12.2, Math.PI, TAU);
    pen.fill(ink);
    tyre(pen, { x, y: -10.4, radius: 10.4, turn }, look.tones);
  }
}

/** A saloon of today: one low sweeping shape, long glass and broad tyres. */
function modernCar(pen: Pen, turn: number, going: number, look: Look): void {
  shell(pen, going, look);
  lampsAndWheels(pen, turn, look);
}

/** A motor car, old or new, at the kerb or on the road. */
export const car: DrawThing = (pen, look) => {
  const going = look.is('driving');
  const old = look.look === 'old';
  const run = look.moving > 0 ? look.travelled : look.time * 40 * going;
  const jolt = Math.sin(look.time * (old ? 19 : 13)) * (old ? 0.7 : 0.3) * going;
  if (going > 0.02) {
    fumes(pen, -50, -11, going, look);
    const lamp: readonly [number, number] = old ? [52, -23] : [52, -20];
    pen.glow(lamp[0], lamp[1], 15, look.thread ? YELLOW_RGB : EMBER_RGB, 0.6 * going);
  }
  pen.save();
  pen.translate(0, jolt);
  if (old) oldCar(pen, run / 11, going, look);
  else modernCar(pen, run / 10.4, going, look);
  pen.restore();
};
