import { useCallback, useMemo, useState } from 'react';
import type { Scroll } from '@knowscroll/scroll-model';
import type { StoryFrame } from './frame';
import { pageOf, type Page, type PageShape } from './page';
import { rowSizesOf, type RowSizes } from './row-sizes';
import { sharesOf, type SharePair } from './shares';
import { rowKindsOf, type RowKind } from './story';

export interface StoryPage {
  readonly page: Page;
  readonly shape: PageShape;
  readonly kinds: readonly RowKind[];
  readonly sizes: readonly RowSizes[];
  readonly shares: ReadonlyMap<number, SharePair>;
  readonly onHeight: MeasureRow;
}

/** The height of the words of a paragraph with the card under them, and the height of the card alone. */
export type MeasureRow = (index: number, part: 'all' | 'card', height: number) => void;

/** The heights as they are set, `all 3` for the fourth paragraph. */
type Heights = ReadonlyMap<string, number>;

/** Lays the page of a Scroll: first from what the words are likely to need, then from the heights they really have. */
export function useStoryPage(
  scroll: Scroll,
  frame: StoryFrame,
  textScale: number,
  { safeBottom, peek }: Pick<PageShape, 'safeBottom' | 'peek'>,
  /** The paragraphs that have a card under them. */
  footed: ReadonlySet<number>,
): StoryPage {
  const kinds = useMemo(() => rowKindsOf(scroll), [scroll]);
  const shares = useMemo(() => sharesOf(scroll), [scroll]);
  const shape = useMemo<PageShape>(
    () => ({ height: frame.height, unit: frame.picture.unit, beside: frame.beside, safeBottom, peek }),
    [frame, safeBottom, peek],
  );
  const sizes = useMemo(
    () =>
      scroll.paragraphs.map((paragraph, index) =>
        rowSizesOf(paragraph, kinds[index] ?? 'told', frame, shape, textScale, index === scroll.paragraphs.length - 1),
      ),
    [scroll, kinds, frame, shape, textScale],
  );
  const [heights, setHeights] = useState<Heights>(new Map());
  const onHeight = useCallback<MeasureRow>((index, part, height) => {
    const key = `${part} ${String(index)}`;
    setHeights((all) => (Math.abs((all.get(key) ?? 0) - height) < 0.5 ? all : new Map(all).set(key, height)));
  }, []);
  const page = useMemo(
    () =>
      pageOf(
        kinds.map((kind, index) => ({
          kind,
          height: heights.get(`all ${String(index)}`) ?? sizes[index]?.height ?? 0,
          card: footed.has(index) ? (heights.get(`card ${String(index)}`) ?? 0) : 0,
          shares: shares.has(index),
        })),
        shape,
      ),
    [kinds, heights, sizes, shares, shape, footed],
  );
  return { page, shape, kinds, sizes, shares, onHeight };
}
