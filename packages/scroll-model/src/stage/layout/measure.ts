/** The picture is always this wide, whatever the screen: the drawing is scaled to fit. */
export const STAGE_WIDTH = 412;
/** Nothing that matters comes closer to the side than this. */
export const STAGE_MARGIN = 18;
export const USABLE_WIDTH = STAGE_WIDTH - 2 * STAGE_MARGIN;

/**
 * How high the picture above the ground is while somebody reads, on a phone of 360 by 692. A cover shows more sky above it and a short
 * phone less, so a layout may use `THINGS_HEIGHT` of it and leaves the rest to the sky, a number and the controls.
 */
export const READING_HEIGHT = 412;
export const THINGS_HEIGHT = 286;
/** Room for things when a big number stands above them. */
export const THINGS_HEIGHT_UNDER_NUMBER = 232;
/** On a cover a picture reaches as high as the things of a scene do, less the edge of the paper that lies under the title. */
const COVER_HEIGHT = THINGS_HEIGHT - 12;
/** How large something that reaches this high above the ground is drawn on a cover, so that all of it stands under the title. */
export const sizeOnCover = (height: number): number => Math.min(1, COVER_HEIGHT / height);
/** The middle of the picture, for things that hang in it. */
export const MIDDLE = -196;

export const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
export const clamp = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));
export const ease = (share: number): number => {
  const inside = clamp(share, 0, 1);
  return inside * inside * (3 - 2 * inside);
};

/**
 * About how wide a word is, as a multiple of its letter size, in the heavy display face. The layout has no fonts to ask, and it must
 * give the same answer on a server and on a phone.
 */
export function wordWidth(words: string): number {
  let width = 0;
  for (const letter of words) {
    if (/[iljI1.,:'’|! ]/u.test(letter)) width += 0.31;
    else if (/[mwMW%@]/u.test(letter)) width += 0.88;
    else if (/[A-Z0-9]/u.test(letter)) width += 0.65;
    else width += 0.55;
  }
  return width;
}

/** The letter size at which `words` fits in `width`, never above `most`. */
export const fitLetters = (words: string, width: number, most: number): number =>
  Math.min(most, width / Math.max(0.3, wordWidth(words)));
