import { useCallback, useRef } from 'react';
import { isAtEnd } from './page';
import type { StoryPage } from './use-story-page';

/** The card a screen puts under the last words: how high it is, and how much of it lies below the screen when those words are read. */
export interface EndCard {
  readonly height: number;
  readonly below: number;
}

export interface EndCardWatch {
  /** Where the page goes for the new words of the card, or null when there are none for this reader. */
  readonly answer: (top: number, wasAtEnd: boolean) => number | null;
  /** A finger or a mouse is on the card. */
  readonly touch: () => void;
}

/**
 * When the reader has pressed something in the card at the end, it says something else and gets another height. What it says now is brought
 * to them, down to its last button.
 */
export function useEndCard(
  { height, below }: EndCard,
  { page, shape }: Pick<StoryPage, 'page' | 'shape'>,
): EndCardWatch {
  const seen = useRef(0);
  const touched = useRef(false);
  const answer = useCallback(
    (top: number, wasAtEnd: boolean): number | null => {
      // When it got shorter the browser has moved the page up already, so they are at the end of the page as it was, or as it is now.
      const atEnd = wasAtEnd || isAtEnd(page, top);
      // A thumb rarely stops at the very end: a card they have touched is theirs as soon as some of it is on the screen.
      const inCard = touched.current && top + shape.height > page.end;
      const isNew = seen.current > 0 && height !== seen.current;
      seen.current = height;
      return isNew && (atEnd || inCard) ? (page.rows.at(-1)?.leave ?? 0) + below : null;
    },
    [page, shape, height, below],
  );
  const touch = useCallback(() => {
    touched.current = true;
  }, []);
  return { answer, touch };
}
