import { box, cuts, dot, shape, smoke, type Gouge } from '../../pen/marks.js';
import { chance, series } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { type Tones, WARM } from '../../pen/tones.js';
import { slates } from '../building/masonry.js';
import { type House, panesOf, terrace } from './plan.js';

const BACK = terrace({ from: -146, to: 148 }, { widths: [24, 40], heights: [46, 68], roofs: 18 }, 3);
const FRONT = terrace({ from: -150, to: 150 }, { widths: [30, 46], heights: [26, 44], roofs: 17 }, 41);

function cottage(pen: Pen, house: House, tones: Tones): void {
  const { left, width, height, roof, gable, seed } = house;
  const next = series(seed);
  box(pen, left + width * (0.16 + next() * 0.55), -height - roof - 8, 6, roof, tones.ink, 0.2);
  box(pen, left, -height, width, height + 2, tones.ink, 0.35);
  if (gable) {
    shape(
      pen,
      [
        [left - 1, -height + 1],
        [left + width / 2, -height - roof - 4],
        [left + width + 1, -height + 1],
      ],
      tones.ink,
      0.4,
      seed,
    );
    cuts(pen, tones.cut, [
      [left + 2, -height - 1.5, Math.hypot(width / 2, roof) - 5, 0.8, Math.atan2(-roof, width / 2)],
    ]);
    dot(pen, left + width / 2, -height - roof * 0.3, 2.4, tones.mid);
  } else {
    slates(
      pen,
      { left: left - 1, right: left + width + 1, eave: -height + 1, ridge: -height - roof, inset: 7 },
      tones,
      seed,
    );
  }
  const boards: Gouge[] = [[left + 0.8, -height + 3, height - 4, 0.6, Math.PI / 2]];
  cuts(pen, tones.mid, boards);
}

/** The church that looks over the roofs: a tower with a spire and a clock. */
function steeple(pen: Pen, tones: Tones): void {
  const { ink, cut, paper } = tones;
  box(pen, 24, -96, 24, 98, ink, 0.35);
  box(pen, 22, -99, 28, 5, ink, 0.2);
  shape(
    pen,
    [
      [25, -97],
      [36, -126],
      [47, -97],
    ],
    ink,
    0.2,
    2,
  );
  box(pen, 35.3, -130, 1.4, 6, ink, 0);
  box(pen, 33.4, -128.4, 5.2, 1.3, ink, 0);
  dot(pen, 36, -82, 6, paper);
  box(pen, 35.6, -86, 1, 4.6, ink, 0);
  box(pen, 36, -82.6, 3.4, 1, ink, 0);
  cuts(pen, cut, [
    [30, -103, 20, 0.7, -1.2],
    [22, -95.4, 28, 0.7],
    [25, -71, 22, 0.6],
  ]);
}

export const OLD = {
  back: {
    walls: (pen: Pen, tones: Tones): void => {
      for (const house of BACK) cottage(pen, house, tones);
      steeple(pen, tones);
    },
    panes: BACK.filter(({ left, width }) => left > 50 || left + width < 24).flatMap((house) =>
      // Glazing bars this far off would read as crosses.
      panesOf(house, { width: 4.6, height: 7 }).map((pane) => ({ ...pane, plain: true })),
    ),
  },
  front: {
    walls: (pen: Pen, tones: Tones): void => {
      for (const house of FRONT) cottage(pen, house, tones);
    },
    panes: FRONT.flatMap((house) => panesOf(house, { width: 6, height: 9 })),
  },
  /** Kitchen fires: thin smoke from a few of the chimneys. */
  smoke: (pen: Pen, time: number): void => {
    for (const house of BACK.filter((_, index) => index % 3 === 1)) {
      const x = house.left + house.width * 0.4;
      const plume = { x, y: -house.height - house.roof - 8, puffs: 4, size: 2.6, rise: 22, wind: 12, seed: house.seed };
      smoke(pen, plume, time + chance(house.seed) * 9, WARM[2], 0.6);
    }
  },
};
