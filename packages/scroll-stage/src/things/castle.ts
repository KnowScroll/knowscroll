import { box, bricks, cuts, shape } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { halo, type Pane, windows } from './building/lamps.js';
import { battlements, flag, slates } from './building/masonry.js';
import type { DrawThing } from './look.js';

const slit = (x: number, y: number): Pane => ({ x: x - 2.5, y, width: 5, height: 15, head: 'round', plain: true });

const PANES: readonly Pane[] = [
  { x: -23, y: -112, width: 12, height: 20, head: 'round' },
  { x: 11, y: -112, width: 12, height: 20, head: 'round' },
  slit(-78, -96),
  slit(78, -96),
  slit(-78, -58),
  slit(78, -58),
  slit(-43, -44),
  slit(43, -44),
  slit(0, -76),
];

/** The great tower in the middle, standing behind the wall. */
function keep(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -31, -128, 62, 100, ink, 0.45);
  box(pen, -35, -131, 70, 6, ink, 0.2);
  battlements(pen, { from: -35, to: 35, y: -131, tooth: 10, height: 9 }, tones);
  cuts(pen, cut, [
    [-35, -125.4, 70, 0.9],
    [-28, -120, 56, 0.6, Math.PI / 2],
  ]);
  bricks(pen, { x: -26, y: -122, width: 54, height: 52 }, mid, 24, 9);
}

/** A round tower under a pointed roof. */
function roundTower(pen: Pen, x: number, tones: Tones): void {
  const { ink, cut, mid } = tones;
  shape(
    pen,
    [
      [x - 19, 2],
      [x - 16, -110],
      [x + 16, -110],
      [x + 19, 2],
    ],
    ink,
    0.4,
    x,
  );
  box(pen, x - 20, -114, 40, 7, ink, 0.2);
  slates(pen, { left: x - 21, right: x + 21, eave: -113, ridge: -150, inset: 21 }, tones, x);
  box(pen, x - 0.8, -157, 1.6, 9, ink, 0);
  cuts(pen, cut, [
    [x - 20, -107.4, 40, 1],
    [x - 12, -102, 96, 0.9, 1.6],
  ]);
  bricks(pen, { x: x - 6, y: -102, width: 20, height: 92 }, mid, 22, x + 100);
}

/** The curtain wall and the gatehouse with its iron grating. */
function wallAndGate(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -62, -58, 124, 60, ink, 0.45);
  battlements(pen, { from: -60, to: 60, y: -58, tooth: 8, height: 8 }, tones);
  cuts(pen, cut, [[-60, -55, 120, 0.8]]);
  bricks(pen, { x: -58, y: -50, width: 116, height: 46 }, mid, 46, 4);
  box(pen, -23, -68, 46, 70, ink, 0.3);
  battlements(pen, { from: -25, to: 25, y: -68, tooth: 7, height: 8 }, tones);
  const arch = (half: number, top: number, colour: string): void =>
    shape(
      pen,
      [
        [-half, 2],
        [-half, top + half * 0.75],
        [-half * 0.65, top + half * 0.2],
        [0, top],
        [half * 0.65, top + half * 0.2],
        [half, top + half * 0.75],
        [half, 2],
      ],
      colour,
      0.2,
    );
  arch(17, -47, cut);
  arch(14, -44, mid);
  for (let bar = -10.5; bar <= 10.5; bar += 5.25) box(pen, bar - 0.8, -42, 1.6, 42, ink, 0);
  for (const y of [-31, -19, -8]) box(pen, -13.6, y, 27.2, 1.5, ink, 0);
  cuts(pen, cut, [
    [-22, -52, 8, 0.7],
    [14, -52, 8, 0.7],
  ]);
}

export const castle: DrawThing = (pen, look) => {
  const { tones } = look;
  const area = { left: -100, top: -160, width: 200, height: 164 };
  halo(pen, look, { x: 0, y: -70, radius: 130 });
  flag(pen, { x: 0, foot: -134, top: -169, length: 26 }, look);
  pen.sprite(`castle ${tones.ink}`, area, look.detail, (sheet) => {
    keep(sheet, tones);
    wallAndGate(sheet, tones);
    roundTower(sheet, -78, tones);
    roundTower(sheet, 78, tones);
  });
  windows(pen, look, { name: 'castle', area, panes: PANES });
};
