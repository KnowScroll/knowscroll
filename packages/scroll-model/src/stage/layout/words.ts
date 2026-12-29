import type { PlacedWords } from './frame.js';
import { clamp, fitLetters, STAGE_MARGIN, STAGE_WIDTH, USABLE_WIDTH, wordWidth } from './measure.js';

export const LABEL_SIZE = 17;

/** The small sheet of paper that the name of a part stands on: how wide it is, how far it stays from the parts, and from the side. */
export const nameWidth = (text: string): number => wordWidth(text) * LABEL_SIZE + 18;
export const NAME_GAP = 12;
export const NAME_SIDE = 8;

/** The name of something stands on the dark ground under it, where nothing is ever drawn. */
export function groundLabel(text: string, under: number, alpha: number): PlacedWords | null {
  if (alpha <= 0.01) return null;
  const size = fitLetters(text, USABLE_WIDTH, LABEL_SIZE);
  const half = (wordWidth(text) * size) / 2;
  return { text, x: clamp(under, STAGE_MARGIN + half, STAGE_WIDTH - STAGE_MARGIN - half), y: 30, size, alpha };
}

/** A big number stands in the sky, over everything else. */
export function bigNumber(text: string | undefined, alpha: number): PlacedWords | null {
  if (text === undefined || alpha <= 0.01) return null;
  return { text, x: STAGE_WIDTH / 2, y: -268, size: fitLetters(text, 300, 104), alpha };
}

/** One word fades out before the next one fades in: two labels are never seen together. */
export const swap = <Moment, Words>(
  before: Moment,
  after: Moment,
  share: number,
  at: (moment: Moment, alpha: number) => Words | null,
): Words | null =>
  before === after ? at(after, 1) : share < 0.5 ? at(before, 1 - share * 2) : at(after, share * 2 - 1);
