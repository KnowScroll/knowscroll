import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { box, cuts, dot, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import { drawCrests, drawSea, gulls, headland } from './ocean.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';

const HORIZON = -82;
const SHORE = -30;
const SAND = { dawn: '#C9BD98', day: '#EADBB2', dusk: '#968C70', night: '#2E3943' } as const;

/** The foam of the last wave, running up the sand and drawing back. */
function surf(pen: Pen, { palette, time, pan }: PlaceView): void {
  for (const [lift, speed, width] of [
    [0, 1.1, 3.6],
    [-9, 0.8, 1.8],
  ] as const) {
    const edge = (x: number): number =>
      SHORE + lift + Math.sin((x + pan * 0.3) * 0.031 + lift) * 3 + Math.sin(time * speed + lift) * 2.6;
    pen.beginPath();
    pen.moveTo(-4, edge(-4));
    for (let x = 8; x <= STAGE_WIDTH + 8; x += 12) pen.lineTo(x, edge(x));
    pen.stroke(palette.farCut, width);
    const flecks: Gouge[] = [];
    for (let fleck = 0; fleck < 26; fleck += 1) {
      const x = ((((fleck * 19 - pan * 0.3) % 470) + 470) % 470) - 20;
      flecks.push([x, edge(x) + 3 + (fleck % 3) * 1.6, 5 + (fleck % 4) * 3, width * 0.24]);
    }
    cuts(pen, palette.farCut, flecks);
  }
}

/** Wet sand, ripples, pebbles and shells. */
function strand(sheet: Pen, { light, palette }: PlaceView): void {
  const next = series(55);
  box(sheet, 0, SHORE + 2, STRIP + 2, -SHORE + 4, SAND[light], 0.7);
  const ripples: Gouge[] = [];
  for (let at = 0; at < 130; at += 1)
    ripples.push([next() * (STRIP - 30), SHORE + 7 + next() * 21, 6 + next() * 22, 0.7]);
  cuts(sheet, palette.middleCut === SAND[light] ? palette.middle : palette.far, ripples);
  for (let heap = 0; heap < 9; heap += 1) {
    const x = 20 + next() * (STRIP - 60);
    for (let stone = 0; stone < 4; stone += 1) {
      dot(sheet, x + stone * 3 + next() * 9, -2 - next() * 4, 0.8 + next() * 1.6, palette.middle);
    }
  }
}

/** A beach: the sea, the surf running up it, and a long strip of sand. */
export const beach: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawSea(pen, view, HORIZON);
    drawCrests(pen, view, HORIZON);
    roll(pan * 0.05, (left) => headland(pen, view, { x: left - 16, width: 112, height: 46, foot: HORIZON + 6 }));
    drawStrip(pen, { key: `beach strand ${light}`, top: SHORE - 6 }, pan * 0.45, (sheet) => strand(sheet, view));
    surf(pen, view);
    if (light !== 'night') gulls(pen, view, 190);
  },
  ground: 'bare',
};
