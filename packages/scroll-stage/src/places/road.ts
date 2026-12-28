import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { box, line } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { INK } from '../pen/tones.js';
import { drawHills } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';

const POST_GAP = 74;

function fence(pen: Pen, pan: number): void {
  for (let post = Math.floor(pan / POST_GAP) - 1; post * POST_GAP < pan + STAGE_WIDTH + 18; post += 1) {
    const x = post * POST_GAP - pan;
    box(pen, x, -13, 2.4, 15, INK, 0.2);
    // Every fourth rail is missing: it is an old fence.
    if (post % 4 !== 0)
      line(
        pen,
        [
          [x, -10],
          [x + POST_GAP, -10.5],
        ],
        INK,
        0.9,
      );
  }
}

export function birds(pen: Pen, { time, pan }: PlaceView): void {
  for (let bird = 0; bird < 5; bird += 1) {
    const x = ((((bird * 23 + chance(bird) * 30 - time * 9 - pan * 0.05) % 520) + 520) % 520) - 40;
    const y = -206 - bird * 9 + Math.sin(time + bird) * 4;
    const wing = Math.sin(time * 7 + bird * 2) * 2.4;
    line(
      pen,
      [
        [x - 5, y - wing],
        [x, y],
        [x + 5, y - wing],
      ],
      INK,
      1.3,
    );
  }
}

/** An open road between hills, with an old fence. */
export const road: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.stars),
  scenery: (pen, view) => {
    const { palette, pan, light } = view;
    drawHills(pen, { height: 60, swing: 26, colour: palette.far, cut: palette.farCut, seed: 1.3 }, pan * 0.1);
    drawHills(pen, { height: 30, swing: 17, colour: palette.middle, cut: palette.middleCut, seed: 2.2 }, pan * 0.28);
    if (light !== 'night') birds(pen, view);
    fence(pen, pan);
  },
  ground: 'grass',
};
