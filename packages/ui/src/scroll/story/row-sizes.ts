import { story } from '@knowscroll/design-tokens';
import type { ScrollParagraph } from '@knowscroll/scroll-model';
import { textWidth, type StoryFrame } from './frame';
import { bandOf, type PageShape } from './page';
import type { RowKind } from './story';
import { fittingSize, linesOf, sizeAt } from './type-size';

/** The sizes of one paragraph, and about how high it will be. The page is laid with this height until the real one is measured. */
export interface RowSizes {
  readonly words: number;
  /** Who said it, and the words of the picture. */
  readonly by: number;
  readonly height: number;
}

const LAST_LEAST = 20;
const QUOTE_LEAST = 20;
const QUOTE_WIDTH_SHARE = 0.089;
const QUOTE_LEAST_LARGE = 29;
/** A quotation fills at most this share of the height of the page. */
const QUOTE_ROOM = 0.62;
const BY_GAP = 22;

export function rowSizesOf(
  paragraph: ScrollParagraph,
  kind: RowKind,
  frame: StoryFrame,
  shape: PageShape,
  textScale: number,
  isLast: boolean,
): RowSizes {
  const width = textWidth(frame);
  const by = sizeAt('by', textScale);
  const band = bandOf({ kind, shares: false, card: 0 }, shape, isLast);
  if (paragraph.kind === 'quote') {
    const { size, at200 } = story.type.quote;
    const wide = Math.min(size, Math.max(QUOTE_LEAST_LARGE, QUOTE_WIDTH_SHARE * frame.width));
    const most = wide * (sizeAt('quote', textScale) / size);
    const byLines = linesOf(paragraph.by, 'by', by, width);
    const byHeight = BY_GAP + byLines * by * story.type.by.line;
    const room = { width, height: Math.min(QUOTE_ROOM * frame.height, band.to - band.from - byHeight) };
    const words = fittingSize(`“${paragraph.text}”`, 'quote', room, QUOTE_LEAST, Math.min(at200, most));
    const lines = linesOf(paragraph.text, 'quote', words, width);
    return { words, by, height: lines * words * story.type.quote.line + byHeight };
  }
  const type = kind === 'quote' ? 'told' : kind;
  const most = sizeAt(type, textScale);
  const words =
    type === 'last'
      ? fittingSize(
          paragraph.text,
          type,
          { width, height: band.to - band.from },
          LAST_LEAST * (most / story.type.last.size),
          most,
        )
      : most;
  return { words, by, height: linesOf(paragraph.text, type, words, width) * words * story.type[type].line };
}
