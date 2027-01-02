import { box, blob, bricks, cuts, dot, line, shape, smoke, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { type Tones, WARM } from '../pen/tones.js';
import { halo, lightOf, type Pane, windows } from './building/lamps.js';
import { slates } from './building/masonry.js';
import { TIMBER_PANES, timberHouse } from './building/timber.js';
import type { DrawThing, Look } from './look.js';
import { drawChest } from './strongbox.js';

type Kind = 'town' | 'cottage' | 'modern' | 'timber';

const PANES: Readonly<Record<Kind, readonly Pane[]>> = {
  town: [
    ...[-22, -5, 12].map((x) => ({ x, y: -43, width: 10, height: 14 })),
    { x: -23, y: -20, width: 11, height: 13 },
    { x: 12, y: -20, width: 11, height: 13 },
  ],
  cottage: [
    { x: -22, y: -20, width: 10, height: 10 },
    { x: 12, y: -20, width: 10, height: 10 },
    { x: -19, y: -37.5, width: 10, height: 8 },
  ],
  modern: [
    { x: -14, y: -51, width: 40, height: 14, plain: true },
    { x: -28, y: -25, width: 17, height: 23, plain: true },
    { x: 14, y: -23, width: 13, height: 12, plain: true },
  ],
  timber: TIMBER_PANES,
};

function door(pen: Pen, tones: Tones, height: number, arched: boolean): void {
  const top: readonly (readonly [number, number])[] = arched
    ? [
        [-6.5, -height + 4],
        [0, -height],
        [6.5, -height + 4],
      ]
    : [
        [-6.5, -height],
        [6.5, -height],
      ];
  shape(pen, [[-6.5, 1], ...top, [6.5, 1]], tones.cut, 0.2);
  shape(pen, [[-5, 1], ...top.map(([x, y]) => [x * 0.77, y + 1.5] as const), [5, 1]], tones.ink, 0.15);
  dot(pen, 2.6, -height * 0.42, 0.9, tones.cut);
}

/** A narrow town house of brick: a hipped roof, two chimneys and rows of sash windows. */
function townHouse(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -22, -73, 6, 14, ink, 0.3);
  box(pen, 15, -73, 6, 14, ink, 0.3);
  cuts(pen, cut, [
    [-23, -72.4, 8, 0.5],
    [14, -72.4, 8, 0.5],
  ]);
  box(pen, -29, -51, 58, 53, ink, 0.4);
  slates(pen, { left: -34, right: 34, eave: -49, ridge: -66, inset: 10 }, tones, 4);
  bricks(pen, { x: -28, y: -48, width: 56, height: 46 }, mid, 40, 6);
  // A stone band between the floors, and a sill under each window.
  cuts(pen, cut, [
    [-30, -25, 60, 0.9],
    ...PANES.town.map(({ x, y, width, height }): Gouge => [x - 1.5, y + height + 0.8, width + 3, 1]),
  ]);
  door(pen, tones, 22, false);
  box(pen, -8, -23.5, 16, 1.8, cut, 0.2);
}

function thatch(pen: Pen, { ink, cut, mid }: Tones): void {
  blob(
    pen,
    [
      [-35, -25],
      [-30, -37],
      [-19, -52],
      [-4, -60],
      [15, -57],
      [28, -44],
      [35, -26],
      [20, -29],
      [0, -27],
      [-20, -29],
    ],
    ink,
  );
  const next = series(12);
  const straw: Gouge[] = Array.from({ length: 70 }, () => {
    const x = -28 + next() * 54;
    const y = -52 + next() * 22 + Math.abs(x) * 0.22;
    return [x, y, 5 + next() * 5, 0.45, Math.PI / 2 - x * 0.02];
  });
  cuts(pen, mid, straw);
  cuts(
    pen,
    cut,
    straw.filter((_, index) => index % 5 === 0),
  );
  // The straw is lifted over the upper window like an eyebrow.
  shape(
    pen,
    [
      [-23, -36],
      [-14, -44],
      [-5, -36],
    ],
    ink,
    0.3,
  );
  line(
    pen,
    [
      [-23, -36.5],
      [-18, -41.5],
      [-14, -43],
      [-10, -41.5],
      [-5, -36.5],
    ],
    cut,
    0.9,
  );
}

/** A low cottage under thatch, with one little window looking out of the straw. */
function cottageHouse(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, 13, -70, 8, 26, ink, 0.6);
  box(pen, -28, -30, 56, 32, ink, 0.7);
  bricks(pen, { x: -26, y: -26, width: 52, height: 24 }, mid, 20, 3);
  thatch(pen, tones);
  door(pen, tones, 23, true);
  cuts(pen, cut, [
    [-23, -8.6, 12, 0.7],
    [11, -8.6, 12, 0.7],
  ]);
}

/** A house of today: two flat boxes, the upper one set off to one side, with wide glass. */
function modernHouse(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -31, -29, 61, 31, ink, 0.25);
  box(pen, -20, -56, 55, 27, ink, 0.25);
  box(pen, -23, -59, 60, 4, ink, 0.2);
  box(pen, -35, -31, 68, 3.4, ink, 0.2);
  cuts(pen, cut, [
    [-22, -58.4, 58, 0.8],
    [-34, -30.4, 66, 0.8],
  ]);
  // Boards stand upright beside the glass.
  cuts(
    pen,
    mid,
    [-17.5, 28, 31.5].map((x): Gouge => [x, -54, 22, 0.55, Math.PI / 2]),
  );
  door(pen, tones, 23, false);
  // The roof of the lower box, where the upper one does not cover it, is a terrace with a rail.
  line(
    pen,
    [
      [-33, -39],
      [-20, -39],
    ],
    ink,
    1.2,
  );
  for (const x of [-32, -28, -24]) box(pen, x, -39, 0.9, 8, ink, 0);
}

const HOUSES: Readonly<Record<Kind, (pen: Pen, tones: Tones) => void>> = {
  town: townHouse,
  cottage: cottageHouse,
  modern: modernHouse,
  timber: timberHouse,
};

/** The frames of the wide panes of a modern house: thin uprights over the glass. */
function mullions(pen: Pen, tones: Tones): void {
  for (const { x, y, width, height } of PANES.modern)
    for (let at = x + width / 3; at < x + width - 2; at += width / 3) box(pen, at - 0.45, y, 0.9, height, tones.ink, 0);
}

/** The ground floor of a town house as one great window with its curtains drawn aside, and what the house keeps standing in it. */
function treasureWindow(pen: Pen, look: Look): void {
  const { ink, cut } = look.tones;
  const { glass, shine, rgb } = lightOf(look);
  box(pen, -28, -24.4, 56, 26, ink, 0.2);
  pen.glow(-6, -12, 30, rgb, 0.5);
  box(pen, -24.5, -24, 37, 1.6, cut, 0.2);
  box(pen, -23, -22.4, 34, 17, glass, 0.15);
  box(pen, -23, -22.4, 34, 3, shine, 0.1);
  box(pen, -24.5, -5.4, 37, 1.6, cut, 0.2);
  for (const side of [-1, 1]) {
    const edge = -6 + side * 17;
    shape(
      pen,
      [
        [edge, -22.4],
        [edge - side * 7, -22.4],
        [edge - side * 4.6, -14],
        [edge - side * 1.2, -10],
        [edge, -5.6],
      ],
      ink,
      0.2,
      side,
    );
  }
  pen.save();
  pen.translate(-6, -6);
  pen.scale(0.72);
  drawChest(pen, { open: 0, thread: look.thread, tones: look.tones });
  pen.restore();
  box(pen, 16, -20, 9.6, 21, cut, 0.15);
  box(pen, 17.2, -18.8, 7.2, 20, ink, 0.1);
  dot(pen, 23, -8.6, 0.7, cut);
}

const kindOf = (look: Look): Kind =>
  look.look === 'cottage' || look.look === 'modern' || look.look === 'timber' ? look.look : 'town';

export const house: DrawThing = (pen, look) => {
  const kind = kindOf(look);
  const { tones } = look;
  const area = { left: -40, top: -76, width: 80, height: 80 };
  halo(pen, look, { x: 0, y: -28, radius: 58 });
  if (kind === 'cottage')
    smoke(pen, { x: 17, y: -70, puffs: 5, size: 2.6, rise: 26, wind: 14, seed: 3 }, look.time, WARM[1], 0.8);
  pen.sprite(`house ${kind} ${tones.ink}`, area, look.detail, (sheet) => HOUSES[kind](sheet, tones));
  windows(pen, look, { name: `house ${kind}`, area, panes: PANES[kind] });
  if (kind === 'modern') mullions(pen, tones);
  const treasure = look.is('treasure');
  if (treasure > 0) {
    pen.save();
    pen.fade(treasure);
    treasureWindow(pen, look);
    pen.restore();
  }
};
