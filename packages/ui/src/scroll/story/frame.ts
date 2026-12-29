import { story } from '@knowscroll/design-tokens';

/** Where the picture and the words stand in the room the reader has. */
export interface StoryFrame {
  readonly width: number;
  readonly height: number;
  /** The picture stands beside the words. */
  readonly beside: boolean;
  readonly picture: {
    readonly width: number;
    /** One unit of the picture, in pixels. */
    readonly unit: number;
    /** Free space at its left when the page is wider than the picture can be. */
    readonly inset: number;
  };
  /** The column of words, with its sides. */
  readonly words: { readonly left: number; readonly width: number };
}

/** The picture needs a page this much higher than it is wide. */
const TALLNESS = 0.75;

export function frameOf(width: number, height: number): StoryFrame {
  const { from, leastWidth, leastShape, low, picture, words, leastWords } = story.wide;
  const beside =
    width >= from ||
    (width >= leastWidth && width > height * leastShape) ||
    (width >= low.leastWidth && height <= low.height);
  const most = height * TALLNESS;
  if (!beside) {
    const drawn = Math.min(width, most);
    const column = Math.min(width, words + story.side.left + story.side.right);
    return {
      width,
      height,
      beside,
      picture: { width, unit: drawn / story.units, inset: (width - drawn) / 2 },
      words: { left: (width - column) / 2, width: column },
    };
  }
  const drawn = Math.min(most, width * picture, width - leastWords);
  const column = Math.min(width - drawn, words + story.side.left + story.side.right);
  return {
    width,
    height,
    beside,
    picture: { width: drawn, unit: drawn / story.units, inset: 0 },
    words: { left: drawn + (width - drawn - column) / 2, width: column },
  };
}

/** The width the words themselves have. */
export const textWidth = ({ words }: Pick<StoryFrame, 'words'>): number =>
  words.width - story.side.left - story.side.right;
