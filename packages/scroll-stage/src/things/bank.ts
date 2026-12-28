import { fitLetters } from '@knowscroll/scroll-model/stage';
import { box, bricks, cuts, shape, sign } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import { type Tones, WARM, YELLOW_RGB } from '../pen/tones.js';
import { column } from './building/masonry.js';
import { vault } from './building/vault.js';
import type { DrawThing } from './look.js';

function temple(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -80, -158, 160, 160, ink, 0.4);
  shape(
    pen,
    [
      [-87, -156],
      [0, -202],
      [87, -156],
    ],
    ink,
    0.4,
    3,
  );
  cuts(pen, cut, [
    [-74, -159, 74, 1.2, -0.475],
    [74, -159, -74, 1.2, 0.475],
    [-86, -153, 172, 1.2],
    [-80, -128, 160, 1],
  ]);
  bricks(pen, { x: -34, y: -120, width: 68, height: 112 }, mid, 26, 6);
  for (const x of [-68, -44, 44, 68]) column(pen, { x, top: -122, bottom: -8, width: 12 }, tones);
  box(pen, -84, -4, 168, 6, WARM[1], 0.3);
  cuts(pen, ink, [[-82, -1.6, 164, 0.5]]);
}

export const bank: DrawThing = (pen, look) => {
  const { tones, sign: words } = look;
  if (look.thread && look.is('vault-open') > 0)
    pen.glow(0, -58, 92, YELLOW_RGB, 0.34 * look.is('vault-open') + Math.sin(look.time * 2.1) * 0.02);
  pen.sprite(`bank ${tones.ink}`, { left: -90, top: -206, width: 180, height: 210 }, look.detail, (sheet) =>
    temple(sheet, tones),
  );
  if (words !== '') sign(pen, words, 0, -135, fitLetters(words, 148, 22), tones.paper);
  vault(pen, look);
};
