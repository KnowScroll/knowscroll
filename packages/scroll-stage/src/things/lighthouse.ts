import { box, cuts, dot, line, pane, shape, type Gouge } from '../pen/marks.js';
import { chance, mix } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { type Tones, WARM, YELLOW } from '../pen/tones.js';
import { lightOf } from './building/lamps.js';
import type { DrawThing, Look } from './look.js';

const LAMP = -149;

/** The tower is white, so it has a black edge: a thin one where the light falls and a broad one on the shaded side. */
function tower(pen: Pen, tones: Tones): void {
  const { ink, paper } = tones;
  shape(
    pen,
    [
      [-21, 0],
      [-13.5, -136],
      [13.5, -136],
      [21, 0],
    ],
    ink,
    0.35,
    2,
  );
  shape(
    pen,
    [
      [-19.4, -2],
      [-12.2, -134],
      [9, -134],
      [15, -2],
    ],
    paper,
    0.3,
    4,
  );
  const shade: Gouge[] = Array.from({ length: 24 }, (_, row) => [
    1 + chance(row) * 4 - row * 0.12,
    -128 + row * 5.2,
    14 + row * 0.1,
    0.9,
  ]);
  cuts(pen, ink, shade);
  cuts(pen, WARM[0], [
    [-12, -104, 14, 0.6],
    [-15, -62, 10, 0.6],
    [-14, -36, 17, 0.6],
    [-16, -20, 8, 0.6],
  ]);
  pane(pen, { x: -5, y: -106, width: 6.4, height: 11 }, ink, { arched: true });
  pane(pen, { x: -6, y: -62, width: 7, height: 12 }, ink, { arched: true });
  pane(pen, { x: -5.5, y: -19, width: 11, height: 18 }, ink, { arched: true });
}

/** The rocks at its foot, the gallery, the lamp room and its cap. */
function fittings(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  shape(
    pen,
    [
      [-25, 2],
      [-22, -7],
      [-13, -5],
      [-9, 0],
      [9, 0],
      [13, -9],
      [21, -6],
      [25, 2],
    ],
    ink,
    0.8,
    7,
  );
  cuts(pen, mid, [
    [-22, -4, 8, 0.7, -0.2],
    [13, -5, 9, 0.7, 0.3],
  ]);
  box(pen, -19, -140, 38, 6, ink, 0.2);
  for (const x of [-17, -9, -1, 7, 15]) box(pen, x, -146, 1.1, 7, ink, 0);
  box(pen, -18, -147, 36, 1.4, ink, 0);
  box(pen, -12, -160, 24, 21, ink, 0.2);
  shape(
    pen,
    [
      [-15, -159],
      [-8, -167],
      [0, -172],
      [8, -167],
      [15, -159],
    ],
    ink,
    0.2,
  );
  box(pen, -0.8, -176, 1.6, 5, ink, 0);
  dot(pen, 0, -175, 1.6, ink);
  cuts(pen, cut, [
    [-10, -163, 9, 0.6, -0.6],
    [-17, -137.6, 34, 0.5],
  ]);
}

/** Two beams that go round. As one swings towards the reader it grows short and faint. */
function beams(pen: Pen, look: Look, lit: number): void {
  const colour = look.thread ? YELLOW : WARM[0];
  for (let side = 0; side < 2; side += 1) {
    const turn = look.time * 0.9 + side * Math.PI + 0.35;
    const across = Math.cos(turn);
    const length = 20 + 118 * Math.abs(across);
    const way = across > 0 ? 1 : -1;
    const tip = LAMP + Math.sin(turn) * 9;
    pen.save();
    pen.fade(lit * (0.26 + 0.44 * Math.abs(across)));
    shape(
      pen,
      [
        [way * 7, LAMP - 3],
        [way * length, tip - 22],
        [way * length, tip + 22],
        [way * 7, LAMP + 3],
      ],
      colour,
      0.8,
      side + 1,
    );
    pen.restore();
  }
}

function lamp(pen: Pen, look: Look, lit: number): void {
  const { glass, shine } = lightOf(look);
  box(pen, -8.5, -157, 17, 15, look.tones.mid, 0.1);
  if (lit > 0) {
    pen.save();
    pen.fade(lit);
    box(pen, -8.5, -157, 17, 15, glass, 0.1);
    dot(pen, 0, LAMP, mix(2, 5, lit), shine);
    pen.restore();
  }
  for (const x of [-3.4, 3.4])
    line(
      pen,
      [
        [x, -158],
        [x, -141],
      ],
      look.tones.ink,
      1.1,
    );
}

export const lighthouse: DrawThing = (pen, look) => {
  const { tones } = look;
  const lit = look.is('lit');
  if (lit > 0) {
    beams(pen, look, lit);
    pen.glow(0, LAMP, 52, lightOf(look).rgb, (look.thread ? 0.62 : 0.4) * lit);
  }
  pen.sprite(`lighthouse ${tones.ink}`, { left: -28, top: -180, width: 56, height: 184 }, look.detail, (sheet) => {
    tower(sheet, tones);
    fittings(sheet, tones);
  });
  lamp(pen, look, lit);
};
