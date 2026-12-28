import { cuts, shape, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { drawHills, STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { fillRidge, heightAt, type Ridge } from './ridge.js';
import { birds } from './road.js';
import { drawSky } from './sky.js';
import { drawStrip } from './strip.js';

const RANGE: Ridge = [
  [0, 80],
  [44, 118],
  [66, 108],
  [122, 196],
  [156, 148],
  [172, 156],
  [232, 92],
  [296, 150],
  [318, 138],
  [356, 178],
  [424, 96],
  [468, 122],
  [534, 214],
  [578, 154],
  [598, 160],
  [650, 100],
  [712, 162],
  [770, 104],
  [824, 80],
];
const SPUR: Ridge = [
  [0, 46],
  [70, 82],
  [150, 40],
  [250, 74],
  [330, 38],
  [430, 66],
  [520, 34],
  [640, 88],
  [730, 48],
  [824, 46],
];

/** Snow lies on the high summits, and every face that turns from the light is cut with long strokes. */
function peaks(sheet: Pen, { light, palette }: PlaceView): void {
  fillRidge(sheet, RANGE, palette.far);
  const snow = light === 'night' ? '#3E4C5B' : light === 'dusk' ? '#C3BFA8' : '#F4EDDB';
  const next = series(53);
  const strokes: Gouge[] = [];
  RANGE.forEach(([x, height], index) => {
    const [leftX, left] = RANGE[index - 1] ?? [x, height];
    const [rightX, right] = RANGE[index + 1] ?? [x, height];
    if (height < left || height < right) return;
    for (let stroke = 0; stroke < 7; stroke += 1) {
      const share = 0.12 + stroke * 0.1;
      const toX = x + (rightX - x) * share;
      strokes.push([toX, -heightAt(RANGE, toX) + 3, 14 + next() * 34, 1, Math.PI * (0.55 + next() * 0.08)]);
    }
    if (height < 140) return;
    const depth = (height - 110) * 0.55;
    const down = (toX: number, toHeight: number): readonly [number, number] => {
      const share = Math.min(1, depth / Math.max(1, height - toHeight));
      return [x + (toX - x) * share, -(height + (toHeight - height) * share)];
    };
    const [westX, westY] = down(leftX, left);
    const [eastX, eastY] = down(rightX, right);
    shape(
      sheet,
      [
        [x, -height - 0.5],
        [eastX, eastY],
        [x + (eastX - x) * 0.55, eastY - 9],
        [x + (eastX - x) * 0.2, eastY + 6],
        [x - (x - westX) * 0.3, westY - 8],
        [x - (x - westX) * 0.65, westY + 5],
        [westX, westY],
      ],
      snow,
      0.8,
      index,
    );
  });
  cuts(sheet, palette.farCut, strokes);
}

/** A nearer spur with firs on its back. */
function spur(sheet: Pen, { palette }: PlaceView): void {
  fillRidge(sheet, SPUR, palette.middle);
  const next = series(38);
  for (let x = 14; x < STRIP - 14; x += 6 + next() * 20) {
    const size = 8 + next() * 12;
    const foot = -heightAt(SPUR, x) + 3;
    shape(
      sheet,
      [
        [x - size * 0.34, foot],
        [x, foot - size],
        [x + size * 0.34, foot],
      ],
      palette.middle,
      0.7,
      Math.round(x),
    );
  }
  const strokes: Gouge[] = [];
  for (let at = 0; at < 90; at += 1) {
    const x = next() * (STRIP - 30);
    strokes.push([x, -heightAt(SPUR, x) + 6 + next() * 30, 8 + next() * 20, 0.7, 0.2]);
  }
  cuts(sheet, palette.middleCut, strokes);
}

/** High country: a snowy range, a wooded spur and the green foot of it all. */
export const mountains: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, palette, pan } = view;
    drawStrip(pen, { key: `mountains range ${light}`, top: -218 }, pan * 0.05, (sheet) => peaks(sheet, view));
    drawStrip(pen, { key: `mountains spur ${light}`, top: -104 }, pan * 0.16, (sheet) => spur(sheet, view));
    drawHills(pen, { height: 18, swing: 9, colour: palette.far, cut: palette.farCut, seed: 5.2 }, pan * 0.4);
    if (light !== 'night') birds(pen, view);
  },
  ground: 'grass',
};
