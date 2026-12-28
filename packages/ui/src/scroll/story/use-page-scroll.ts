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
import { stopScrolling, usePersonInput } from '../folio/person-input';
import { controlsAtStart } from './controls';
import type { Motion } from './motion';
import { paragraphAt, scrolledAt, stepFrom } from './page';
import { createPlace } from './place';
import type { StoryPage } from './use-story-page';

/** A place that is kept while the page settles: letters load, a card opens, the phone is turned. */
const SETTLE_MS = 4_000;

export interface PageScroll {
  readonly scroller: RefObject<ScrollViewInstance | null>;
  readonly scrolled: Animated.Value;
  readonly onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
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
}

/**
 * Joins the page that scrolls, the motion of the picture and the controls. The reader's place is a position, not a number of pixels:
 * whenever the page is laid again it goes back to the same place in the same paragraph.
 */
export function usePageScroll(
  motion: Motion,
  { page, shape, shares }: StoryPage,
  { still, start, footed }: { readonly still: boolean; readonly start: number; readonly footed: ReadonlySet<number> },
): PageScroll {
  const scroller = useRef<ScrollViewInstance>(null);
  const [scrolled] = useState(() => new Animated.Value(0));
  const [here] = useState(() => createPlace(start));
  const paragraph = useSyncExternalStore(motion.follow, motion.paragraph, motion.paragraph);
  const ended = useSyncExternalStore(motion.follow, motion.ended, motion.ended);
  const [shown, setShown] = useState(controlsAtStart.shown);

  const place = useCallback(
    (position: number) => {
      const index = paragraphAt(position) ?? -1;
      const row = page.rows[index];
      // A card that has come or grown under the paragraph being read is brought to the reader: they asked for it.
      const card = row !== undefined && footed.has(index) && here.isNewCard(index, row.leave);
      const target = card ? row.leave : scrolledAt(page, position);
      if (Math.abs(target - here.top()) >= 1) scroller.current?.scrollTo({ y: target, animated: false });
      here.put(target);
      motion.scrolled(target);
      motion.settle();
    },
    [motion, page, here, footed],
  );
  useLayoutEffect(() => {
    const position = here.kept() ?? motion.position();
    motion.lay(page, shape, new Set(shares.keys()));
    place(position);
  }, [motion, page, shape, shares, place, here]);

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
      here.glides();
      scroller.current?.scrollTo({ y, animated: !still });
    },
    [here, still],
  );
  return {
    scroller,
    scrolled,
    onScroll,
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
    step: useCallback((way: 1 | -1) => go(stepFrom(page, here.top(), way)), [page, here, go]),
  };
}
