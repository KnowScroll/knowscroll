import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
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
import { isAtEnd, paragraphAt, sameStop, scrolledAt, stepFrom } from './page';
import { createPlace } from './place';
import type { StoryPage } from './use-story-page';

/** A place that is kept while the page settles: letters load, a card opens, the phone is turned. */
const SETTLE_MS = 4_000;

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
  /** The card a screen puts under the last words: how high it is, and how much of it lies below the screen when those words are read. */
  readonly endCard: { readonly height: number; readonly below: number };
}

/**
 * Joins the page that scrolls, the motion of the picture and the controls. The reader's place is a position, not a number of pixels:
 * whenever the page is laid again it goes back to the same place in the same paragraph.
 */
export function usePageScroll(
  motion: Motion,
  { page, shape, shares }: StoryPage,
  { still, start, footed, endCard }: PageScrollOptions,
): PageScroll {
  const scroller = useRef<ScrollViewInstance>(null);
  const [scrolled] = useState(() => new Animated.Value(0));
  const [here] = useState(() => createPlace(start));
  const paragraph = useSyncExternalStore(motion.follow, motion.paragraph, motion.paragraph);
  const ended = useSyncExternalStore(motion.follow, motion.ended, motion.ended);
  const [shown, setShown] = useState(controlsAtStart.shown);
  const { height, below } = endCard;
  const seenCard = useRef(0);
  const touchedCard = useRef(false);

  const putAt = useCallback(
    (target: number) => {
      if (Math.abs(target - here.top()) >= 1) scroller.current?.scrollTo({ y: target, animated: false });
      here.put(target);
      motion.scrolled(target);
      motion.settle();
    },
    [motion, here],
  );
  const place = useCallback(
    (position: number) => {
      const index = paragraphAt(position) ?? -1;
      const row = page.rows[index];
      // A card that has come or grown under the paragraph being read is brought to the reader: they asked for it.
      const card = row !== undefined && footed.has(index) && here.isNewCard(index, row.leave);
      putAt(card ? row.leave : scrolledAt(page, position));
    },
    [putAt, page, here, footed],
  );
  const glideTo = useCallback(
    (y: number) => {
      here.glides({ y, on: page });
      scroller.current?.scrollTo({ y, animated: !still });
    },
    [page, here, still],
  );
  useLayoutEffect(() => {
    const position = here.kept() ?? motion.position();
    // The reader pressed something in the card at the end: what it says now is brought to them, down to its last button.
    // When it got shorter the browser has moved the page up already, so they are at the end of the page as it was, or as it is now.
    const atEnd = motion.ended() || isAtEnd(page, here.top());
    // A thumb rarely stops at the very end: a card they have touched is theirs as soon as some of it is on the screen.
    const inCard = touchedCard.current && here.top() + shape.height > page.end;
    const answered = seenCard.current > 0 && height !== seenCard.current && (atEnd || inCard);
    seenCard.current = height;
    motion.lay(page, shape, new Set(shares.keys()));
    const aimed = here.aim();
    // A glide goes on, to where its paragraph is now: opening starts one before the room of the page has been measured.
    if (aimed !== null) {
      const y = sameStop(aimed.on, aimed.y, page);
      if (Math.abs(y - aimed.y) >= 1) glideTo(y);
      else here.glides({ y: aimed.y, on: page });
      motion.scrolled(here.top());
    } else if (answered) putAt((page.rows.at(-1)?.leave ?? 0) + below);
    else place(position);
  }, [motion, page, shape, shares, place, putAt, glideTo, here, height, below]);

  useEffect(() => {
    const timer = setTimeout(here.letGo, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [here]);
  // A glide the reader started stops under a finger or a wheel. Otherwise it goes on below the tap, and hides what the tap called up.
  const taken = useCallback(() => {
    if (here.taken()) stopScrolling(scroller);
  }, [here]);
  usePersonInput(scroller, taken);
  const onSettled = useCallback(() => {
    const kept = here.kept();
    if (kept !== null) place(kept);
  }, [here, place]);

  const moved = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const top = event.nativeEvent.contentOffset.y;
      setShown(here.moved(top));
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
  const go = useCallback(
    (y: number) => {
      here.letGo();
      glideTo(y);
    },
    [here, glideTo],
  );
  return {
    scroller,
    scrolled,
    onScroll,
    taken,
    onSettled,
    paragraph,
    ended,
    shown,
    setShown: useCallback(
      (next: boolean) => {
        here.showControls(next);
        setShown(next);
      },
      [here],
    ),
    goTo: useCallback((position: number) => go(scrolledAt(page, position)), [page, go]),
    goToEnd: useCallback(() => go(page.rows.at(-1)?.leave ?? 0), [page, go]),
    touchCard: useCallback(() => {
      touchedCard.current = true;
    }, []),
    step: useCallback((way: 1 | -1) => go(stepFrom(page, here.top(), way)), [page, here, go]),
  };
}
