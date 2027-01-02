import { STAGE_WIDTH, type Light } from '@knowscroll/scroll-model/stage';
import { blob, cuts, dot, ring, shape, type Gouge } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import type { Bands } from './palette.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawBands } from './sky.js';
import { drawStrip } from './strip.js';

/** The water from the bright surface down to the dark, and what grows and lies on the bed. */
const SEA: Readonly<Record<Light, { water: Bands; bed: string; weed: string; shine: string }>> = {
  dawn: {
    water: [
      [9999, '#A9BCB4'],
      [330, '#8FA8A4'],
      [240, '#76928F'],
      [140, '#627E7E'],
      [60, '#516C6E'],
    ],
    bed: '#3E5355',
    weed: '#48605F',
    shine: '#E9EEDC',
  },
  day: {
    water: [
      [9999, '#BFD0C6'],
      [330, '#A2BAB3'],
      [240, '#88A4A0'],
      [140, '#70908F'],
      [60, '#5C7C7E'],
    ],
    bed: '#465D5F',
    weed: '#54706F',
    shine: '#F6F8E8',
  },
  dusk: {
    water: [
      [9999, '#6F8486'],
      [330, '#586F74'],
      [240, '#465C63'],
      [140, '#374B53'],
      [60, '#2B3D44'],
    ],
    bed: '#1F2D33',
    weed: '#263740',
    shine: '#B9C3B6',
  },
  night: {
    water: [
      [9999, '#2C4049'],
      [330, '#243741'],
      [240, '#1D2F39'],
      [140, '#182831'],
      [60, '#14222A'],
    ],
    bed: '#0E181E',
    weed: '#112027',
    shine: '#5D7278',
  },
};

/** Light falling from the surface, and the surface itself moving. */
function surface(pen: Pen, { light, time, pan, above }: PlaceView): void {
  const { shine } = SEA[light];
  pen.save();
  pen.fade(0.16);
  for (let at = 0; at < 4; at += 1) {
    const x = ((((at * 132 + Math.sin(time * 0.4 + at) * 24 - pan * 0.1) % 540) + 540) % 540) - 40;
    const wide = 18 + chance(at) * 30;
    shape(
      pen,
      [
        [x, -above - 4],
        [x + wide, -above - 4],
        [x - 80 + wide * 2.2, 0],
        [x - 124, 0],
      ],
      shine,
      0,
    );
  }
  pen.restore();
  const ripples: Gouge[] = [];
  for (let at = 0; at < 40; at += 1) {
    const x = ((((chance(at) * 520 + time * (6 + (at % 5)) - pan * 0.2) % 520) + 520) % 520) - 60;
    const y = -above + 6 + chance(at + 40) * 34;
    ripples.push([x, y + Math.sin(time + at) * 2, 14 + chance(at + 80) * 40, 1 + chance(at + 3)]);
  }
  cuts(pen, shine, ripples);
}

function bed(sheet: Pen, { light }: PlaceView): void {
  const { bed: ground, weed } = SEA[light];
  const next = series(88);
  for (let x = 30; x < STRIP - 30; x += 44 + next() * 90) {
    const stems = 2 + Math.floor(next() * 3);
    for (let stem = 0; stem < stems; stem += 1) {
      const root = x + stem * 7;
      const height = 34 + next() * 70;
      const bend = (next() - 0.5) * 24;
      blob(
        sheet,
        [
          [root - 3, 2],
          [root + bend * 0.6 - 4, -height * 0.45],
          [root - bend * 0.3 - 2, -height * 0.75],
          [root + bend, -height],
          [root - bend * 0.3 + 3, -height * 0.7],
          [root + bend * 0.6 + 4, -height * 0.4],
          [root + 3, 2],
        ],
        weed,
      );
    }
  }
  for (let x = 20; x < STRIP - 20; x += 26 + next() * 40) {
    const size = 9 + next() * 22;
    blob(
      sheet,
      [
        [x - size, 4],
        [x - size * 0.6, -size * 0.6],
        [x + size * 0.3, -size * 0.75],
        [x + size, 4],
      ],
      ground,
    );
  }
}

/** Strings of bubbles going up at the sides. */
function bubbles(pen: Pen, { light, time, pan, above }: PlaceView): void {
  const { shine } = SEA[light];
  roll(pan * 0.3, (left) => {
    for (const at of [34, 372, 540, 750]) {
      if (left + at < -20 || left + at > STAGE_WIDTH + 20) continue;
      for (let bubble = 0; bubble < 7; bubble += 1) {
        const rise = (time * (0.07 + chance(bubble) * 0.03) + bubble / 7 + at * 0.01) % 1;
        const x = left + at + Math.sin(rise * 14 + bubble) * 6;
        const size = 1.6 + chance(bubble + at) * 3;
        ring(pen, x, -20 - rise * (above - 40), size, 0.9, shine);
        dot(pen, x - size * 0.35, -20 - rise * (above - 40) - size * 0.35, size * 0.24, shine);
      }
    }
  });
}

/** Under water: the surface bright overhead, weed and rock below, bubbles going up. */
export const underwater: PlaceArt = {
  back: (pen, view) => {
    drawBands(pen, `underwater ${view.light}`, SEA[view.light].water);
    surface(pen, view);
  },
  scenery: (pen, view) => {
    drawStrip(pen, { key: `underwater bed ${view.light}`, top: -116 }, view.pan * 0.35, (sheet) => bed(sheet, view));
    bubbles(pen, view);
  },
  ground: 'none',
};
