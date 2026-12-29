import type { ReactNode, Ref } from 'react';
import type { NextPartPeek, NextStory, PartArrival, ReaderHandle, UnitReadingObserver } from '@knowscroll/ui';
import type { MomentThread } from '../threads/share-stop-sheet';
import type { OpenedScrollFolio } from './scroll-session';

/** Save as a screen offers it: whether this Scroll is kept, whether a save is in flight, and what pressing does. */
export interface SaveMove {
  readonly saved: boolean;
  readonly busy: boolean;
  readonly onPress: () => void;
}

/** Like as a screen offers it (D-429): whether this Scroll is liked, whether the command is in flight, and what pressing does. */
export interface LikeMove {
  readonly liked: boolean;
  readonly busy: boolean;
  readonly onPress: () => void;
}

/** What the surface needs from the screen it is on: where each move goes. Each is also a gesture and a key in the reader. */
export interface ReaderMoves {
  readonly universe: () => void;
  /** Return to the opener of a standalone reader, preserving its navigation stack and scroll position. */
  readonly back?: (() => void) | undefined;
  /** What Back says when it goes to a place with a name: "From the Reel at 0:31. Back to Reel". */
  readonly backLabel?: string | undefined;
  /** Save, as the dock and the S key offer it; absent where the screen keeps nothing (a thread's reader). */
  readonly save?: SaveMove | undefined;
  /** Like, as the dock and the L key offer it; absent where the screen has none (the direct route, a thread's reader). */
  readonly like?: LikeMove | undefined;
  readonly nextTopic?: (() => void) | undefined;
  /** The cover that comes after this Scroll in the feed, when the feed knows it: its edge is seen under the last paragraph. */
  readonly nextCover?: Omit<NextStory, 'label'> | undefined;
  /** The next Part: the dock, the end of the essay and the → key (D-425). */
  readonly nextPart?: NextPartPeek | undefined;
  readonly previousPart?: (() => void) | undefined;
  /** The Part before as it is named and titled: the link above the essay's title and the ← key. */
  readonly previous?: NextPartPeek | undefined;
  /**
   * Share the whole Scroll: what the dock's Share does where the stop on screen cannot be a moment (a call, a stop too long)
   * and what the ••• sheet's "Share this Scroll" does. A screen that has its own share sheet passes it; without it the
   * reader opens the share sheet itself, so Share is never a dead button.
   */
  readonly shareScroll?: (() => void) | undefined;
  /**
   * Ask from here, anchored to the stop (the beat, for a v3 Scroll) on screen: the first row of the ••• sheet and the A and ? keys.
   * The surface offers it only while the made-to-order Scrolls are on (D-436), whatever the screen passes.
   */
  readonly ask?: (() => void) | undefined;
  /** The Reel/Scroll switch; `format` is the key that moves to the other format. */
  readonly formatSwitch?: ReactNode;
  readonly format?: (() => void) | undefined;
  readonly done?: (() => void) | undefined;
  /**
   * "Make it a full Scroll" under a Quick answer: opens Ask from here anchored to a stop, with the words the reader selected as
   * the first draft of the question (D-244, D-253). Absent where a screen offers no Ask; the Explore encounter
   * and the direct `/scroll/<id>` route both offer it (D-262).
   */
  readonly makeScroll?: ((stopId: string, passage: string, question?: string) => void) | undefined;
}

/** What every screen that opens a Scroll hands to the reader of it, whichever version the Scroll is. */
export interface ScrollReaderSurfaceProps {
  readonly scroll: OpenedScrollFolio;
  readonly observer?: UnitReadingObserver | undefined;
  readonly paused?: boolean | undefined;
  readonly initialStopId?: string | undefined;
  /** The address named a place that this Scroll no longer has: it opens at its start, and its cover says so. */
  readonly placeGone?: boolean | undefined;
  /** Opened from its cover in the feed. */
  readonly fromCover?: boolean | undefined;
  readonly handleRef?: Ref<ReaderHandle> | undefined;
  readonly onStopChange?: ((stopId: string | undefined) => void) | undefined;
  readonly moves: ReaderMoves;
  /** "Part 1 of 3": a count only when the server counted it. */
  readonly partLabel?: string | undefined;
  /**
   * What the screen adds under the rows of the ••• sheet (sharing the whole Scroll, notices about Save), given a way to
   * close it. The ••• button is always there: the rows are the reader's own.
   */
  readonly moreBody?: ((close: () => void) => ReactNode) | undefined;
  /** A line under the top bar (where the person came from). */
  readonly headerNote?: ReactNode;
  /** Drawn at the end of the Scroll, before the ways on (a thread's "I've finished this part"). */
  readonly endSlot?: ReactNode;
  /** Set when this Scroll was opened by a move from the Part before: a note says the place there is kept. */
  readonly arrival?: PartArrival | undefined;
  /** The thread this Scroll is read in, so "Share a moment" sends into it; elsewhere the person chooses one of theirs. */
  readonly momentThread?: MomentThread | undefined;
  readonly topInset: number;
  readonly bottomInset: number;
}
