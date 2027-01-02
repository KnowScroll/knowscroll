import { box, bricks, cuts, dot, line, shape, type Gouge } from '../pen/marks.js';
import { TAU } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { halo, lightOf, type Pane, windows } from './building/lamps.js';
import { battlements } from './building/masonry.js';
import type { DrawThing, Look } from './look.js';

const AREA = { left: -34, top: -214, width: 68, height: 218 };

function archway(pen: Pen, { ink, cut }: Tones): void {
  shape(
    pen,
    [
      [-9, 2],
      [-9, -18],
      [0, -27],
      [9, -18],
      [9, 2],
    ],
    cut,
    0.2,
  );
  shape(
    pen,
    [
      [-7, 2],
      [-7, -17],
      [0, -24],
      [7, -17],
      [7, 2],
    ],
    ink,
    0.1,
  );
}

/** A watch tower of stone: a broad foot, a slight taper and a crown that leans out. */
function stone(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  shape(
    pen,
    [
      [-24, 2],
      [-19, -18],
      [-16, -172],
      [16, -172],
      [19, -18],
      [24, 2],
    ],
    ink,
    0.5,
    3,
  );
  shape(
    pen,
    [
      [-16, -170],
      [-26, -182],
      [-26, -194],
      [26, -194],
      [26, -182],
      [16, -170],
    ],
    ink,
    0.3,
    8,
  );
  battlements(pen, { from: -26, to: 26, y: -194, tooth: 9, height: 10 }, tones);
  cuts(pen, cut, [
    [-25, -188, 50, 0.9],
    ...[-20, -10, 0, 10, 20].map((x): Gouge => [x, -180, 7, 1.5, Math.PI / 2]),
    [-12, -166, 140, 0.9, 1.595],
    [-19, -19, 38, 0.8],
  ]);
  bricks(pen, { x: -10, y: -164, width: 24, height: 144 }, mid, 34, 11);
  archway(pen, tones);
}

const STONE_PANES: readonly Pane[] = [
  { x: -4.5, y: -160, width: 9, height: 18, head: 'round' },
  { x: -3, y: -118, width: 6, height: 18, head: 'round', plain: true },
  { x: -3, y: -76, width: 6, height: 18, head: 'round', plain: true },
  { x: -3, y: -48, width: 6, height: 12, head: 'round', plain: true },
];

const legAt = (y: number): number => 25 - (-y / 188) * 21.5;

function dishes(pen: Pen, { ink, cut }: Tones): void {
  for (const [x, y, turn] of [
    [-14, -156, -0.3],
    [15, -131, 0.35],
  ] as const) {
    pen.save();
    pen.translate(x, y);
    pen.rotate(turn);
    pen.beginPath();
    pen.ellipse(0, 0, 5.5, 9, 0, 0, TAU);
    pen.fill(ink);
    cuts(pen, cut, [[x < 0 ? -2.8 : 2.8, -5.5, 11, 1, Math.PI / 2]]);
    pen.restore();
  }
  for (const x of [-7, 4.6]) box(pen, x, -199, 2.4, 10, ink, 0.1);
}

/** A radio mast of thin steel, braced all the way up, with two dishes. */
function mast(pen: Pen, tones: Tones): void {
  const { ink } = tones;
  for (const side of [-1, 1])
    line(
      pen,
      [
        [side * 25, 0],
        [side * 3.5, -188],
      ],
      ink,
      3,
    );
  for (let y = 0, side = 1; y > -182; y -= 21, side = -side) {
    const next = Math.max(-188, y - 21);
    line(
      pen,
      [
        [-legAt(y), y],
        [legAt(next), next],
      ],
      ink,
      1.5,
    );
    line(
      pen,
      [
        [legAt(y), y],
        [-legAt(next), next],
      ],
      ink,
      1.5,
    );
    line(
      pen,
      [
        [-legAt(next), next],
        [legAt(next), next],
      ],
      ink,
      1.8,
    );
  }
  box(pen, -9, -150, 18, 3, ink, 0.1);
  box(pen, -7, -190, 14, 4, ink, 0.1);
  line(
    pen,
    [
      [0, -188],
      [0, -207],
    ],
    ink,
    1.8,
  );
  dishes(pen, tones);
}

/** The lamp at the top of the mast and the waves that go out from it. */
function beacon(pen: Pen, look: Look): void {
  const lit = look.is('lit');
  const { glass, rgb } = lightOf(look);
  dot(pen, 0, -208, 3.6, look.tones.ink);
  dot(pen, 0, -208, 2.2, look.tones.mid);
  if (lit <= 0) return;
  pen.save();
  pen.fade(lit);
  pen.glow(0, -208, 26, rgb, look.thread ? 0.75 : 0.45);
  dot(pen, 0, -208, 3, glass);
  for (let wave = 0; wave < 3; wave += 1) {
    const age = (look.time * 0.45 + wave / 3 + 0.1) % 1;
    const radius = 9 + age * 23;
    pen.save();
    pen.fade(1 - age * 0.8);
    for (const middle of [0, Math.PI]) {
      pen.beginPath();
      pen.arc(0, -208, radius, middle - 0.55, middle + 0.55);
      pen.stroke(look.thread ? glass : look.tones.mid, 1.8);
    }
    pen.restore();
  }
  pen.restore();
}

const OFFICE_PANES: readonly Pane[] = Array.from({ length: 60 }, (_, index) => ({
  x: -21 + (index % 4) * 11,
  y: -184 + Math.floor(index / 4) * 11,
  width: 9,
  height: 8,
  plain: true,
}));

/** A block of offices: glass from the pavement to the roof, where the machines and a mast stand. */
function office(pen: Pen, tones: Tones): void {
  const { ink, cut } = tones;
  box(pen, -25, -189, 50, 191, ink, 0.2);
  box(pen, -27, -192, 54, 4, ink, 0.15);
  box(pen, -17, -201, 22, 10, ink, 0.15);
  box(pen, 10, -197, 10, 6, ink, 0.15);
  line(
    pen,
    [
      [-7, -200],
      [-7, -210],
    ],
    ink,
    1.2,
  );
  cuts(pen, cut, [
    [-26, -190.6, 52, 0.6],
    [-15, -198, 18, 0.5],
    [-23.4, -186, 180, 0.6, Math.PI / 2],
    [-28, -18, 56, 1.4],
  ]);
  // The glass doors of the hall below.
  for (const x of [-19, -8, 1.5, 11]) box(pen, x, -14, 7.5, 15, tones.mid, 0.1);
  box(pen, -0.6, -15, 1.2, 16, ink, 0);
}

export const tower: DrawThing = (pen, look) => {
  const { tones } = look;
  if (look.look === 'radio') {
    pen.sprite(`radio mast ${tones.ink}`, AREA, look.detail, (sheet) => mast(sheet, tones));
    beacon(pen, look);
    return;
  }
  const modern = look.look === 'office';
  const name = modern ? 'office tower' : 'stone tower';
  halo(pen, look, { x: 0, y: -122, radius: modern ? 108 : 70 });
  pen.sprite(`${name} ${tones.ink}`, AREA, look.detail, (sheet) => (modern ? office : stone)(sheet, tones));
  windows(pen, look, { name, area: AREA, panes: modern ? OFFICE_PANES : STONE_PANES });
};
