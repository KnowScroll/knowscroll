import { box, cuts, type Gouge } from '../pen/marks.js';
import { chance, series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { roll, STRIP } from './ground.js';
import { drawDaylight, drawWall, drawWindow, type Opening } from './indoor.js';
import type { PlaceArt, PlaceView } from './place.js';
import { drawStrip, LAMPLIGHT, LIT } from './strip.js';

const WINDOWS: readonly Opening[] = [20, 432].map((x) => ({
  x,
  y: -244,
  width: 250,
  height: 156,
  arched: false,
  panes: [4, 1],
}));

/** The towers of the city seen through the glass. */
function city(sheet: Pen, { light, palette }: PlaceView, { x, y, width, height }: Opening): void {
  const next = series(x + 9);
  for (let at = x + 2; at < x + width - 16; at += 17 + next() * 14) {
    const wide = Math.min(13 + next() * 16, x + width - 2 - at);
    const tall = 26 + next() * next() * (height - 50);
    box(sheet, at, y + height - tall, wide, tall, palette.far, 0.1);
    for (let row = y + height - tall + 5; row < y + height - 6; row += 9) {
      for (let pane = at + 3; pane < at + wide - 4; pane += 7) {
        const lit = chance(pane * 3 + row) < LAMPLIGHT[light] * 0.55;
        box(sheet, pane, row, 3, 4, lit ? LIT : palette.farCut, 0);
      }
    }
  }
}

/** A sheet of figures pinned up: bars that climb. */
function chart(sheet: Pen, { palette }: PlaceView, x: number): void {
  box(sheet, x, -214, 92, 70, palette.far, 0.2);
  box(sheet, x + 4, -210, 84, 62, palette.wall, 0.2);
  [16, 24, 20, 34, 46].forEach((tall, at) => box(sheet, x + 12 + at * 15, -154 - tall, 9, tall, palette.middle, 0.2));
  cuts(sheet, palette.middle, [[x + 9, -153.6, 74, 0.8]]);
}

function floor(sheet: Pen, view: PlaceView): void {
  const { far, middle, wallCut } = view.palette;
  for (const opening of WINDOWS) {
    drawWindow(sheet, view, opening);
    sheet.save();
    sheet.beginPath();
    sheet.rect(opening.x, opening.y, opening.width, opening.height);
    sheet.clip();
    city(sheet, view, opening);
    sheet.restore();
    for (let bar = 1; bar < 4; bar += 1)
      box(sheet, opening.x + (opening.width * bar) / 4 - 1.2, opening.y, 2.4, opening.height, middle, 0);
    // A blind, drawn a third of the way down.
    box(sheet, opening.x - 3, opening.y - 3, opening.width + 6, 34, far, 0.1);
    const slats: Gouge[] = Array.from({ length: 4 }, (_, at) => [
      opening.x,
      opening.y + 4 + at * 7,
      opening.width,
      0.8,
    ]);
    cuts(sheet, wallCut, slats);
  }
  chart(sheet, view, 308);
  chart(sheet, view, 718);
  // Low screens between the desks.
  for (let x = 6; x < STRIP - 100; x += 138) {
    box(sheet, x, -56, 118, 46, far, 0.2);
    box(sheet, x, -60, 118, 5, middle, 0.1);
    for (const leg of [x + 6, x + 106]) box(sheet, leg, -12, 6, 14, middle, 0.1);
    cuts(sheet, wallCut, [[x + 39, -14, 38, 0.8, -Math.PI / 2]]);
  }
}

/** Panels of light in the ceiling. */
function ceiling(pen: Pen, { palette, light, above }: PlaceView, left: number): void {
  const y = Math.max(-above + 40, -372);
  box(pen, left, -above - 4, STRIP, above + y + 4, palette.wallCut, 0);
  for (let x = 40; x < STRIP; x += 164) {
    if (left + x < -100 || left + x > 420) continue;
    if (LAMPLIGHT[light] > 0.3) pen.glow(left + x + 40, y, 70, [214, 206, 184], 0.26);
    box(pen, left + x, y - 7, 80, 9, LAMPLIGHT[light] > 0.3 ? LIT : palette.wall, 0);
  }
}

/** An office of today: wide windows on the city, blinds, screens between the desks, lights in the ceiling. */
export const office: PlaceArt = {
  back: drawWall,
  scenery: (pen, view) => {
    const { light, pan } = view;
    drawStrip(pen, { key: `office ${light}`, top: -254 }, pan * 0.5, (sheet) => floor(sheet, view));
    roll(pan * 0.5, (left) => {
      for (const { x, width } of WINDOWS) {
        if (left + x > -320 && left + x < 412) drawDaylight(pen, view, left + x + 30, { y: -82, width: width * 0.4 });
      }
      ceiling(pen, view, left);
    });
  },
  ground: 'bare',
};
