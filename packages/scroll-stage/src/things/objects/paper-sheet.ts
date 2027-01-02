import { line, shape, type Spot } from '../../pen/marks.js';
import { clamp } from '../../pen/numbers.js';
import type { Pen } from '../../pen/pen.js';
import { INK, PAPER, YELLOW } from '../../pen/tones.js';
import { faded } from '../kit.js';
import type { Look } from '../look.js';

export interface Sheet {
  /** The paper itself: yellow when it is the thread. */
  readonly skin: string;
  /** How far it has been written on, 0 to 1. */
  readonly written: number;
  readonly sign: string;
}

export const sheetOf = (look: Look): Sheet => ({
  skin: look.thread ? YELLOW : PAPER,
  written: clamp(look.is('written') + look.is('torn')),
  sign: look.sign,
});

export function cutOut(pen: Pen, spots: readonly Spot[], colour: string, edge = 1.4): void {
  shape(pen, spots, colour, 0.3);
  line(pen, [...spots, spots[0]!], INK, edge);
}

/** Draws each line only once the writing has come that far. */
export function inTurn(pen: Pen, written: number, strokes: readonly (() => void)[]): void {
  strokes.forEach((stroke, index) => faded(pen, written * (strokes.length + 1) - index - 0.6, stroke));
}
