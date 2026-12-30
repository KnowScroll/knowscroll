import { useMemo, useState, type ReactNode } from 'react';
import type { ViewProps } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import { useDisplay } from '../../display/display';
import { frameOf, type StoryFrame } from './frame';
import { createMotion, type Motion } from './motion';
import { useStoryEnd, type StoryEndSize } from './story-end';
import type { StoryReaderProps } from './story-reader.types';
import { useClock } from './use-clock';
import { usePageScroll, type PageScroll } from './use-page-scroll';
import { useRoom } from './use-room';
import { useStoryPage, type StoryPage } from './use-story-page';

/** A Scroll laid out for the room it has, and where its reader is. */
export interface OpenStory {
  readonly measure: Pick<ViewProps, 'onLayout'>;
  readonly frame: StoryFrame;
  readonly motion: Motion;
  readonly laid: StoryPage;
  /** What stands under each paragraph, or null. */
  readonly feet: readonly ReactNode[];
  readonly end: StoryEndSize;
  /** The position it was opened at: 0 is the cover. */
  readonly start: number;
  readonly pageScroll: PageScroll;
}

type FeetProps = Pick<StoryReaderProps, 'scroll' | 'stopFooter'>;

/** The cards under the paragraphs, and which paragraphs have one. That set stays the same object while the same ones have one. */
function useFeet({ scroll, stopFooter }: FeetProps) {
  const feet = scroll.paragraphs.map(({ id }) => stopFooter?.(id) ?? null);
  const footedKey = feet.flatMap((under, index) => (under === null ? [] : [index])).join(',');
  const footed = useMemo(() => new Set(footedKey.split(',').filter(Boolean).map(Number)), [footedKey]);
  return { feet, footed };
}

export function useOpenStory(props: StoryReaderProps): OpenStory {
  const { scroll, next, endSlot, insets, paused, initialStopId } = props;
  const { textScale, reducedMotion: still } = useDisplay();
  const { room, measure } = useRoom();
  const frame = useMemo(() => frameOf(room.width, room.height), [room]);
  const [motion] = useState(() => createMotion(story.page.ground.cover * room.height));
  const end = useStoryEnd({ next, endSlot }, frame, insets.bottom);
  const { feet, footed } = useFeet(props);
  const laid = useStoryPage(scroll, frame, textScale, { safeBottom: insets.bottom, peek: end.peek }, footed);
  const [start] = useState(() => scroll.paragraphs.findIndex(({ id }) => id === initialStopId) + 1);
  const pageScroll = usePageScroll(motion, laid, { still, start, footed, endCard: end.card });
  useClock(motion, pageScroll.scroller, !paused && !still);
  return { measure, frame, motion, laid, feet, end, start, pageScroll };
}
