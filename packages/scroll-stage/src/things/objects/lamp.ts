import { blob, box, cuts, dot, line, shape, type Spot } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Rgb } from '../../pen/pen.js';
import { CREAM, INK, PAPER, YELLOW, YELLOW_LIGHT, YELLOW_RGB } from '../../pen/tones.js';
import { sweeps } from '../carve.js';
import { cord, faded, piece, round, stuffOf, type Stuff } from '../kit.js';
import type { DrawThing, Look } from '../look.js';

const CREAM_RGB: Rgb = [235, 216, 172];

/** The light of a lamp: yellow only when it is the thread. */
export interface Light {
  readonly on: number;
  readonly colour: string;
  readonly rgb: Rgb;
}

export function lightOf(look: Look): Light {
  const flicker = 1 + Math.sin(look.time * 9) * 0.03;
  return look.thread
    ? { on: look.is('lit') * flicker, colour: YELLOW, rgb: YELLOW_RGB }
    : { on: look.is('lit') * flicker, colour: CREAM, rgb: CREAM_RGB };
}

/** A pane of glass: dim with a glint when dark, filled with the light when lit. */
function glass(pen: Pen, spots: readonly Spot[], light: Light, stuff: Stuff): void {
  shape(pen, spots, stuff.mid, 0.2);
  faded(pen, light.on, () => shape(pen, spots, light.colour, 0.2));
  line(pen, [...spots, spots[0]!], INK, 1.2);
}

/** A paraffin lamp: a foot, a round font for the oil, the burner with its wheel, and a waisted chimney. */
function drawOil(pen: Pen, look: Look, stuff: Stuff, light: Light): void {
  const { cut } = stuff;
  pen.glow(0, -46, 62, light.rgb, 0.55 * light.on);
  round(
    pen,
    [
      [-14, 0],
      [-12, -4],
      [-4, -6],
      [-3.4, -10],
      [3.4, -10],
      [4, -6],
      [12, -4],
      [14, 0],
      [0, 1],
    ],
    stuff,
  );
  round(
    pen,
    [
      [-4, -10],
      [-13, -13],
      [-16, -20],
      [-12, -27],
      [-5, -30],
      [5, -30],
      [12, -27],
      [16, -20],
      [13, -13],
      [4, -10],
    ],
    stuff,
  );
  // The chimney: waisted glass over the flame.
  const chimney: readonly Spot[] = [
    [-7, -36],
    [-10.6, -44],
    [-9, -51],
    [-5, -57],
    [-4.6, -76],
    [4.6, -76],
    [5, -57],
    [9, -51],
    [10.6, -44],
    [7, -36],
  ];
  shape(pen, chimney, stuff.thread ? PAPER : stuff.mid, 0.15);
  faded(pen, light.on, () => shape(pen, chimney, stuff.thread ? YELLOW_LIGHT : CREAM, 0.15));
  line(pen, [...chimney, chimney[0]!], INK, 1.3);
  flame(pen, 0, -38, 1.3, look, light);
  if (light.on < 1) faded(pen, 1 - light.on, () => box(pen, -1.1, -40, 2.2, 4, INK, 0));
  sweeps(pen, stuff.thread || light.on > 0.5 ? PAPER : cut, [
    [[-7.6, -44], [-6.6, -50], [-2.8, -56], 0.8],
    [[-2.8, -60], [-3, -68], [-2.8, -73], 0.7],
  ]);
  piece(
    pen,
    [
      [-9, -37],
      [9, -37],
      [7, -30],
      [-7, -30],
    ],
    stuff,
    0.2,
  );
  cuts(pen, cut, [
    [-7, -34.6, 14, 0.5],
    [-5.6, -36.4, 2.4, 0.4, 1.57],
    [-1.6, -36.4, 2.4, 0.4, 1.57],
    [2.4, -36.4, 2.4, 0.4, 1.57],
  ]);
  line(
    pen,
    [
      [8, -33],
      [14, -33],
    ],
    INK,
    1.2,
  );
  dot(pen, 14.6, -33, 2.4, INK);
  dot(pen, 14.6, -33, 0.8, cut);
  sweeps(pen, cut, [
    [[-13, -17], [-11.6, -23.6], [-5, -27.4], 1.4],
    [[-9.6, -12.4], [0, -14.6], [10, -12.4], 0.7],
    [[-9, -3], [0, -4.4], [10, -2.6], 0.6],
  ]);
}

/** A small flame, taller than it is wide, that leans as it burns. */
export function flame(pen: Pen, x: number, y: number, size: number, look: Look, light: Light): void {
  if (light.on <= 0.02) return;
  const lean = Math.sin(look.time * 5.3) * 1.2 + Math.sin(look.time * 8.7) * 0.6;
  const high = size * Math.min(1, light.on);
  const tongue = (scale: number, colour: string): void =>
    blob(
      pen,
      [
        [x, y],
        [x - 4 * scale * high, y - 5 * scale * high],
        [x - 1.6 * scale, y - 10 * scale * high],
        [x + lean * scale, y - 16 * scale * high],
        [x + 2.4 * scale, y - 9 * scale * high],
        [x + 4 * scale * high, y - 5 * scale * high],
      ],
      colour,
    );
  tongue(1, look.thread ? '#E7A712' : INK);
  tongue(0.82, light.colour);
  tongue(0.42, PAPER);
}

/** A table lamp of our own time: a wide shade, a stem with a turned knob and a foot, and its cord. */
function drawElectric(pen: Pen, look: Look, stuff: Stuff, light: Light): void {
  const { cut } = stuff;
  pen.glow(0, -50, 64, light.rgb, 0.5 * light.on);
  faded(pen, light.on * 0.5, () =>
    blob(
      pen,
      [
        [-17, -49],
        [17, -49],
        [27, -2],
        [-27, -2],
      ],
      light.colour,
    ),
  );
  cord(
    pen,
    [
      [6, -4],
      [14, -1.6],
      [17, -5],
      [20, -1],
    ],
    INK,
    1.1,
  );
  round(
    pen,
    [
      [-13, 0],
      [-11, -3.6],
      [-3, -5],
      [-2.4, -12],
      [-6.6, -19],
      [-3, -27],
      [-1.6, -32],
      [-1.4, -52],
      [1.4, -52],
      [1.6, -32],
      [3, -27],
      [6.6, -19],
      [2.4, -12],
      [3, -5],
      [11, -3.6],
      [13, 0],
    ],
    stuff,
  );
  sweeps(pen, cut, [
    [[-4.6, -17], [-5, -21], [-2.4, -26], 0.9],
    [[-9, -2.4], [0, -3.8], [9, -2.4], 0.5],
  ]);
  const shade: readonly Spot[] = [
    [-11.6, -76],
    [11.6, -76],
    [19.6, -49],
    [-19.6, -49],
  ];
  piece(pen, shade, stuff, 0.3);
  faded(pen, light.on, () => {
    shape(pen, shade, light.colour, 0.3);
    line(pen, [...shade, shade[0]!], INK, 1.3);
    // The bulb shows bright under the rim.
    blob(
      pen,
      [
        [-6, -49],
        [6, -49],
        [3, -43.6],
        [-3, -43.6],
      ],
      PAPER,
    );
  });
  const rib = light.on > 0.5 ? INK : cut;
  for (const x of [-1, -0.5, 0, 0.5, 1])
    line(
      pen,
      [
        [x * 9.6, -74],
        [x * 16.4, -51.6],
      ],
      rib,
      0.7,
    );
  line(
    pen,
    [
      [-18.6, -51.6],
      [18.6, -51.6],
    ],
    rib,
    1,
  );
  line(
    pen,
    [
      [-11.6, -73.4],
      [11.6, -73.4],
    ],
    rib,
    1,
  );
  line(
    pen,
    [
      [8, -49],
      [8.6, -38],
    ],
    INK,
    0.6,
  );
  dot(pen, 8.6, -37, 1.4, INK);
}

/** A gas lamp in a street: a fluted post with its ladder bar, and the glazed lantern with a cap and finial. */
function drawStreet(pen: Pen, look: Look, stuff: Stuff, light: Light): void {
  const { cut } = stuff;
  pen.glow(0, -64, 48, light.rgb, 0.65 * light.on);
  piece(
    pen,
    [
      [-8, 0],
      [-7, -5],
      [-4, -7],
      [-3.4, -14],
      [3.4, -14],
      [4, -7],
      [7, -5],
      [8, 0],
    ],
    stuff,
    0.2,
  );
  piece(
    pen,
    [
      [-2.3, -13],
      [-1.4, -52],
      [1.4, -52],
      [2.3, -13],
    ],
    stuff,
    0.15,
  );
  cuts(pen, cut, [
    [-0.4, -15, 34, 0.45, -1.57],
    [-5, -2.6, 9, 0.45],
    [-2.6, -11, 4.6, 0.4],
  ]);
  line(
    pen,
    [
      [-9, -46],
      [9, -46],
    ],
    INK,
    1.8,
  );
  for (const side of [-1, 1]) {
    dot(pen, side * 9.4, -46, 1.6, INK);
    cord(
      pen,
      [
        [side * 1.4, -38],
        [side * 6.6, -43],
        [side * 5.4, -45.6],
      ],
      INK,
      1.1,
    );
  }
  piece(
    pen,
    [
      [-3, -52],
      [3, -52],
      [5, -55.6],
      [-5, -55.6],
    ],
    stuff,
    0.2,
  );
  glass(
    pen,
    [
      [-6, -55.6],
      [6, -55.6],
      [10, -70],
      [-10, -70],
    ],
    light,
    stuff,
  );
  line(
    pen,
    [
      [0, -55.6],
      [0, -70],
    ],
    INK,
    1.1,
  );
  flame(pen, 0, -57, 0.62, look, light);
  piece(
    pen,
    [
      [-13.4, -69.6],
      [13.4, -69.6],
      [5, -76],
      [-5, -76],
    ],
    stuff,
    0.2,
  );
  dot(pen, 0, -77, 2.2, INK);
  cuts(pen, cut, [
    [-9.6, -71.4, 9, 0.5, -0.45],
    [1.6, -71, 8, 0.35],
  ]);
}

export const lamp: DrawThing = (pen, look) => {
  const stuff = stuffOf(look);
  const light = lightOf(look);
  if (look.look === 'electric') drawElectric(pen, look, stuff, light);
  else if (look.look === 'street') drawStreet(pen, look, stuff, light);
  else drawOil(pen, look, stuff, light);
};
