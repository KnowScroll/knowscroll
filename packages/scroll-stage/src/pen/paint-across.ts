import { STAGE_WIDTH } from '@knowscroll/scroll-model/stage';
import type { Pen } from './pen.js';

/** On most screens the picture is not a whole number of pixels wide. A background that ends at its edge leaves a dark hair there. */
export const PAST_EDGE = 2;

/** Paints the picture from side to side with one colour, and a little past both sides. */
export function paintAcross(pen: Pen, colour: string, top: number, height: number): void {
  pen.beginPath();
  pen.rect(-PAST_EDGE, top, STAGE_WIDTH + 2 * PAST_EDGE, height);
  pen.fill(colour);
}
