import { box, cuts, type Gouge } from '../../pen/marks.js';
import { chance } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import type { Tones } from '../../pen/tones.js';
import type { Pane } from '../building/lamps.js';
import { type House, terrace } from './plan.js';

const BACK = terrace({ from: -144, to: 146 }, { widths: [20, 34], heights: [58, 116], roofs: 0 }, 77);
const FRONT = terrace({ from: -150, to: 150 }, { widths: [34, 54], heights: [24, 66], roofs: 0 }, 13);

/** A flat roof and what stands on it: a water tank on legs, an aerial or the box of a lift. */
function block(pen: Pen, house: House, tones: Tones): void {
  const { left, width, height, seed } = house;
  const { ink, cut } = tones;
  box(pen, left, -height, width, height + 2, ink, 0.2);
  box(pen, left - 1, -height - 2.4, width + 1.6, 3, ink, 0.15);
  cuts(pen, cut, [[left, -height - 1, width - 1, 0.55]]);
  const at = left + width * (0.25 + chance(seed + 8) * 0.4);
  const roof = Math.floor(chance(seed + 9) * 3);
  if (roof === 0) {
    box(pen, at, -height - 14, 11, 8, ink, 0.2);
    box(pen, at + 1, -height - 7, 1.4, 6, ink, 0);
    box(pen, at + 8.6, -height - 7, 1.4, 6, ink, 0);
  } else if (roof === 1) {
    // An aerial: three short bars, each shorter than the one below, so that it is never taken for a cross.
    box(pen, at + 3.5, -height - 17, 1, 16, ink, 0);
    for (const [up, wide] of [
      [8, 10],
      [12, 7],
      [16, 4],
    ] as const) {
      box(pen, at + 4 - wide / 2, -height - up, wide, 0.9, ink, 0);
    }
  } else box(pen, at, -height - 8, 9, 7, ink, 0.2);
}

/** Glass in bands, or in a grid. */
function panesOf({ left, width, height, seed }: House): Pane[] {
  const banded = chance(seed + 4) > 0.62;
  const across = banded ? 1 : Math.max(2, Math.floor((width - 4) / 8));
  const floors = Math.max(2, Math.floor((height - 8) / 10));
  const pane = banded ? width - 7 : (width - 4) / across - 2.4;
  return Array.from({ length: across * floors }, (_, index): Pane => ({
    x: left + (banded ? 3.5 : 3.2 + (index % across) * ((width - 4) / across)),
    y: -height + 5 + Math.floor(index / across) * 10,
    width: pane,
    height: 5.4,
    plain: true,
  })).filter((_, index) => chance(seed + index * 3 + 1) > 0.12);
}

function doors(pen: Pen, tones: Tones): void {
  const dashes: Gouge[] = FRONT.map(({ left, width }) => [left + 4, -11, width - 8, 1.1]);
  cuts(pen, tones.cut, dashes);
}

export const MODERN = {
  back: {
    walls: (pen: Pen, tones: Tones): void => {
      for (const house of BACK) block(pen, house, tones);
    },
    panes: BACK.flatMap(panesOf),
  },
  front: {
    walls: (pen: Pen, tones: Tones): void => {
      for (const house of FRONT) block(pen, house, tones);
      doors(pen, tones);
    },
    panes: FRONT.flatMap((house) => panesOf(house).filter(({ y }) => y < -14)),
  },
  smoke: (): void => {},
};
