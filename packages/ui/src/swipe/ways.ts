/**
 * Where a swipe leads, for everything a person moves through: a Reel, the cover of a Scroll and the Scroll itself. This is the
 * whole table, so the four directions mean the same everywhere (D-531).
 *
 * | Where            | up                   | down                    | left      | right         |
 * | ---------------- | -------------------- | ----------------------- | --------- | ------------- |
 * | A Reel           | something new        | the one before, or back | next part | previous part |
 * | A cover          | something new        | the one before          | next part | previous part |
 * | Inside a Scroll  | past the end: next   | past the top: back      | next part | previous part |
 */

/** The way the finger goes. */
export type Way = 'up' | 'down' | 'left' | 'right';

/**
 * What a person asks for with a swipe, a key or a screen reader's action. The screen does it, as its buttons do. `onwards` is past the
 * end of a Scroll: whatever its last page names as next.
 */
export type Move = 'next-topic' | 'topic-before' | 'next-part' | 'previous-part' | 'onwards' | 'back';

/** A direction that leads nowhere has no move: it gives a soft edge, and says why in its word. */
export interface Lead {
  readonly move: Move | undefined;
  readonly word: string;
}

export type Ways = Readonly<Record<Way, Lead>>;

/** The parts beside this one by name ("Part 2", "Related"); `undefined` where there is none. */
export interface PartsBeside {
  readonly next: string | undefined;
  readonly previous: string | undefined;
}

/** What is on the screen, and what lies around it. */
export type Place =
  /** `before`: the one before it in the feed, or for one opened by its address the place it was opened from. */
  | { readonly on: 'reel'; readonly before: 'topic-before' | 'back' | undefined; readonly parts: PartsBeside }
  /** `parts`: not every cover knows the parts of its Scroll, and then sideways says to open it first. */
  | { readonly on: 'cover'; readonly hasBefore: boolean; readonly parts?: PartsBeside | undefined }
  /** `next`: what comes after its end, by name. A Scroll read in a thread may have nothing, and one that is only looked at has no way back. */
  | {
      readonly on: 'scroll';
      readonly next: string | undefined;
      readonly hasBack: boolean;
      readonly parts: PartsBeside;
    };

const onwards: Lead = { move: 'next-topic', word: 'Something new' };
const inside: Lead = { move: undefined, word: 'Open it first' };

const back: Lead = { move: 'back', word: 'Back' };
const topicBefore: Lead = { move: 'topic-before', word: 'The one before' };
const start: Lead = { move: undefined, word: 'You started here' };

function sideways({ next, previous }: PartsBeside): Pick<Ways, 'left' | 'right'> {
  const alone = next === undefined && previous === undefined;
  return {
    left:
      next === undefined
        ? { move: undefined, word: alone ? 'Just the one part' : 'That was the last part' }
        : { move: 'next-part', word: next },
    right:
      previous === undefined
        ? { move: undefined, word: alone ? 'Just the one part' : 'This is where it starts' }
        : { move: 'previous-part', word: previous },
  };
}

export function waysOf(place: Place): Ways {
  switch (place.on) {
    case 'reel':
      return {
        up: onwards,
        down: place.before === undefined ? start : place.before === 'back' ? back : topicBefore,
        ...sideways(place.parts),
      };
    case 'cover':
      return {
        up: onwards,
        down: place.hasBefore ? topicBefore : start,
        ...(place.parts === undefined ? { left: inside, right: inside } : sideways(place.parts)),
      };
    case 'scroll':
      return {
        up:
          place.next === undefined
            ? { move: undefined, word: 'That was the end' }
            : { move: 'onwards', word: place.next },
        down: place.hasBack ? back : start,
        ...sideways(place.parts),
      };
  }
}

const WAY_OF_KEY: Readonly<Record<string, Way>> = {
  ArrowDown: 'up',
  j: 'up',
  ArrowUp: 'down',
  k: 'down',
  ArrowRight: 'left',
  ArrowLeft: 'right',
};

/** The way a key goes, by its `KeyboardEvent.key`. It names where the page goes, and a finger pushes the page the other way. */
export function wayOfKey(key: string): Way | undefined {
  return WAY_OF_KEY[key.length === 1 ? key.toLowerCase() : key];
}
