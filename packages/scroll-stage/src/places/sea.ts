import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { cuts, type Gouge } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { drawCrests, drawSea, gulls } from './ocean.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawSky } from './sky.js';
import { drawShallows } from './water.js';

const HORIZON = -104;

interface Swell {
  readonly y: number;
  readonly height: number;
  readonly speed: number;
}

/** A long swell rolling in: its back against the water beyond, shaded under the crest and here and there breaking. */
function swell(pen: Pen, { palette, time, pan }: PlaceView, { y, height, speed }: Swell): void {
  const edge = (x: number): number =>
    y +
    Math.sin((x + pan * 0.2) * 0.035 + time * speed + y) * height +
    Math.sin((x + pan * 0.2) * 0.093 - time * speed * 1.7) * height * 0.4;
  pen.beginPath();
  pen.moveTo(0, 6);
  for (let x = 0; x <= STAGE_WIDTH + 8; x += 8) pen.lineTo(x, edge(x));
  pen.lineTo(STAGE_WIDTH + 8, 6);
  pen.fill(palette.water);
  const shade: Gouge[] = [];
  const foam: Gouge[] = [];
  for (let index = 0; index < 17; index += 1) {
    const x = index * 26 + chance(index + y) * 14 - 12;
    const slope = Math.atan2(edge(x + 24) - edge(x), 24);
    shade.push([x, edge(x) + 2.4, 30, height * 0.5, slope]);
    if (chance(index * 3 - y) > 0.55) foam.push([x + 4, edge(x + 4) + 0.4, 17, 1.1, slope]);
    shade.push([x + 9, edge(x + 9) + 9 + (index % 3) * 4, 16, 0.8, slope * 0.5]);
  }
  cuts(pen, palette.waterCut, shade);
  cuts(pen, palette.farCut, foam);
}

/** Open sea: nothing but water to the horizon, and a swell that moves. */
export const sea: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    drawSea(pen, view, HORIZON);
    drawCrests(pen, view, HORIZON);
    // Each nearer swell is deeper and slower than the one beyond it.
    swell(pen, view, { y: -56, height: 2.8, speed: 1.1 });
    swell(pen, view, { y: -28, height: 4.2, speed: 0.8 });
    if (view.light !== 'night') gulls(pen, view, 60);
  },
  front: (pen, view) => drawShallows(pen, view, 2.6),
  ground: 'bare',
};
