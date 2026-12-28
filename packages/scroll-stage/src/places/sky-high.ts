import { dot } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { birds } from './road.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';

/** Where the cloud tops catch the light. */
const SHINE = { dawn: '#F4E8CC', day: '#FFFBF0', dusk: '#A9A58F', night: '#394856' } as const;

interface Bank {
  readonly height: number;
  readonly seed: number;
  readonly colour: string;
  readonly shine: string;
}

/** A floor of cloud seen from above: heaps of round tops, lit along their upper edge. */
function deck(sheet: Pen, { height, seed, colour, shine }: Bank): void {
  const next = series(seed);
  const heaps: (readonly [number, number, number])[] = [];
  for (let x = 30; x < STRIP - 30; x += 14 + next() * 30) {
    const radius = 12 + next() * 24;
    heaps.push([x, -height + radius * (0.3 + next() * 0.8), radius]);
  }
  for (const [x, y, radius] of heaps) dot(sheet, x, y - 2, radius, shine);
  for (const [x, y, radius] of heaps) dot(sheet, x + 2, y + 1.5, radius, colour);
  sheet.beginPath();
  sheet.rect(0, -height + 16, STRIP + 2, height);
  sheet.fill(colour);
}

/** A small cloud on its own, high up and drifting. */
function wisp(pen: Pen, x: number, y: number, { colour, shine }: { colour: string; shine: string }): void {
  for (const [paint, lift] of [
    [shine, -1.6],
    [colour, 1],
  ] as const) {
    for (const [at, radius] of [
      [-22, 8],
      [-8, 14],
      [10, 11],
      [24, 7],
    ] as const) {
      dot(pen, x + at, y - radius * 0.5 + lift, radius, paint);
    }
    pen.beginPath();
    pen.rect(x - 30, y - 4 + lift, 60, 8);
    pen.fill(paint);
  }
}

function drifting(pen: Pen, { light, palette, time, pan, above }: PlaceView): void {
  for (const [at, down, speed] of [
    [60, 40, 3.2],
    [300, 96, 2.1],
  ] as const) {
    const x = ((((at + time * speed - pan * 0.12) % 520) + 520) % 520) - 50;
    wisp(pen, x, -above + down, { colour: palette.cloud, shine: SHINE[light] });
  }
}

/** High in the sky: the clouds are below, and nothing is overhead but more sky. */
export const skyHigh: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, palette, pan, time } = view;
    drifting(pen, view);
    const shine = SHINE[light];
    drawStrip(pen, { key: `sky far deck ${light}`, top: -124 }, pan * 0.1 + time * 2, (sheet) =>
      deck(sheet, { height: 76, seed: 27, colour: palette.far, shine }),
    );
    drawStrip(pen, { key: `sky near deck ${light}`, top: -86 }, pan * 0.3 + time * 5, (sheet) =>
      deck(sheet, { height: 40, seed: 63, colour: palette.cloud, shine }),
    );
    if (light !== 'night') roll(pan * 0.2, () => birds(pen, view));
  },
  ground: 'none',
};
