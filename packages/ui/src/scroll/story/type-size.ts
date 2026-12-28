import { story, type StoryTypeName } from '@knowscroll/design-tokens';
import { clamp, mix } from './numbers';

/**
 * How large words are set. The widths are estimates, so that a page has its sizes before anything is drawn; they are a little
 * generous, and the browser check measures the real ones.
 */

/** How wide a letter is in em, in the heavy display face. The text face is narrower. */
const LETTER_WIDTHS: readonly (readonly [RegExp, number])[] = [
  [/[ilI.,:;'’!|]/u, 0.31],
  [/[ftjr()\-“” ]/u, 0.42],
  [/[mwMW—]/u, 0.9],
  [/[A-Z0-9]/u, 0.68],
];
const OTHER_LETTER = 0.58;
const TEXT_FACE = 0.88;

export function widthOf(text: string, type: StoryTypeName, size: number): number {
  const { font, tracking } = story.type[type];
  let width = 0;
  for (const letter of text) {
    const known = LETTER_WIDTHS.find(([letters]) => letters.test(letter))?.[1] ?? OTHER_LETTER;
    width += known * (font === 'text' ? TEXT_FACE : 1) + tracking;
  }
  return width * size;
}

/** How many lines the text takes. A no-break space holds two words together. */
export function linesOf(text: string, type: StoryTypeName, size: number, width: number): number {
  const space = widthOf(' ', type, size);
  let lines = 1;
  let used = 0;
  for (const word of text.split(' ')) {
    const long = widthOf(word, type, size);
    if (used > 0 && used + space + long > width) {
      lines += 1;
      used = long;
    } else used += (used > 0 ? space : 0) + long;
    // A word wider than the line is broken.
    while (used > width) {
      lines += 1;
      used -= width;
    }
  }
  return lines;
}

/** The size of a kind of text at the text size the person has set, 1 to 2. */
export const sizeAt = (type: StoryTypeName, textScale: number): number =>
  mix(story.type[type].size, story.type[type].at200, clamp(textScale - 1));

export interface Room {
  readonly width: number;
  readonly height: number;
}

/** The largest size, between `least` and `most`, at which no word is broken and the text fits its room. */
export function fittingSize(text: string, type: StoryTypeName, room: Room, least: number, most: number): number {
  const { line } = story.type[type];
  for (let size = Math.floor(most); size > least; size -= 1) {
    const whole = text.split(' ').every((word) => widthOf(word, type, size) <= room.width);
    if (whole && linesOf(text, type, size, room.width) * size * line <= room.height) return size;
  }
  return least;
}

/** Holds the last two words of a title together, so that no word stands alone on its last line. */
export function holdLastWords(title: string, type: StoryTypeName, width: number, least: number): string {
  const cut = title.lastIndexOf(' ');
  if (cut < 0) return title;
  const lastTwo = title.slice(title.lastIndexOf(' ', cut - 1) + 1).replace(' ', '\u00A0');
  return widthOf(lastTwo, type, least) <= width ? `${title.slice(0, cut)}\u00A0${title.slice(cut + 1)}` : title;
}
