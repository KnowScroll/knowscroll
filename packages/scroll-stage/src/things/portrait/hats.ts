import { blob, box, cuts, dot, line, shape } from '../../pen/marks.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import { drawHat, type Wardrobe } from '../person/index.js';
import { sweeps } from '../carve.js';
import { bonnetBig } from './bonnet.js';
import { combatHelmet, headClothBig, hoodBig, mobCap, steelHelmet, tricornHat } from './hats-period.js';
import { knightHelm } from './helm.js';
import { kepiBig } from './kepi.js';

/** A legion's helmet: a bowl with a neck guard and a cheek piece, and a crest of horsehair over it. */
function helmet(pen: Pen, { ink, cut, paper }: Tones): void {
  blob(
    pen,
    [
      [-31, -83],
      [-24, -98],
      [-8, -104],
      [10, -100],
      [22, -88],
      [16, -83],
      [-4, -86],
      [-22, -80],
    ],
    ink,
  );
  cuts(
    pen,
    cut,
    Array.from({ length: 13 }, (_, index) => {
      const angle = -2.75 + index * 0.185;
      return [-4 + Math.cos(angle) * 19, -81 + Math.sin(angle) * 14, 8.5, 0.6, angle] as const;
    }),
  );
  blob(
    pen,
    [
      [-24, -48],
      [-23, -70],
      [-14, -84],
      [3, -87],
      [17, -79],
      [20, -70],
      [8, -71],
      [-7, -70],
      [-12, -58],
      [-15, -50],
      [-30, -43],
    ],
    ink,
  );
  // The cheek piece hangs before the ear.
  blob(
    pen,
    [
      [-1, -70],
      [8, -69],
      [6, -56],
      [9, -44],
      [3, -39],
      [-2, -52],
    ],
    ink,
  );
  sweeps(pen, cut, [
    [[-19, -73], [2, -79], [19.4, -71], 1.5],
    [[1.6, -66], [1, -54], [5.6, -43], 0.9],
    [[-20, -66], [-19, -56], [-26, -46], 1],
    [[-12, -81], [-2, -84], [8, -81], 0.8],
  ]);
  dot(pen, 3, -68.6, 1.5, paper);
}

/** The cook's tall pleated hat. */
function toque(pen: Pen, { ink, paper, mid }: Tones): void {
  blob(
    pen,
    [
      [-17, -80],
      [-28, -88],
      [-20, -95],
      [-9, -93],
      [-2, -99],
      [9, -94],
      [20, -96],
      [24, -87],
      [15, -79],
    ],
    paper,
  );
  pen.stroke(ink, 1.3);
  shape(
    pen,
    [
      [-19, -71],
      [-18, -83],
      [15, -84],
      [17, -73],
    ],
    paper,
    0.2,
  );
  pen.stroke(ink, 1.3);
  sweeps(
    pen,
    mid,
    [-13, -6, 1, 8].map((x) => [[x, -73], [x - 0.6, -83], [x - 2, -93], 0.9] as const),
  );
}

/** A broad brim seen a little from below, with a crown on it. */
function broadHat(pen: Pen, tones: Tones, straw: boolean): void {
  const { ink, cut } = tones;
  blob(
    pen,
    [
      [-21, -72],
      [-18, -93],
      [-3, -96],
      [12, -91],
      [16, -74],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-40, -63],
      [-27, -74],
      [-2, -79],
      [22, -78],
      [41, -71],
      [22, -71],
      [-4, -71],
      [-24, -66],
    ],
    ink,
  );
  sweeps(pen, cut, [
    [[-34, -66], [-4, -75.4], [34, -72.4], 1],
    [[-20, -79], [-3, -82], [14.6, -79], straw ? 1.8 : 2.4],
  ]);
  if (straw)
    cuts(
      pen,
      cut,
      [-17, -12, -7, -2, 3, 8].flatMap((x) => [
        [x, -86, 6, 0.55, -1.05] as const,
        [x + 1, -92, 5.5, 0.5, 1.1] as const,
      ]),
    );
  else
    sweeps(pen, cut, [
      [[-15, -87], [-8, -93], [2, -93], 0.9],
      [[-14, -84], [-3, -87], [9, -85], 0.6],
    ]);
}

/** A kerchief over the head, knotted under the chin, with a sprig pattern. */
function kerchief(pen: Pen, { ink, cut }: Tones): void {
  blob(
    pen,
    [
      [-28, -44],
      [-27, -68],
      [-18, -83],
      [-2, -89],
      [14, -83],
      [20, -73],
      [8, -75],
      [-4, -68],
      [-6, -52],
      [6, -36],
      [9, -30],
      [-4, -28],
      [-18, -38],
    ],
    ink,
  );
  // The knot and its two short ends.
  dot(pen, 8, -29, 3.6, ink);
  blob(
    pen,
    [
      [6, -30],
      [13, -22],
      [8, -21],
      [7, -16],
      [3, -27],
    ],
    ink,
  );
  sweeps(pen, cut, [[[5.6, -30.6], [8.4, -29], [10.6, -31], 0.6]]);
  sweeps(pen, cut, [
    [[14, -80], [-10, -84], [-23, -64], 1],
    [[-8, -66], [-13, -50], [3, -34], 1],
    [[-21, -62], [-23, -52], [-19, -42], 0.8],
  ]);
  for (const [x, y] of [
    [-2, -81],
    [-13, -74],
    [-19, -66],
    [-12, -62],
    [-20, -52],
    [-13, -46],
    [7, -80],
  ] as const)
    dot(pen, x, y, 1, cut);
}

/** A silk hat that sits on the skull: its curled brim follows the line of the hair, its crown stays in the picture. */
function topHat(pen: Pen, { ink, cut, paper }: Tones): void {
  blob(
    pen,
    [
      [-19, -72],
      [-22, -97],
      [-4, -100],
      [15, -98],
      [13, -74],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-28, -70],
      [-23, -74],
      [-3, -76],
      [17, -77],
      [25, -81],
      [24, -74],
      [16, -71],
      [-3, -69],
      [-22, -67],
    ],
    ink,
  );
  line(
    pen,
    [
      [-19, -77],
      [-3, -79],
      [13, -78.6],
    ],
    paper,
    2.4,
  );
  sweeps(pen, cut, [
    [[-16, -83], [-17, -91], [-18, -96], 1.4],
    [[-10, -82], [-11, -90], [-11, -97], 0.8],
    [[-25, -69.6], [-3, -73], [23, -77], 0.9],
  ]);
}

/** A lady's hat: a wide brim tipped over the brow, and a white ostrich feather curling back from the crown. */
function featheredHat(pen: Pen, { ink, cut, paper }: Tones): void {
  blob(
    pen,
    [
      [-17, -74],
      [-16, -88],
      [-2, -92],
      [11, -88],
      [13, -78],
    ],
    ink,
  );
  blob(
    pen,
    [
      [-31, -70],
      [-10, -78],
      [12, -82],
      [33, -77],
      [31, -73],
      [10, -74],
      [-10, -70],
      [-28, -65],
    ],
    ink,
  );
  line(
    pen,
    [
      [-17, -79],
      [-2, -82],
      [12, -83],
    ],
    paper,
    2,
  );
  blob(
    pen,
    [
      [7, -86],
      [1, -94],
      [-11, -98],
      [-24, -97],
      [-35, -90],
      [-38, -79],
      [-33, -73],
      [-32, -80],
      [-27, -86],
      [-15, -87],
      [-3, -85],
    ],
    paper,
  );
  pen.stroke(ink, 0.9);
  // The quill, and the barbs that hang from it on both sides.
  sweeps(pen, ink, [
    [[6, -87], [-18, -99], [-35, -77], 1],
    [[-3, -92], [-4, -89], [-8, -87], 0.6],
    [[-11, -94], [-13, -90], [-17, -88], 0.6],
    [[-20, -94], [-22, -89], [-26, -87], 0.6],
    [[-28, -90], [-31, -84], [-33, -79], 0.6],
    [[-8, -93], [-12, -97], [-17, -97], 0.6],
    [[-23, -92], [-29, -94], [-33, -89], 0.6],
  ]);
  sweeps(pen, cut, [[[-24, -69], [2, -77], [29, -75.6], 0.9]]);
}

const CUT_FOR_PORTRAIT: Partial<Record<Wardrobe['hat'], (pen: Pen, tones: Tones) => void>> = {
  crest: helmet,
  chef: toque,
  top: topHat,
  plumed: featheredHat,
  wide: (pen, tones) => broadHat(pen, tones, false),
  straw: (pen, tones) => broadHat(pen, tones, true),
  scarf: kerchief,
  helm: knightHelm,
  tricorn: tricornHat,
  mobcap: mobCap,
  hood: hoodBig,
  headcloth: headClothBig,
  steel: steelHelmet,
  kepi: kepiBig,
  bonnet: bonnetBig,
  combat: combatHelmet,
};

/** How far the small figure's hat is grown: across and up. The tall ones are pressed down to stay near the frame. */
const SCALES: Partial<Record<Wardrobe['hat'], readonly [number, number, number]>> = {
  shako: [6, 2.2, -64],
  crown: [6, 3.5, -62],
};
const HATCHED: ReadonlySet<Wardrobe['hat']> = new Set(['felt', 'cap', 'bicorne', 'souwester', 'sailor']);

export function drawBigHat(pen: Pen, { hat }: Wardrobe, tones: Tones): void {
  if (hat === 'none') return;
  const carved = CUT_FOR_PORTRAIT[hat];
  if (carved !== undefined) {
    carved(pen, tones);
    return;
  }
  const [across, high, rim] = SCALES[hat] ?? [6, 4.3, -62];
  pen.save();
  pen.translate(-2.4, rim);
  pen.scale(across, high);
  drawHat(pen, hat, tones);
  pen.restore();
  // Fine cuts that only a large head has room for.
  if (HATCHED.has(hat))
    sweeps(pen, tones.cut, [
      [[-17, -79], [-12, -84], [-4, -86], 0.55],
      [[-13, -77], [-8, -81], [-1, -82.6], 0.45],
      [[4, -85], [10, -83], [13, -78], 0.5],
      [[-19, -74], [-16, -78], [-11, -80], 0.4],
    ]);
  if (hat === 'shako') {
    line(
      pen,
      [
        [-17, -73],
        [14, -74],
      ],
      tones.paper,
      1.2,
    );
    box(pen, -2, -97, 2, 4, tones.paper, 0);
  }
}
