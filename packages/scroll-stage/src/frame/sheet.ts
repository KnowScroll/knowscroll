import { STAGE_WIDTH, THINGS_HEIGHT, type SketchFrame } from '@knowscroll/scroll-model/stage';
import { cuts } from '../pen/marks.js';
import { chance, clamp, mix } from '../pen/numbers.js';
import { PAST_EDGE, paintAcross } from '../pen/paint-across.js';
import type { Pen, Rgb } from '../pen/pen.js';
import type { FrameView } from './view.js';

export interface SheetColours {
  readonly wash: string;
  readonly cut: string;
  readonly number: string;
}
/** The four backgrounds a cut-open thing can lie on. */
export const SHEETS: Readonly<Record<SketchFrame['sheet'], SheetColours>> = {
  paper: { wash: '#E6D9B8', cut: '#CDBE9A', number: '#A08A56' },
  water: { wash: '#8FA3A8', cut: '#71868C', number: '#33404F' },
  flesh: { wash: '#D9A48C', cut: '#C98F78', number: '#8A4E3F' },
  night: { wash: '#212B39', cut: '#33404F', number: '#B9C2C4' },
};

const rgbOf = (colour: string): Rgb => {
  const part = (at: number): number => Number.parseInt(colour.slice(at, at + 2), 16);
  return [part(1), part(3), part(5)];
};
/**
 * So far under the last words of a cover the drawing has come out of the paper whole. The drawing itself stands lower than that; only what
 * goes on past the upper edge, a wall or a cord, comes out of the paper here.
 */
const COMES_OUT = 12;

/** Below this nobody would know the drawing any more. A title that leaves so little is one in very large letters. */
const LEAST_SIZE = 0.5;
/** The layout counts on a title that ends above the things of a scene. Under a longer one a drawing is this much smaller again. */
export function sizeUnderTitle(titled: number, { titleEnds }: FrameView): number {
  if (titled === 0 || titleEnds === null) return 1;
  const room = (titleEnds - COMES_OUT) / (THINGS_HEIGHT - COMES_OUT);
  return mix(1, clamp(room, LEAST_SIZE, 1), titled);
}

/** Lays the plain paper or wall over the top of a picture while the title of the cover stands there, so that no line runs through a letter. */
export function drawTitlePaper(pen: Pen, colour: string, titled: number, { above, titleEnds }: FrameView): void {
  if (titled === 0 || titleEnds === null) return;
  pen.save();
  pen.fade(titled);
  paintAcross(pen, colour, -above - 2, above + 2 - titleEnds);
  pen.haze(-PAST_EDGE, -titleEnds, STAGE_WIDTH + 2 * PAST_EDGE, COMES_OUT, rgbOf(colour), -1);
  pen.restore();
}

export function drawSheet(pen: Pen, { wash, cut }: SheetColours, { above }: FrameView): void {
  paintAcross(pen, wash, -above - 2, above + 4);
  cuts(
    pen,
    cut,
    Array.from({ length: 70 }, (_, index) => {
      const x = chance(index) * STAGE_WIDTH - 20;
      const y = -above + chance(index + 90) * above;
      return [x, y, 14 + chance(index + 30) * 40, 0.9, (chance(index + 60) - 0.5) * 0.08] as const;
    }),
  );
}
