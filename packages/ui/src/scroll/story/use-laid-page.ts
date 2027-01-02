import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';
import type { Motion } from './motion';
import { paragraphAt, sameStop, scrolledAt } from './page';
import type { Place } from './place';
import type { EndCardWatch } from './use-end-card';
import type { StoryPage } from './use-story-page';

/** A place that is kept while the page settles: letters load, a card opens, the phone is turned. */
const SETTLE_MS = 4_000;

export interface LaidPageOptions {
  readonly here: Place;
  readonly still: boolean;
  /** The paragraphs that have a card under them. */
  readonly footed: ReadonlySet<number>;
  readonly answer: EndCardWatch['answer'];
}

export interface LaidPage {
  /** What scrolls: the page is put to its place through it. */
  readonly scroller: RefObject<ScrollViewInstance | null>;
  readonly glideTo: (y: number) => void;
  /** The content of the page has a new height: a kept place may be reached only now. */
  readonly onSettled: () => void;
}

/** Whenever the page is laid again, brings the reader back to the same place in the same paragraph, or lets a glide go on to it. */
export function useLaidPage(
  motion: Motion,
  { page, shape, shares }: Pick<StoryPage, 'page' | 'shape' | 'shares'>,
  { here, still, footed, answer }: LaidPageOptions,
): LaidPage {
  const scroller = useRef<ScrollViewInstance>(null);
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
    const answered = answer(here.top(), motion.ended());
    motion.lay(page, shape, new Set(shares.keys()));
    const aimed = here.aim();
    // A glide goes on, to where its paragraph is now: opening starts one before the room of the page has been measured.
    if (aimed !== null) {
      const y = sameStop(aimed.on, aimed.y, page);
      if (Math.abs(y - aimed.y) >= 1) glideTo(y);
      else here.glides({ y: aimed.y, on: page });
      motion.scrolled(here.top());
    } else if (answered !== null) putAt(answered);
    else place(position);
  }, [motion, page, shape, shares, place, putAt, glideTo, here, answer]);

  useEffect(() => {
    const timer = setTimeout(here.letGo, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [here]);
  const onSettled = useCallback(() => {
    const kept = here.kept();
    if (kept !== null) place(kept);
  }, [here, place]);
  return { scroller, glideTo, onSettled };
}
