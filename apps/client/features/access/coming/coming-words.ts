import type { FeatureName } from '@knowscroll/contracts';
import type { Destination } from '@knowscroll/ui';
import type { SceneName } from './scenes';

export interface ComingWords {
  readonly title: string;
  readonly line: string;
  /** The one button. */
  readonly go: string;
  readonly to: Extract<Destination, 'explore' | 'conversations'>;
  /** The tab this page is a place of. */
  readonly tab: Destination;
  /** Threads never have a page of their own (D-522): their addresses get a quiet one. */
  readonly scene: SceneName | undefined;
}

/** Every word the "coming" pages say. No date and no waiting list. */
export const COMING_WORDS: Readonly<Record<FeatureName, ComingWords>> = {
  universe: {
    title: 'Your Universe is on its way',
    // Held by the server: what is read now makes the map when the Universe is switched on.
    line: 'Keep reading. What you read now will be part of it.',
    go: 'Back to Explore',
    to: 'explore',
    tab: 'universe',
    scene: 'universe',
  },
  talk: {
    title: 'Talk is on its way',
    line: 'Soon you can pass a Scroll to a friend and hear what they say.',
    go: 'Back to Explore',
    to: 'explore',
    tab: 'conversations',
    scene: 'talk',
  },
  reels: {
    title: 'Reels are on their way',
    line: 'This one is also a Scroll, and you can read it now.',
    go: 'Read the Scroll',
    to: 'explore',
    tab: 'explore',
    scene: 'reels',
  },
  rooms: {
    title: 'Rooms are on their way',
    line: 'The lights are on. The door opens soon.',
    go: 'Back to Talk',
    to: 'conversations',
    tab: 'conversations',
    scene: 'rooms',
  },
  threads: {
    title: 'Threads are on their way',
    line: 'Soon you can read a series with friends.',
    go: 'Back to Talk',
    to: 'conversations',
    tab: 'conversations',
    scene: undefined,
  },
};

/** A Reel link whose Reel has no Scroll: there is nothing to read instead, so nothing says so. */
export const NO_SCROLL_GO = 'Back to Explore';
/** The card in Talk that opens the page of rooms. */
export const ROOMS_CARD_LINE = 'The lights are on';
