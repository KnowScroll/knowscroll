import { fitLetters } from '@knowscroll/scroll-model/stage';
import { blob, box, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import { CREAM, EMBER_RGB, WARM, YELLOW, YELLOW_RGB } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { driverHead, fumes } from './road.js';
import { tyre } from './tyre.js';

/** The long box it carries, ribbed, with the owner's name on its side. */
function trailer(pen: Pen, look: Look): void {
  const { ink, paper, mid } = look.tones;
  box(pen, -73, -68, 102, 49, ink);
  box(pen, -70, -65, 96, 43, paper);
  for (let rib = 1; rib < 12; rib += 1) {
    line(
      pen,
      [
        [-70 + rib * 8, -65],
        [-70 + rib * 8, -60],
      ],
      mid,
      0.8,
    );
    line(
      pen,
      [
        [-70 + rib * 8, -29],
        [-70 + rib * 8, -22],
      ],
      mid,
      0.8,
    );
  }
  line(
    pen,
    [
      [-70, -59],
      [26, -59],
    ],
    ink,
    1,
  );
  line(
    pen,
    [
      [-70, -30],
      [26, -30],
    ],
    ink,
    1,
  );
  if (look.sign !== '') {
    pen.text(look.sign, -22, -38, {
      size: fitLetters(look.sign, 86, 20),
      colour: ink,
      align: 'center',
      face: 'display',
    });
  } else {
    // Unlettered, it wears two broad bands.
    line(
      pen,
      [
        [-70, -48],
        [26, -48],
      ],
      ink,
      5,
    );
    line(
      pen,
      [
        [-70, -40],
        [26, -40],
      ],
      mid,
      2.4,
    );
  }
  box(pen, -74, -20, 76, 5, ink);
  dot(pen, -72, -23, 1.8, WARM[1]);
  line(
    pen,
    [
      [-8, -15],
      [-8, -3],
    ],
    ink,
    2.2,
  );
  line(
    pen,
    [
      [-12, -3],
      [-4, -3],
    ],
    ink,
    2,
  );
}

/** The tractor: a tall flat-fronted cab, its stack behind and its tank below. */
function cab(pen: Pen, going: number, look: Look): void {
  const { ink, cut, paper } = look.tones;
  box(pen, 16, -20, 52, 7, ink);
  box(pen, 33, -68, 4.6, 50, ink);
  line(
    pen,
    [
      [34.6, -66],
      [34.6, -34],
    ],
    cut,
    0.7,
  );
  blob(
    pen,
    [
      [41, -15],
      [41, -58],
      [46, -62],
      [64, -62],
      [70, -55],
      [73.6, -36],
      [74, -15],
      [66, -12],
    ],
    ink,
  );
  blob(
    pen,
    [
      [52, -56],
      [65, -56],
      [69, -41],
      [52, -41],
    ],
    paper,
  );
  if (going > 0.5) driverHead(pen, 58, -48, look);
  line(
    pen,
    [
      [49, -38],
      [49, -16],
    ],
    cut,
    0.7,
  );
  line(
    pen,
    [
      [49, -38],
      [70, -38],
    ],
    cut,
    0.7,
  );
  line(
    pen,
    [
      [52, -34],
      [56, -34],
    ],
    paper,
    1.2,
  );
  line(
    pen,
    [
      [72, -54],
      [75, -46],
    ],
    ink,
    1.4,
  );
  box(pen, 72.4, -47, 3, 8, ink);
  for (let bar = 0; bar < 4; bar += 1)
    line(
      pen,
      [
        [68.6, -28 + bar * 3.2],
        [73, -28 + bar * 3.2],
      ],
      cut,
      0.9,
    );
  shape(
    pen,
    [
      [69, -34],
      [74, -33],
      [74, -30.6],
      [69, -31],
    ],
    look.thread ? YELLOW : CREAM,
    0,
  );
  box(pen, 64, -14, 11, 5, ink);
  box(pen, 34, -18, 13, 9, ink);
  line(
    pen,
    [
      [37, -17],
      [37, -10],
    ],
    cut,
    0.7,
  );
}

/** A lorry and its trailer. */
export const truck: DrawThing = (pen, look) => {
  const going = look.is('driving');
  const run = look.moving > 0 ? look.travelled : look.time * 40 * going;
  if (going > 0.02) {
    fumes(pen, 35, -70, going, look);
    pen.glow(75, -30, 17, look.thread ? YELLOW_RGB : EMBER_RGB, 0.6 * going);
  }
  pen.save();
  pen.translate(0, Math.sin(look.time * 12) * 0.45 * going);
  trailer(pen, look);
  cab(pen, going, look);
  pen.restore();
  for (const x of [-60, -40, 23, 60]) tyre(pen, { x, y: -10, radius: 10, turn: run / 10 }, look.tones);
};
