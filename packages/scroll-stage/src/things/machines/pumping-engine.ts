/** The first engine of steam, Newcomen's and the young Watt's: it only pumps. No wheel turns and no governor spins. */
import { box, cuts, dot, line, smoke, type Spot } from '../../pen/marks.js';
import { chance, mix } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, WARM, WATER, YELLOW_RGB } from '../../pen/tones.js';
import { drawFlames } from '../flame.js';
import { cord, disc, faded, piece, stuffOf, turned, type Stuff } from '../kit.js';
import type { Look } from '../look.js';
import { boiler, brickWall, CYLINDER_X, PIVOT, PUMP_X, REACH, shaftHead, timberFrame } from './pumping-house.js';

export interface Pumping {
  readonly working: number;
  readonly broken: number;
  /** A full engine has a brick house; a model on a table a frame of wood. */
  readonly house: 'brick' | 'timber';
}

/** How far the beam swings each way, in radians. */
const SWING = 0.16;

/** One half of the great wooden beam, to the side given, with its curved arch head for the chain to lie on. */
function halfBeam(pen: Pen, side: 1 | -1, stuff: Stuff): void {
  piece(
    pen,
    [
      [0, -11],
      [side * (REACH - 6), -7],
      [side * (REACH - 6), 7],
      [0, 11],
    ],
    stuff,
    0.4,
  );
  const arch: Spot[] = [-0.21, -0.1, 0, 0.1, 0.21].map((at) => [side * REACH * Math.cos(at), REACH * Math.sin(at)]);
  piece(pen, [...arch, [side * (REACH - 13), 13], [side * (REACH - 13), -13]], stuff, 0.2);
  cuts(pen, stuff.cut, [
    [side * 14, -4, 56, 0.8, side === 1 ? 0.035 : Math.PI - 0.035],
    [side * 20, 4, 48, 0.6, side === 1 ? -0.03 : Math.PI + 0.03],
  ]);
  for (const at of [34, 64])
    line(
      pen,
      [
        [side * at, -10],
        [side * at, 10],
      ],
      stuff.cut,
      1.4,
    );
  // The iron tie from the king post down to the end.
  line(
    pen,
    [
      [0, -28],
      [side * (REACH - 12), -10],
    ],
    INK,
    1.8,
  );
}

function beam(pen: Pen, angle: number, broken: number, stuff: Stuff): void {
  for (const side of [-1, 1] as const)
    turned(pen, PIVOT[0] + side * broken * 5, PIVOT[1] + broken * (side === 1 ? 12 : 3), angle, () => {
      // Snapped over the pivot, each half hangs its own way.
      pen.rotate(broken * (side === 1 ? 0.42 : -0.22));
      halfBeam(pen, side, stuff);
    });
  turned(pen, PIVOT[0], PIVOT[1], angle, () => {
    line(
      pen,
      [
        [0, -4],
        [0, -30],
      ],
      INK,
      4,
    );
  });
  disc(pen, PIVOT[0], PIVOT[1], 7, stuff);
  dot(pen, PIVOT[0], PIVOT[1], 2.4, stuff.cut);
}

/** The open-topped cylinder stands on the boiler; the piston rod goes down into it from the chain. */
function cylinder(pen: Pen, rodTop: number, stuff: Stuff): void {
  const x = CYLINDER_X;
  line(
    pen,
    [
      [x, rodTop],
      [x, -118],
    ],
    INK,
    4.4,
  );
  box(pen, x - 6, -66, 12, 10, INK, 0.1);
  piece(
    pen,
    [
      [x - 19, -124],
      [x + 19, -124],
      [x + 19, -64],
      [x - 19, -64],
    ],
    stuff,
    0.25,
  );
  for (const y of [-127, -68])
    piece(
      pen,
      [
        [x - 24, y],
        [x + 24, y],
        [x + 24, y + 7],
        [x - 24, y + 7],
      ],
      stuff,
      0.15,
    );
  // Open at the top: the dark inside shows above the rim.
  cuts(pen, stuff.cut, [
    [x - 21, -125, 42, 0.7],
    [x - 13, -116, 46, 1.6, Math.PI / 2],
    [x - 7, -108, 30, 0.6, Math.PI / 2],
    [x + 13, -112, 34, 0.5, Math.PI / 2],
  ]);
}

/** A chain over the arch head and the rod it lifts. */
function chain(pen: Pen, x: number, to: number, stuff: Stuff): void {
  const ends: readonly Spot[] = [
    [x, PIVOT[1]],
    [x, to],
  ];
  line(pen, ends, INK, 3.4, [5, 1.6]);
  line(pen, ends, stuff.thread ? stuff.body : PAPER, 1, [1.6, 5]);
}

function pumpRod(pen: Pen, top: number, stuff: Stuff): void {
  piece(
    pen,
    [
      [PUMP_X - 4, top],
      [PUMP_X + 4, top],
      [PUMP_X + 4, -12],
      [PUMP_X - 4, -12],
    ],
    stuff,
    0.3,
  );
  cuts(pen, stuff.cut, [[PUMP_X - 1, top + 6, 40, 0.7, Math.PI / 2]]);
}

/** The water thrown from the spout, falling in drops and streaks. */
function water(pen: Pen, amount: number, gush: number, time: number): void {
  faded(pen, amount, () => {
    cord(
      pen,
      [
        [PUMP_X + 43, -63],
        [PUMP_X + 51, -52],
        [PUMP_X + 53, -30],
        [PUMP_X + 54, -3],
      ],
      WATER,
      4 + gush * 3.5,
    );
    cord(
      pen,
      [
        [PUMP_X + 44, -63],
        [PUMP_X + 50, -50],
        [PUMP_X + 52, -26],
      ],
      PAPER,
      1.2,
    );
    for (let drop = 0; drop < 9; drop += 1) {
      const fall = (((time * 1.1 + chance(drop + 4)) % 1) + 1) % 1;
      const x = PUMP_X + 46 + chance(drop + 30) * 16 + (chance(drop) - 0.5) * fall * 14;
      dot(pen, x, mix(-22, -2, fall), 1.5, WATER);
    }
  });
}

/** Its foot in the middle at 0,0, 300 wide and 230 high, as the mill engine is. */
export function drawPumping(pen: Pen, look: Look, { working, broken, house }: Pumping): void {
  const stuff = stuffOf(look);
  const { tones } = look;
  // At rest the heavy pump rod holds its end down; working, the stroke starts with that end thrown up.
  const phase = look.time * 1.9;
  const angle = mix(SWING * 0.9, -SWING * Math.cos(phase), working);
  if (look.thread) pen.glow(0, -110, 190, YELLOW_RGB, 0.32);
  if (house === 'brick') brickWall(pen, tones);
  else timberFrame(pen, stuff);
  shaftHead(pen, stuff, tones);
  // The steam pipe up from the boiler, and the boiler itself.
  boiler(pen, stuff, tones);
  faded(pen, working, () =>
    drawFlames(pen, { x: CYLINDER_X - 29, y: -3, width: 20, height: 22, seed: 3 }, look.time, look.thread),
  );
  const left = PIVOT[1] + 46 - REACH * Math.sin(angle);
  const right = PIVOT[1] + 46 + REACH * Math.sin(angle);
  chain(pen, CYLINDER_X, left, stuff);
  chain(pen, PUMP_X, right + broken * 30, stuff);
  cylinder(pen, left, stuff);
  pumpRod(pen, right + broken * 30, stuff);
  beam(pen, angle, broken, stuff);
  // Water comes in gushes, strongest while the pump end rises.
  water(pen, working, 0.5 + 0.5 * Math.cos(phase + 0.5), look.time);
  faded(pen, working, () => {
    const puffs = { x: CYLINDER_X - 8, y: -128, puffs: 6, size: 6, rise: 40, wind: -20, seed: 3, speed: 0.6 };
    smoke(pen, puffs, look.time, WARM[0], 0.95);
    const flue = { x: CYLINDER_X - 48, y: -34, puffs: 5, size: 5, rise: 56, wind: -12, seed: 9, speed: 0.4 };
    smoke(pen, flue, look.time, WARM[2], 0.8);
  });
}
