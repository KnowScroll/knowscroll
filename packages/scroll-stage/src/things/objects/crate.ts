import { cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import { mix, ramp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, INK, type Tones, WARM } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, lettered, turned } from '../kit.js';
import type { DrawThing } from '../look.js';

/** A rough sawn plank from `x, y`, with its grain and a nail at each end. */
function plank(pen: Pen, x: number, y: number, width: number, height: number, { ink, cut }: Tones): void {
  shape(
    pen,
    [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ],
    ink,
    0.45,
  );
  cuts(pen, cut, [
    [x + width * 0.12, y + height * 0.34, width * 0.3, 0.4, 0.02],
    [x + width * 0.55, y + height * 0.66, width * 0.3, 0.4, -0.02],
  ]);
  dot(pen, x + 3, y + height / 2, 0.8, cut);
  dot(pen, x + width - 3, y + height / 2, 0.8, cut);
}

/** The stencil on its side, on a paler board so that it can be read. */
function drawStencil(pen: Pen, sign: string, tones: Tones): void {
  shape(
    pen,
    [
      [-22, -28],
      [22, -28.6],
      [22.4, -14],
      [-22, -13.6],
    ],
    CREAM,
    0.4,
  );
  line(
    pen,
    [
      [-22, -28],
      [22, -28.6],
      [22.4, -14],
      [-22, -13.6],
      [-22, -28],
    ],
    tones.ink,
    0.9,
  );
  if (sign !== '') {
    lettered(pen, sign, { x: 0, y: -17.6, width: 40, most: 11 }, INK);
    return;
  }
  // With no word it carries the mark for which way up.
  for (const x of [-7, 7]) {
    line(
      pen,
      [
        [x, -16.6],
        [x, -25],
      ],
      INK,
      1.8,
    );
    shape(
      pen,
      [
        [x - 3.4, -22],
        [x, -26.4],
        [x + 3.4, -22],
      ],
      INK,
      0,
    );
  }
}

/** The four walls of boards with their corner posts and braces. */
function drawBody(pen: Pen, tones: Tones, sign: string): void {
  for (const y of [-13.4, -26.4, -39.4]) plank(pen, -32, y, 64, 12.4, tones);
  plank(pen, -34, -2.4, 68, 2.8, tones);
  for (const x of [-34, 27]) {
    shape(
      pen,
      [
        [x, -40],
        [x + 7, -40],
        [x + 7, 0],
        [x, 0],
      ],
      tones.ink,
      0.35,
    );
    cuts(pen, tones.cut, [[x + 2.4, -36, 30, 0.45, 1.57]]);
    for (const y of [-35, -5]) dot(pen, x + 3.5, y, 1, tones.cut);
    line(
      pen,
      [
        [x + (x < 0 ? 7 : 0), -39],
        [x + (x < 0 ? 7 : 0), -1],
      ],
      tones.cut,
      0.55,
    );
  }
  drawStencil(pen, sign, tones);
}

/** The lid, which is levered up and stood against the side. */
function drawLid(pen: Pen, open: number, tones: Tones): void {
  const eased = open * open * (3 - 2 * open);
  turned(pen, mix(0, -5, eased), mix(-44, -47, eased), -eased * 0.32, () => {
    plank(pen, -35, -4, 70, 8, tones);
    cuts(pen, tones.cut, [[-26, 0, 52, 0.45]]);
    faded(pen, eased, () => {
      for (const x of [-24, 22])
        line(
          pen,
          [
            [x, 4],
            [x + 0.6, 8],
          ],
          INK,
          0.9,
        );
    });
  });
}

/** Straw packed round whatever is inside, standing up over the edge. */
function drawStraw(pen: Pen, share: number): void {
  faded(pen, share, () => {
    for (let index = 0; index < 34; index += 1) {
      const x = -28 + index * 1.7;
      const lean = Math.sin(index * 2.7) * 4;
      const high = 4 + ((index * 5) % 7);
      cord(
        pen,
        [
          [x, -39],
          [x + lean * 0.4, -39 - high * 0.7],
          [x + lean, -39 - high],
        ],
        index % 3 === 0 ? INK : WARM[1],
        0.9,
      );
    }
  });
}

/** Burst apart: the boards lie at all angles, splintered, and the straw is everywhere. */
function drawBroken(pen: Pen, tones: Tones, sign: string): void {
  const splinter = (x: number, y: number, angle: number, length: number): void =>
    turned(pen, x, y, angle, () => {
      const spots: readonly Spot[] = [
        [0, -4],
        [length, -4.4],
        [length - 4, -1.6],
        [length + 3, 0.6],
        [length - 3, 4],
        [0, 4.2],
        [3, 1],
      ];
      shape(pen, spots, tones.ink, 0.5);
      cuts(pen, tones.cut, [[length * 0.2, -0.4, length * 0.45, 0.45, 0.05]]);
      dot(pen, 4.6, -1, 0.8, tones.cut);
    });
  for (let index = 0; index < 40; index += 1) {
    const x = -34 + ((index * 17) % 68);
    cord(
      pen,
      [
        [x, -1],
        [x + 3, -5 - (index % 5)],
        [x + 7, -3 - (index % 4)],
      ],
      index % 2 === 0 ? WARM[1] : INK,
      0.8,
    );
  }
  splinter(-33, -4, -0.12, 30);
  splinter(-30, -8, -1.28, 30);
  splinter(32, -5, Math.PI + 0.16, 28);
  splinter(26, -7, -1.9, 24);
  splinter(-12, -10, 0.34, 26);
  splinter(8, -22, 2.5, 22);
  turned(pen, -4, -9, -0.14, () => {
    pen.translate(0, 21);
    drawStencil(pen, sign, tones);
  });
  splinter(-25, -2.6, 0.02, 44);
}

/** A packing case: nailed shut, its lid off and straw showing, or smashed. */
export const crate: DrawThing = (pen, look) => {
  const { tones } = look;
  const broken = ramp(0, 1, look.is('broken'));
  const open = ramp(0, 1, look.is('open') + look.is('broken'));
  if (broken >= 0.5) {
    faded(pen, broken, () => drawBroken(pen, tones, look.sign));
    faded(pen, 1 - broken, () => drawBody(pen, tones, look.sign));
    return;
  }
  drawStraw(pen, open);
  // It shudders before it gives way.
  pen.save();
  pen.rotate(Math.sin(broken * 40) * broken * 0.09);
  drawBody(pen, tones, look.sign);
  drawLid(pen, open, tones);
  pen.restore();
  if (broken > 0.1)
    sweeps(pen, tones.ink, [
      [[-30, -46], [-36, -50], [-41, -52], broken * 2],
      [[30, -44], [37, -47], [42, -52], broken * 2],
    ]);
};
