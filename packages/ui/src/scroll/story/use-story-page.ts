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
  readonly onHeight: (index: number, height: number) => void;
}

/** Lays the page of a Scroll: first from what the words are likely to need, then from the heights they really have. */
export function useStoryPage(
  scroll: Scroll,
  frame: StoryFrame,
  textScale: number,
  { safeBottom, peek }: Pick<PageShape, 'safeBottom' | 'peek'>,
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
        rowSizesOf(paragraph, kinds[index] ?? 'told', frame, shape, textScale),
      ),
    [scroll, kinds, frame, shape, textScale],
  );
  const [heights, setHeights] = useState<ReadonlyMap<number, number>>(new Map());
  const onHeight = useCallback((index: number, height: number) => {
    setHeights((all) => (Math.abs((all.get(index) ?? 0) - height) < 0.5 ? all : new Map(all).set(index, height)));
  }, []);
  const page = useMemo(
    () =>
      pageOf(
        kinds.map((kind, index) => ({
          kind,
          height: heights.get(index) ?? sizes[index]?.height ?? 0,
          shares: shares.has(index),
        })),
        shape,
      ),
    [kinds, heights, sizes, shares, shape],
  );
  return { page, shape, kinds, sizes, shares, onHeight };
}
