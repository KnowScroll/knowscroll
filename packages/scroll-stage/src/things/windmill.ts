import { box, bricks, cuts, dot, line, pane, shape } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import type { DrawThing, Look } from './look.js';

const HUB = -108;

/** A tower mill: a tapering round tower, a gallery, and a cap that carries the sails. */
function tower(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  shape(
    pen,
    [
      [-31, 2],
      [-19, -100],
      [19, -100],
      [31, 2],
    ],
    ink,
    0.45,
    4,
  );
  bricks(pen, { x: -18, y: -92, width: 36, height: 84 }, mid, 30, 13);
  pen.beginPath();
  pen.moveTo(-23, -99);
  pen.quadraticCurveTo(-20, -124, 0, -125);
  pen.quadraticCurveTo(20, -124, 23, -99);
  pen.fill(ink);
  cuts(pen, cut, [
    [-22, -100.6, 44, 1],
    [-16, -106, 16, 0.9, -1.1],
    [-24, -4, 40, 0.8, -1.455],
  ]);
  pane(pen, { x: -5, y: -76, width: 10, height: 13 }, cut, { arched: true, bars: ink });
  pane(pen, { x: -4.5, y: -46, width: 9, height: 11 }, cut, { arched: true, bars: ink });
  shape(
    pen,
    [
      [-8, 2],
      [-8, -18],
      [-4, -23],
      [4, -23],
      [8, -18],
      [8, 2],
    ],
    cut,
    0.2,
  );
  box(pen, -6, -19, 12, 21, ink, 0.2);
}

/** One sail: the long arm and the lattice on one side of it. It points up before it is turned. */
function sail(pen: Pen, tones: Tones): void {
  const { ink } = tones;
  box(pen, -1.6, -55, 3.2, 55, ink, 0.2);
  for (let y = -54; y <= -15; y += 7.8) box(pen, 0, y - 0.8, 14, 1.7, ink, 0.1);
  for (const x of [7.6, 14]) box(pen, x - 0.8, -55, 1.6, 40, ink, 0.1);
  // Pale edges, so that a sail is still seen where it passes before the black tower.
  cuts(pen, tones.cut, [
    [0, -52, 36, 0.55, Math.PI / 2],
    [14.6, -54, 38, 0.45, Math.PI / 2],
    [1, -54.6, 12, 0.45],
    ...[-46.2, -38.4, -30.6, -22.8].map((y) => [1.6, y, 11.6, 0.35] as const),
  ]);
}

function sails(pen: Pen, look: Look): void {
  const turning = look.is('turning');
  // A stopped mill rests its sails in a cross that leans; a turning one comes round from there.
  const angle = 0.62 + ((look.time * 0.9) % (Math.PI / 2)) * turning;
  pen.save();
  pen.translate(0, HUB);
  for (let blade = 0; blade < 4; blade += 1) {
    pen.save();
    pen.rotate(angle + (blade * Math.PI) / 2);
    sail(pen, look.tones);
    pen.restore();
    if (turning <= 0) continue;
    // Strokes in the air behind the tips show the turning in a still picture.
    pen.save();
    pen.fade(turning * 0.6);
    const tip = angle + (blade * Math.PI) / 2 - Math.PI / 2;
    for (const [radius, from] of [
      [55, 0.55],
      [46, 0.42],
    ] as const) {
      pen.beginPath();
      pen.arc(0, 0, radius, tip - from, tip - 0.14);
      pen.stroke(look.tones.ink, 1);
    }
    pen.restore();
  }
  dot(pen, 0, 0, 6, look.tones.ink);
  dot(pen, 0, 0, 2.2, look.tones.cut);
  pen.restore();
}

export const windmill: DrawThing = (pen, look) => {
  const { tones } = look;
  pen.sprite(`windmill ${tones.ink}`, { left: -34, top: -128, width: 68, height: 132 }, look.detail, (sheet) => {
    tower(sheet, tones);
    line(
      sheet,
      [
        [-30, -26],
        [30, -26],
      ],
      tones.ink,
      2.6,
    );
    for (let x = -30; x <= 30; x += 7.5) box(sheet, x - 0.5, -33, 1, 7, tones.ink, 0);
    box(sheet, -30, -33.6, 60, 1.2, tones.ink, 0);
    cuts(sheet, tones.cut, [[-29, -25.4, 58, 0.7]]);
  });
  sails(pen, look);
};
