/** What stands still in a pumping engine: the wall or the timber frame the beam rocks on, the boiler's setting and the shaft head. */
import { box, bricks, cuts, line, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { cord, piece, round, type Stuff } from '../kit.js';
import type { Tones } from '../../pen/tones.js';

/** The beam rocks on this point; the cylinder hangs from one end and the pump rod from the other. */
export const PIVOT: Spot = [0, -196];
export const REACH = 94;
export const CYLINDER_X = -REACH;
export const PUMP_X = -CYLINDER_X;

/** The engine house: one heavy brick wall that carries the whole beam, with a door and a window. */
export function brickWall(pen: Pen, { ink, cut, mid, paper }: Tones): void {
  box(pen, -24, -184, 48, 184, ink, 0.6);
  box(pen, -30, -192, 60, 9, ink, 0.3);
  cuts(pen, cut, [[-27, -188.6, 54, 0.9]]);
  bricks(pen, { x: -22, y: -180, width: 44, height: 176 }, mid, 110, 3);
  for (const [y, high] of [
    [-148, 24],
    [-96, 22],
  ] as const) {
    round(
      pen,
      [
        [-9, y + high],
        [-9, y + 6],
        [0, y],
        [9, y + 6],
        [9, y + high],
      ],
      { body: paper, cut, mid, light: paper, thread: false },
    );
    line(
      pen,
      [
        [0, y + 1],
        [0, y + high],
      ],
      ink,
      1.8,
    );
  }
  box(pen, -11, -40, 22, 40, paper, 0.2);
  box(pen, -8, -37, 16, 37, ink, 0.2);
  cuts(pen, cut, [
    [-3, -34, 32, 0.6, 1.57],
    [3, -34, 32, 0.6, 1.57],
  ]);
}

/** A model has no house: two raking posts of wood, braced, carry the beam. */
export function timberFrame(pen: Pen, stuff: Stuff): void {
  for (const side of [-1, 1])
    piece(
      pen,
      [
        [side * 36, 0],
        [side * 9, -188],
        [side * -3, -188],
        [side * 18, 0],
      ],
      stuff,
      0.4,
    );
  for (const [y, half] of [
    [-62, 26],
    [-128, 18],
  ] as const)
    piece(
      pen,
      [
        [-half, y],
        [half, y],
        [half, y + 10],
        [-half, y + 10],
      ],
      stuff,
    );
  piece(
    pen,
    [
      [-18, -192],
      [18, -192],
      [18, -182],
      [-18, -182],
    ],
    stuff,
  );
}

/** The boiler in its brick setting under the cylinder, with the furnace door at one end. */
export function boiler(pen: Pen, stuff: Stuff, { ink, mid, paper }: Tones): void {
  const x = CYLINDER_X;
  round(
    pen,
    [
      [x - 38, -28],
      [x - 34, -46],
      [x - 18, -56],
      [x, -58],
      [x + 18, -56],
      [x + 34, -46],
      [x + 38, -28],
    ],
    stuff,
  );
  for (const at of [-24, -8, 8, 24])
    line(
      pen,
      [
        [x + at * 0.7, -54],
        [x + at, -31],
      ],
      stuff.cut,
      0.9,
      [2, 2.5],
    );
  box(pen, x - 46, -30, 92, 30, ink, 0.4);
  bricks(pen, { x: x - 44, y: -28, width: 88, height: 26 }, mid, 30, 9);
  box(pen, x - 46, -31, 92, 3, paper, 0.2);
  // The furnace mouth.
  box(pen, x - 40, -22, 22, 20, paper, 0.2);
  box(pen, x - 37.5, -19.5, 17, 17.5, ink, 0.1);
}

/** Over the shaft: a stone curb round the black mouth, two posts, and the cistern the water is lifted into. */
export function shaftHead(pen: Pen, stuff: Stuff, { ink, cut }: Tones): void {
  box(pen, PUMP_X - 30, -14, 60, 14, ink, 0.6);
  cuts(pen, cut, [
    [PUMP_X - 28, -10, 16, 0.8],
    [PUMP_X - 4, -5, 18, 0.8],
    [PUMP_X + 14, -10, 14, 0.8],
  ]);
  for (const side of [-1, 1])
    line(
      pen,
      [
        [PUMP_X + side * 24, -12],
        [PUMP_X + side * 17, -80],
      ],
      ink,
      5.5,
    );
  piece(
    pen,
    [
      [PUMP_X - 22, -80],
      [PUMP_X + 22, -80],
      [PUMP_X + 19, -60],
      [PUMP_X - 19, -60],
    ],
    stuff,
    0.3,
  );
  cuts(pen, stuff.cut, [
    [PUMP_X - 19, -74, 38, 0.8],
    [PUMP_X - 17, -66, 34, 0.7],
  ]);
  // The spout that throws the water clear.
  cord(
    pen,
    [
      [PUMP_X + 18, -70],
      [PUMP_X + 36, -68],
      [PUMP_X + 44, -63],
    ],
    ink,
    6,
  );
}
