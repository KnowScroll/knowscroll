import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import { box, cuts, dot, type Gouge } from '../pen/marks.js';
import { series } from '../pen/numbers.js';
import type { Pen } from '../pen/pen.js';
import { STRIP } from './ground.js';
import type { PlaceView } from './place.js';
import { LAMPLIGHT } from './strip.js';

/** A wall from the floor to the top of the picture, however tall that is. */
export function drawWall(pen: Pen, { palette, above }: PlaceView): void {
  pen.beginPath();
  pen.rect(0, -above - 4, STAGE_WIDTH, above + 8);
  pen.fill(palette.wall);
}

export interface Opening {
  readonly x: number;
  /** The top of the opening above the floor, a negative number. */
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly arched: boolean;
  /** How many panes across and down. */
  readonly panes: readonly [number, number];
}

const outline = (sheet: Pen, { x, y, width, height, arched }: Opening, grow: number): void => {
  sheet.beginPath();
  sheet.moveTo(x - grow, y + height + grow);
  if (arched) {
    sheet.lineTo(x - grow, y + width / 2);
    sheet.arc(x + width / 2, y + width / 2, width / 2 + grow, Math.PI, Math.PI * 2);
  } else {
    sheet.lineTo(x - grow, y - grow);
    sheet.lineTo(x + width + grow, y - grow);
  }
  sheet.lineTo(x + width + grow, y + height + grow);
  sheet.closePath();
};

/** A window: the sky of this hour behind its bars, a sill below. */
export function drawWindow(sheet: Pen, { light, palette }: PlaceView, opening: Opening): void {
  const { x, y, width, height, panes } = opening;
  const top = palette.sky[1]?.[1] ?? palette.water;
  const low = palette.sky.at(-1)?.[1] ?? top;
  outline(sheet, opening, 5);
  sheet.fill(palette.middle);
  outline(sheet, opening, 0);
  sheet.fill(top);
  sheet.save();
  outline(sheet, opening, 0);
  sheet.clip();
  sheet.beginPath();
  sheet.rect(x, y + height * 0.58, width, height * 0.42);
  sheet.fill(low);
  if (light === 'night') {
    const next = series(Math.round(x));
    for (let star = 0; star < 7; star += 1) dot(sheet, x + next() * width, y + next() * height * 0.7, 0.8, '#CBD3D6');
  }
  sheet.restore();
  const [across, down] = panes;
  for (let bar = 1; bar < across; bar += 1)
    box(sheet, x + (width * bar) / across - 1.2, y, 2.4, height, palette.middle, 0);
  for (let bar = 1; bar < down; bar += 1) box(sheet, x, y + (height * bar) / down - 1.2, width, 2.4, palette.middle, 0);
  box(sheet, x - 10, y + height + 3, width + 20, 7, palette.middle, 0.2);
  cuts(sheet, palette.wall, [[x - 9, y + height + 4.6, width + 18, 0.9]]);
}

/** Daylight falling from a window across the wall below it. */
export function drawDaylight(
  pen: Pen,
  { light }: PlaceView,
  x: number,
  { y, width }: { y: number; width: number },
): void {
  if (light !== 'day' && light !== 'dawn') return;
  pen.save();
  pen.fade(light === 'day' ? 0.28 : 0.16);
  pen.beginPath();
  pen.moveTo(x, y);
  pen.lineTo(x + width, y);
  pen.lineTo(x + width + 74, 0);
  pen.lineTo(x + 40, 0);
  pen.fill('#FDF6E3');
  pen.restore();
}

/** The light a lamp throws on the wall when it is dark. */
export function drawLampGlow(pen: Pen, { light, time }: PlaceView, x: number, y: number): void {
  const strength = LAMPLIGHT[light];
  if (strength < 0.3) return;
  pen.glow(x, y, 120, [214, 196, 160], strength * 0.34 + Math.sin(time * 2.3 + x) * 0.008);
}

/** The board along the foot of a wall. */
export function drawSkirting(sheet: Pen, { palette }: PlaceView, height: number): void {
  box(sheet, 0, -height, STRIP + 2, height + 4, palette.far, 0.2);
  cuts(sheet, palette.wallCut, [
    [2, -height + 1.6, STRIP - 4, 1],
    [2, -height * 0.45, STRIP - 4, 0.6],
  ]);
}

/** Courses of brick showing faintly through the limewash. */
export function drawBrickwork(sheet: Pen, { palette }: PlaceView, { top, seed }: { top: number; seed: number }): void {
  const next = series(seed);
  const marks: Gouge[] = [];
  for (let course = 0; course * 9 < -top; course += 1) {
    for (let x = (course % 2) * 12 + 4; x < STRIP - 24; x += 24) {
      if (next() < 0.55) marks.push([x, -4 - course * 9, 14 + next() * 5, 0.8]);
    }
  }
  cuts(sheet, palette.wallCut, marks);
}
