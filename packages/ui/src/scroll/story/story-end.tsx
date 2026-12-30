import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { StoryFrame } from './frame';
import { NextCover, type NextStory } from './next-cover';
import type { EndCard } from './use-end-card';

/** What the screen puts at the end is seen whole with the last words, up to this share of the height of the page. */
const MOST_SLOT = 0.35;

export interface StoryEndSize {
  /** How much of it is seen under the last words. */
  readonly peek: number;
  readonly card: EndCard;
  readonly onCardHeight: (height: number) => void;
}

/** How much room the end of a Scroll takes: the edge of the next cover, a card of the screen itself, or nothing. */
export function useStoryEnd(
  { next, endSlot }: { readonly next: NextStory | undefined; readonly endSlot: ReactNode },
  frame: StoryFrame,
  safeBottom: number,
): StoryEndSize {
  const [height, onCardHeight] = useState(0);
  const cardPeek = Math.min(height, MOST_SLOT * frame.height);
  const edge = story.next.peek + safeBottom;
  const hasCard = endSlot !== undefined && endSlot !== null;
  const peek = next === undefined ? (hasCard ? Math.max(edge, cardPeek) : 0) : edge;
  return { peek, card: { height, below: height - cardPeek }, onCardHeight };
}

/** What comes after the last paragraph. The next cover goes before a card of the screen. */
export function StoryEnd({
  next,
  endSlot,
  size,
  reached,
  frame,
  safeBottom,
  onTouch,
}: {
  readonly next: NextStory | undefined;
  readonly endSlot: ReactNode;
  readonly size: StoryEndSize;
  readonly reached: boolean;
  readonly frame: StoryFrame;
  readonly safeBottom: number;
  /** A finger or a mouse is on the card. */
  readonly onTouch: () => void;
}) {
  if (next !== undefined) return <NextCover next={next} reached={reached} frame={frame} height={size.peek} />;
  if (endSlot === undefined || endSlot === null) return null;
  return (
    <View
      onLayout={({ nativeEvent }) => size.onCardHeight(Math.ceil(nativeEvent.layout.height))}
      onStartShouldSetResponderCapture={() => {
        onTouch();
        return false;
      }}
      style={[styles.card, { minHeight: story.next.peek + safeBottom, paddingBottom: safeBottom }]}
    >
      {endSlot}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { zIndex: 4, backgroundColor: story.colour.ground, paddingHorizontal: story.side.left },
});
