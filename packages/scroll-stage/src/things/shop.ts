import { fitLetters } from '@knowscroll/scroll-model/stage';
import { blob, box, cuts, dot, line, ring, shape, sign } from '../pen/marks.js';
import type { Pen } from '../pen/pen.js';
import type { Tones } from '../pen/tones.js';
import { halo, lightOf, type Pane, windows } from './building/lamps.js';
import type { DrawThing, Look } from './look.js';

const AREA = { left: -64, top: -108, width: 128, height: 112 };
const UPSTAIRS: readonly Pane[] = [-42, -6, 30].map((x) => ({ x, y: -94, width: 13, height: 18 }));

/** The house the shop is in: a cornice, a chimney and the frame of the shop window and door. */
function front(pen: Pen, tones: Tones): void {
  const { ink, cut, mid } = tones;
  box(pen, -55, -99, 110, 101, ink, 0.4);
  box(pen, 30, -104, 12, 8, ink, 0.3);
  box(pen, -59, -102, 118, 5, ink, 0.2);
  cuts(pen, cut, [
    [-58, -100.6, 116, 0.8],
    ...UPSTAIRS.map(({ x, y, width, height }) => [x - 2, y + height + 1.6, width + 4, 1.1] as const),
  ]);
  cuts(pen, mid, [
    [-52, -84, 6, 0.6],
    [-24, -88, 9, 0.6],
    [16, -80, 7, 0.6],
    [46, -90, 6, 0.6],
    [-50, -76, 8, 0.6],
    [48, -77, 6, 0.6],
  ]);
  box(pen, -53, -51, 70, 47, cut, 0.2);
  box(pen, 21, -49, 26, 51, cut, 0.2);
  box(pen, 23, -47, 22, 49, ink, 0.15);
}

/** What is for sale, standing against the light: jars, a loaf, a hat on its stand, bottles. */
function wares(pen: Pen, colour: string): void {
  box(pen, -50, -26, 64, 2, colour, 0.1);
  for (const [x, tall] of [
    [-46, 11],
    [-38, 8],
    [-31, 13],
  ] as const) {
    box(pen, x, -26 - tall, 6, tall, colour, 0.3);
    box(pen, x + 1, -28.4 - tall, 4, 2.4, colour, 0.1);
  }
  for (const x of [-18, -12]) {
    box(pen, x, -35, 4, 9, colour, 0.1);
    box(pen, x + 1.2, -40, 1.6, 5.4, colour, 0);
  }
  blob(
    pen,
    [
      [-4, -26],
      [-4, -31],
      [1, -34],
      [8, -33],
      [12, -29],
      [11, -26],
    ],
    colour,
  );
  // Below the shelf: a hat on its stand, a basket of loaves and a stack of boxes.
  box(pen, -42, -15, 1.6, 8, colour, 0);
  blob(
    pen,
    [
      [-48, -15],
      [-45, -20],
      [-40, -21],
      [-36, -18],
      [-34, -15],
    ],
    colour,
  );
  for (const x of [-22, -15, -8]) dot(pen, x, -14, 4.2, colour);
  box(pen, -27, -14, 24, 8, colour, 0.3);
  box(pen, 2, -15, 11, 9, colour, 0.2);
  box(pen, 4, -22, 8, 7, colour, 0.2);
}

/** The glass of the shop and of its door. The goods are seen against it, brighter when the lamps are lit. */
function shopWindow(pen: Pen, look: Look): void {
  const { ink, mid, cut } = look.tones;
  const lit = look.is('lit');
  const { glass, shine } = lightOf(look);
  const glaze = (colour: string): void => {
    box(pen, -50, -48, 64, 41, colour, 0.15);
    box(pen, 26, -43, 16, 24, colour, 0.15);
  };
  glaze(mid);
  if (lit > 0) {
    pen.save();
    pen.fade(lit);
    glaze(glass);
    box(pen, -50, -48, 64, 6, shine, 0.1);
    pen.restore();
  }
  wares(pen, ink);
  box(pen, -19, -48, 1.4, 41, ink, 0);
  box(pen, -50, -41, 64, 1.2, ink, 0);
  box(pen, 33.4, -43, 1.2, 24, ink, 0);
  // The bell over the door and the handle.
  dot(pen, 30, -45.6, 1.8, ink);
  ring(pen, 28.5, -15, 1.4, 0.8, cut);
  cuts(pen, mid, [
    [27, -10, 14, 0.6],
    [27, -6, 14, 0.6],
  ]);
  cuts(pen, cut, [[-53, -3, 70, 1.2]]);
}

/** A striped awning with a scalloped hem, drawn out over the window. */
function awning(pen: Pen, tones: Tones): void {
  const { ink, paper } = tones;
  shape(
    pen,
    [
      [-53, -55],
      [17, -55],
      [22, -45],
      [-58, -45],
    ],
    ink,
    0.25,
    4,
  );
  const stripe = 80 / 10;
  for (let index = 0; index < 10; index += 1) {
    const x = -58 + index * stripe;
    const colour = index % 2 === 0 ? paper : ink;
    if (index % 2 === 0)
      shape(
        pen,
        [
          [-53 + index * 7, -54.4],
          [-46 + index * 7, -54.4],
          [x + stripe, -45],
          [x, -45],
        ],
        paper,
        0.2,
      );
    pen.beginPath();
    pen.arc(x + stripe / 2, -45.2, stripe / 2, 0, Math.PI);
    pen.fill(colour);
  }
  line(
    pen,
    [
      [-58, -45],
      [22, -45],
    ],
    ink,
    1,
  );
}

export const shop: DrawThing = (pen, look) => {
  const { tones, sign: words } = look;
  halo(pen, look, { x: -12, y: -30, radius: 88 });
  pen.sprite(`shop ${tones.ink}`, AREA, look.detail, (sheet) => front(sheet, tones));
  windows(pen, look, { name: 'shop', area: AREA, panes: UPSTAIRS });
  shopWindow(pen, look);
  awning(pen, tones);
  box(pen, -51, -70.5, 102, 14, tones.paper, 0.3);
  if (words !== '') sign(pen, words, 0, -59.6, fitLetters(words, 94, 12), tones.ink);
  else
    cuts(pen, tones.mid, [
      [-40, -63.5, 34, 1],
      [6, -63.5, 34, 1],
    ]);
};
