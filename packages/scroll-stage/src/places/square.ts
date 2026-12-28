import { box, cuts, shape, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { PlaceArt, PlaceView } from './place.js';
import { birds } from './road.js';
import { drawSky } from './sky.js';
import { drawStrip, LAMPLIGHT, LIT } from './strip.js';

interface Palace {
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly crown: 'pediment' | 'dome' | 'balusters';
}

const PALACES: readonly Palace[] = [
  { left: 16, width: 156, height: 92, crown: 'pediment' },
  { left: 196, width: 92, height: 74, crown: 'balusters' },
  { left: 326, width: 146, height: 88, crown: 'dome' },
  { left: 502, width: 108, height: 100, crown: 'balusters' },
  { left: 646, width: 150, height: 82, crown: 'pediment' },
];

function crownOf(sheet: Pen, { left, width, height, crown }: Palace, colour: string, cut: string): void {
  const middle = left + width / 2;
  if (crown === 'pediment') {
    shape(
      sheet,
      [
        [left + width * 0.18, -height + 1],
        [middle, -height - 24],
        [left + width * 0.82, -height + 1],
      ],
      colour,
      0.2,
    );
    cuts(sheet, cut, [[left + width * 0.2, -height - 1.5, width * 0.6, 0.8]]);
    return;
  }
  if (crown === 'dome') {
    box(sheet, middle - 24, -height - 18, 48, 20, colour, 0.2);
    sheet.beginPath();
    sheet.ellipse(middle, -height - 17, 26, 29, 0, Math.PI, Math.PI * 2);
    sheet.fill(colour);
    box(sheet, middle - 2, -height - 56, 4, 12, colour, 0);
    cuts(
      sheet,
      cut,
      Array.from({ length: 6 }, (_, at): Gouge => [middle - 20 + at * 8, -height - 14, 11, 1, Math.PI / 2]),
    );
    return;
  }
  for (let x = left + 3; x < left + width - 3; x += 7) box(sheet, x, -height - 8, 3, 8, colour, 0);
  box(sheet, left, -height - 11, width, 3.4, colour, 0.1);
}

/** The great houses round the square, with their rows of tall windows. */
function fronts(sheet: Pen, { light, palette }: PlaceView): void {
  const { far, farCut } = palette;
  const next = series(44);
  for (const palace of PALACES) {
    const { left, width, height } = palace;
    box(sheet, left, -height, width, height + 4, far, 0.3);
    box(sheet, left - 3, -height - 1, width + 6, 4, far, 0.1);
    crownOf(sheet, palace, far, farCut);
    cuts(sheet, farCut, [[left - 2, -height + 4, width + 4, 0.8]]);
    for (let x = left + 8; x < left + width - 8; x += 15) {
      for (const y of [-height + 12, -height + 34]) {
        box(sheet, x, y, 5.4, 13, next() < LAMPLIGHT[light] * 0.5 ? LIT : farCut, 0.1);
      }
    }
  }
}

/** A low arcade along the side of the square. */
function arcade(sheet: Pen, { palette }: PlaceView): void {
  const { middle, middleCut, near } = palette;
  for (const [from, bays] of [
    [28, 7],
    [462, 8],
  ] as const) {
    const width = bays * 36 + 8;
    box(sheet, from, -56, width, 60, middle, 0.3);
    box(sheet, from - 4, -61, width + 8, 6, middle, 0.2);
    cuts(sheet, middleCut, [[from - 3, -55, width + 6, 0.8]]);
    for (let bay = 0; bay < bays; bay += 1) {
      const x = from + 8 + bay * 36;
      sheet.save();
      sheet.fade(0.4);
      sheet.beginPath();
      sheet.moveTo(x, 0);
      sheet.lineTo(x, -28);
      sheet.arc(x + 14, -28, 14, Math.PI, Math.PI * 2);
      sheet.lineTo(x + 28, 0);
      sheet.fill(near);
      sheet.restore();
      cuts(sheet, middleCut, [[x + 14, -46, 6, 1.4, -Math.PI / 2]]);
    }
  }
}

/** Great flagstones running away from the reader. */
function paving(sheet: Pen, { palette }: PlaceView): void {
  const { far, middle } = palette;
  box(sheet, 0, -15, STRIP + 2, 20, far, 0.2);
  const joints: Gouge[] = [];
  for (let x = 10; x < STRIP - 10; x += 26) {
    const towards = (Math.floor(x / (STRIP / 2)) + 0.5) * (STRIP / 2);
    const angle = Math.atan2(-40, towards - x);
    joints.push([x, 0, Math.min(30, 15 / -Math.sin(angle)), 0.8, angle]);
  }
  joints.push([4, -5, STRIP - 8, 0.8], [4, -11, STRIP - 8, 0.6]);
  cuts(sheet, middle, joints);
}

/** A wide square: great houses, arcades and flagstones, and room in the middle of it all. */
export const square: PlaceArt = {
  back: (pen, { light, palette }) => drawSky(pen, light, palette.sky, palette.disc),
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `square fronts ${light}`, top: -152 }, pan * 0.12, (sheet) => fronts(sheet, view));
    drawStrip(pen, { key: `square arcade ${light}`, top: -66 }, pan * 0.3, (sheet) => arcade(sheet, view));
    drawStrip(pen, { key: `square paving ${light}`, top: -20 }, pan * 0.55, (sheet) => paving(sheet, view));
    if (light !== 'night') birds(pen, view);
  },
  ground: 'bare',
};
