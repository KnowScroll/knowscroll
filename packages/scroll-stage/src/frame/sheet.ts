import { STAGE_WIDTH, THINGS_HEIGHT, type SketchFrame } from '@knowscroll/scroll-model/stage';
import { cuts } from '../pen/marks.js';
import { chance } from '../pen/numbers.js';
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
/** Where the paper under the title of a cover ends, and where the drawing has come out of it whole. */
const TITLE_PAPER = { ends: -THINGS_HEIGHT, whole: -THINGS_HEIGHT + 56 } as const;

/** Lays paper over the top of a drawing while the title of the cover stands there, so that no line runs through a letter. */
export function drawTitlePaper(pen: Pen, { wash }: SheetColours, titled: number, { above }: FrameView): void {
  if (titled === 0) return;
  const { ends, whole } = TITLE_PAPER;
  pen.save();
  pen.fade(titled);
  paintAcross(pen, wash, -above - 2, above + 2 + ends);
  pen.haze(-PAST_EDGE, ends, STAGE_WIDTH + 2 * PAST_EDGE, whole - ends, rgbOf(wash), -1);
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
