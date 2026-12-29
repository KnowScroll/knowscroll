import { cuts, gouge, line, outline, shape, smoke, type Spot } from '../../pen/marks.js';
import { mix, series } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { WARM } from '../../pen/tones.js';
import type { DrawThing, Look } from '../look.js';
import { erupt, type Mouth } from './eruption.js';
import { cliffBody, cliffLife } from './cliff.js';
import { cliffBreaks, rockSlide, withoutLip } from './crumble.js';
import { hatch, pines } from './rockface.js';

const PEAK: readonly Spot[] = [
  [-149, 2],
  [-114, -31],
  [-95, -37],
  [-70, -79],
  [-55, -76],
  [-27, -124],
  [-16, -126],
  [4, -170],
  [19, -147],
  [31, -152],
  [49, -112],
  [63, -108],
  [87, -65],
  [106, -60],
  [125, -29],
  [149, 2],
];

/** A summit with snow on it, its sunny side closely cut and its shadow side nearly bare. */
function peakBody(pen: Pen, look: Look): void {
  const { ink, cut, mid, paper } = look.tones;
  outline(pen, PEAK, 1.3, 4);
  pen.fill(ink);
  hatch(pen, cut, { from: [-4, -116], to: [-118, -22], rows: 13, length: 30, angle: 2.2, seed: 2 });
  hatch(pen, cut, { from: [2, -100], to: [-46, -10], rows: 9, length: 26, angle: 2.05, seed: 5 });
  hatch(pen, mid, { from: [26, -100], to: [116, -20], rows: 10, length: 24, angle: 1.02, seed: 7 });
  // The snow lies over the top and runs down the gullies in points.
  shape(
    pen,
    [
      [4, -170],
      [19, -147],
      [31, -152],
      [44, -124],
      [33, -130],
      [28, -112],
      [19, -134],
      [11, -106],
      [2, -131],
      [-9, -102],
      [-12, -127],
      [-31, -111],
      [-27, -124],
      [-16, -126],
    ],
    paper,
    0.8,
    8,
  );
  cuts(pen, mid, [
    [6, -164, 30, 1.2, 1.0],
    [10, -154, 22, 1, 1.15],
    [3, -158, 26, 0.9, 1.6],
    [22, -144, 16, 0.8, 1.05],
  ]);
  // The ridge that divides light from shadow.
  line(
    pen,
    [
      [3, -108],
      [15, -76],
      [6, -44],
      [26, 0],
    ],
    cut,
    0.9,
  );
  cuts(pen, cut, [
    [-27, -119, 46, 1.2, 2.06],
    [-69, -76, 40, 1.1, 2.0],
    [63, -105, 36, 0.9, 1.1],
  ]);
}

const CONE: readonly Spot[] = [
  [-149, 2],
  [-104, -26],
  [-66, -64],
  [-40, -108],
  [-31, -138],
  [-20, -131],
  [-9, -136],
  [6, -129],
  [21, -141],
  [33, -131],
  [42, -108],
  [68, -64],
  [106, -26],
  [149, 2],
];

/** A cone with a broken crater, furrowed from the rim to the foot. */
function volcanoBody(pen: Pen, look: Look): void {
  const { ink, cut, mid } = look.tones;
  outline(pen, CONE, 0.9, 12);
  pen.fill(ink);
  // Furrows that fan out from the crater, wider apart the lower they go.
  const next = series(21);
  pen.beginPath();
  for (let index = 0; index < 15; index += 1) {
    const share = index / 14;
    const top: Spot = [mix(-29, 30, share), -130 + next() * 10];
    const foot: Spot = [mix(-118, 118, share), -8 - next() * 14];
    const from = 0.04 + next() * 0.2;
    const x = mix(top[0], foot[0], from);
    const y = mix(top[1], foot[1], from);
    const angle = Math.atan2(foot[1] - y, foot[0] - x);
    gouge(pen, x, y, Math.hypot(foot[0] - x, foot[1] - y) * (0.45 + next() * 0.45), share < 0.55 ? 1.7 : 1, angle);
  }
  pen.fill(mid);
  hatch(pen, cut, { from: [-42, -100], to: [-104, -30], rows: 9, length: 22, angle: 2.25, seed: 3 });
  cuts(pen, cut, [
    [-30, -135, 40, 1, 2.0],
    [-19, -130, 12, 0.8, 0.1],
    [8, -128, 13, 0.8, -0.6],
  ]);
}

interface Kind {
  readonly body: (pen: Pen, look: Look) => void;
  readonly life?: (pen: Pen, look: Look) => void;
  readonly mouth: Mouth;
  /** What it looks like when a part of it comes down, `share` of the way. */
  readonly crumble: (pen: Pen, share: number, look: Look) => void;
}

const KINDS: Readonly<Record<'peak' | 'cliff' | 'volcano', Kind>> = {
  peak: {
    body: peakBody,
    crumble: (pen, share, look) => rockSlide(pen, share, [28, -138], look),
    mouth: {
      at: [6, -163],
      streams: [
        [
          [5, -162],
          [-2, -130],
          [-18, -108],
          [-22, -82],
          [-44, -58],
          [-50, -34],
        ],
        [
          [8, -160],
          [22, -136],
          [38, -108],
          [36, -80],
          [58, -52],
          [62, -20],
        ],
      ],
    },
  },
  cliff: {
    body: cliffBody,
    crumble: cliffBreaks,
    life: cliffLife,
    mouth: {
      at: [24, -146],
      streams: [
        [
          [30, -146],
          [60, -150],
          [82, -149],
          [87, -126],
          [81, -96],
          [86, -68],
          [80, -30],
          [86, -4],
        ],
        [
          [18, -144],
          [-4, -128],
          [-30, -124],
          [-52, -100],
          [-60, -74],
        ],
      ],
    },
  },
  volcano: {
    body: volcanoBody,
    crumble: (pen, share, look) => rockSlide(pen, share, [36, -112], look),
    mouth: {
      at: [0, -133],
      streams: [
        [
          [-8, -134],
          [-20, -112],
          [-18, -88],
          [-36, -64],
          [-42, -40],
          [-62, -18],
        ],
        [
          [14, -134],
          [22, -108],
          [42, -84],
          [44, -60],
          [66, -40],
          [74, -14],
        ],
        [
          [2, -131],
          [6, -104],
          [-2, -80],
          [10, -52],
          [4, -24],
        ],
      ],
    },
  },
};

/** A mountain in three shapes: a snowy peak, a cliff with a sheer face, a volcano. Any of them may erupt or crumble. */
export const mountain: DrawThing = (pen, look) => {
  const name = look.look === 'cliff' || look.look === 'volcano' ? look.look : 'peak';
  const kind = KINDS[name];
  const erupting = look.is('erupting');
  const crumbling = look.is('crumbling');
  // A cliff that has begun to break stands without its lip; the piece is drawn apart, on its way down.
  const broken = name === 'cliff' && crumbling > 0;
  pen.sprite(
    `mountain ${name} ${look.tones.ink} ${broken}`,
    { left: -152, top: -176, width: 304, height: 182 },
    look.detail,
    (sheet) => {
      sheet.save();
      if (broken) withoutLip(sheet);
      kind.body(sheet, look);
      sheet.restore();
      pines(sheet, name === 'cliff' ? [-132, -118, -104, -78] : [-124, -112, -101, 92, 104, 121], look);
    },
  );
  kind.life?.(pen, look);
  kind.crumble(pen, crumbling, look);
  // A sleeping volcano still breathes a little.
  if (name === 'volcano' && erupting < 1) {
    const wisp = { x: 2, y: -132, puffs: 7, size: 4, rise: 38, wind: 20, seed: 4, speed: 0.06 };
    smoke(pen, wisp, look.time, WARM[2], 0.75 * (1 - erupting));
  }
  erupt(pen, kind.mouth, erupting, look);
};
