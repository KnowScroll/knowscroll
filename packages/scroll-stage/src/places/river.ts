import { blob, box, cuts, dot } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { drawHills, STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';
import { drawGlints, drawShallows, drawWater } from './water.js';

/** Where the far bank meets the water. */
const BANK = -46;

/** Willows and poplars in clumps along the far bank. */
function farBank(sheet: Pen, { palette }: PlaceView): void {
  const { middle, middleCut } = palette;
  const next = series(23);
  for (let x = 14; x < STRIP - 30; x += 14 + next() * 34) {
    const tall = next() > 0.82;
    const half = tall ? 6 : 11 + next() * 13;
    const height = tall ? 36 + next() * 20 : 14 + next() * 20;
    blob(
      sheet,
      [
        [x - half, BANK + 2],
        [x - half * 0.95, BANK - height * 0.55],
        [x - half * 0.3, BANK - height],
        [x + half * 0.45, BANK - height * 0.94],
        [x + half, BANK - height * 0.45],
        [x + half * 0.9, BANK + 2],
      ],
      middle,
    );
    // Leaves break the outline, so that a crown is not taken for a haycock.
    for (let tuft = 0; tuft < 7; tuft += 1) {
      const angle = Math.PI * (0.12 + tuft * 0.127);
      dot(sheet, x - Math.cos(angle) * half * 0.9, BANK - Math.sin(angle) * height * 0.92, 2 + next() * 3, middle);
    }
    cuts(sheet, middleCut, [
      [x - half * 0.5, BANK - height * 0.7, half * 0.7, 0.8, -0.5],
      [x, BANK - height * 0.45, half * 0.6, 0.7, -0.4],
    ]);
  }
  box(sheet, 0, BANK - 3, STRIP + 2, 6, middle, 0.8);
}

/** A river: the far bank with its trees, and the water between. */
export const river: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, palette, pan } = view;
    drawHills(pen, { height: 72, swing: 16, colour: palette.far, cut: palette.farCut, seed: 4.1 }, pan * 0.08);
    drawStrip(pen, { key: `river bank ${light}`, top: BANK - 62 }, pan * 0.2, (sheet) => farBank(sheet, view));
    drawWater(pen, view, BANK);
    drawGlints(pen, view, BANK);
  },
  front: (pen, view) => drawShallows(pen, view, 1.3),
  ground: 'bare',
};
