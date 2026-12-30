import { useCallback, useMemo, useState, useSyncExternalStore, type RefObject } from 'react';
import {
  Animated,
  Platform,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { stopScrolling, usePersonInput } from './person-input';
import { controlsAtStart } from './controls';
import type { Motion } from './motion';
import { scrolledAt, stepFrom, type Page } from './page';
import { createPlace, type Place } from './place';
import { useEndCard, type EndCard } from './use-end-card';
import { useLaidPage } from './use-laid-page';
import type { StoryPage } from './use-story-page';

export interface PageScroll {
  readonly scroller: RefObject<ScrollViewInstance | null>;
  readonly scrolled: Animated.Value;
  readonly onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** A finger or a mouse has taken the page. */
  readonly taken: () => void;
  /** The content of the page has a new height: a kept place may be reached only now. */
  readonly onSettled: () => void;
  /** The paragraph being read, or null on the cover. */
  readonly paragraph: number | null;
  /** All of it has been read. */
  readonly ended: boolean;
  readonly shown: boolean;
  readonly setShown: (shown: boolean) => void;
  readonly goTo: (position: number) => void;
  /** To the end of the last words, which is further than where they begin when they are tall. */
  readonly goToEnd: () => void;
  readonly step: (way: 1 | -1) => void;
  /** A finger or a mouse is on the card at the end. */
  readonly touchCard: () => void;
}

export interface PageScrollOptions {
  readonly still: boolean;
  readonly start: number;
  readonly footed: ReadonlySet<number>;
  readonly endCard: EndCard;
}

/** What each scroll event does: the picture follows the page, and the controls come and go. */
function useScrollEvents(
  motion: Motion,
  here: Place,
  still: boolean,
): Pick<PageScroll, 'scrolled' | 'onScroll' | 'shown' | 'setShown'> {
  const [scrolled] = useState(() => new Animated.Value(0));
  const [shown, showNow] = useState(controlsAtStart.shown);
  const moved = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const top = event.nativeEvent.contentOffset.y;
      showNow(here.moved(top));
      motion.scrolled(top);
      if (still) motion.settle();
    },
    [motion, still, here],
  );
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrolled } } }], {
        // A phone holds the picture in place with the thread that scrolls; a browser does it by itself.
        useNativeDriver: Platform.OS !== 'web',
        listener: moved,
      }),
    [scrolled, moved],
  );
  const setShown = useCallback(
    (next: boolean) => {
      here.showControls(next);
      showNow(next);
    },
    [here],
  );
  return { scrolled, onScroll, shown, setShown };
}

/** The ways through a Scroll that need no finger: a key, a link, the page itself when it opens. */
function useGlides(
  page: Page,
  here: Place,
  glideTo: (y: number) => void,
): Pick<PageScroll, 'goTo' | 'goToEnd' | 'step'> {
  const go = useCallback(
    (y: number) => {
      here.letGo();
      glideTo(y);
    },
    [here, glideTo],
  );
  return {
    goTo: useCallback((position: number) => go(scrolledAt(page, position)), [page, go]),
    goToEnd: useCallback(() => go(page.rows.at(-1)?.leave ?? 0), [page, go]),
    step: useCallback((way: 1 | -1) => go(stepFrom(page, here.top(), way)), [page, here, go]),
  };
}

/**
 * Joins the page that scrolls, the motion of the picture and the controls. The reader's place is a position, not a number of pixels:
 * whenever the page is laid again it goes back to the same place in the same paragraph.
 */
export function usePageScroll(
  motion: Motion,
  laid: StoryPage,
  { still, start, footed, endCard }: PageScrollOptions,
): PageScroll {
  const [here] = useState(() => createPlace(start));
  const paragraph = useSyncExternalStore(motion.follow, motion.paragraph, motion.paragraph);
  const ended = useSyncExternalStore(motion.follow, motion.ended, motion.ended);
  const { answer, touch: touchCard } = useEndCard(endCard, laid);
  const { scroller, glideTo, onSettled } = useLaidPage(motion, laid, { here, still, footed, answer });
  // A glide the reader started stops under a finger or a wheel. Otherwise it goes on below the tap, and hides what the tap called up.
  const taken = useCallback(() => {
    if (here.taken()) stopScrolling(scroller);
  }, [here, scroller]);
  usePersonInput(scroller, taken);
  const events = useScrollEvents(motion, here, still);
  const glides = useGlides(laid.page, here, glideTo);
  return { scroller, taken, onSettled, paragraph, ended, touchCard, ...events, ...glides };
}
