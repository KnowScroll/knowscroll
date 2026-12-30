import type { Drawing, SwipeSettings } from './driver.types';
import type { OneTimer } from './one-timer';
import type { Following } from './swipe';
import type { Way } from './ways';

/** How long the word of a soft edge stays to be read. */
const WORD_MS = 900;
/** The word stands in the room the picture leaves: it begins to show when there is this much, and is clear this much further on. */
const WORD_ROOM = 34;
const WORD_CLEARS = 26;

/** How clear the word is, from 0 to 1. A picture that stands still leaves no room, so there the pull itself counts. */
export function clearOf({ offset, share }: Pick<Following, 'offset' | 'share'>, still: boolean): number {
  if (still) return Math.min(1, share * 2);
  const away = Math.max(Math.abs(offset.x), Math.abs(offset.y));
  return Math.min(1, Math.max(0, (away - WORD_ROOM) / WORD_CLEARS));
}

/** What a swipe says while it goes on: the word beside the picture, and how far a pull has got. */
export interface Teller {
  readonly quiet: () => void;
  readonly follow: (following: Following, hasBeside: boolean) => void;
  readonly edge: (way: Way, word: string) => void;
}

export function createTeller(settings: () => SwipeSettings, tell: Drawing['tell'], timer: OneTimer): Teller {
  const quiet = () => {
    tell(undefined);
    settings().onFollow?.(undefined, 0);
  };
  return {
    quiet,
    follow: (following, hasBeside) => {
      const { way, lead, share } = following;
      const { still, onFollow } = settings();
      const clear = clearOf(following, still);
      // What comes in says by itself what it is.
      tell(hasBeside ? undefined : { way, word: lead.word, isEdge: lead.move === undefined, clear });
      onFollow?.(way, share);
    },
    edge: (way, word) => {
      tell({ way, word, isEdge: true, clear: 1 });
      settings().onFollow?.(undefined, 0);
      timer.after(WORD_MS, () => tell(undefined));
    },
  };
}
