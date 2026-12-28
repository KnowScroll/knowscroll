import type { ReactNode, Ref } from 'react';
import { SwipeFrame } from '../../swipe/swipe-frame';
import type { SwipeHandle } from '../../swipe/swipe-frame.types';
import { waysOf, type Move, type Way } from '../../swipe/ways';

/** A way on by name: "Part 2". */
export interface NamedWay {
  readonly label: string;
  readonly onPress: () => void;
}

export interface ReaderWays {
  /** What the end of the Scroll names as next. */
  readonly onwards: NamedWay | undefined;
  readonly nextPart: NamedWay | undefined;
  readonly previousPart: NamedWay | undefined;
  readonly back: (() => void) | undefined;
}

/**
 * The page of a Scroll that a finger moves. Up and down it scrolls by itself, and only a pull past its very end or its very top is a
 * swipe; sideways goes to the parts. The page inside needs `swipePage`.
 */
export function ReaderSwipe({
  itemKey,
  ways,
  paused,
  onFollow,
  handle,
  children,
}: {
  readonly itemKey: string;
  readonly ways: ReaderWays;
  /** Something lies over the Scroll, or the next one is being opened. */
  readonly paused: boolean;
  readonly onFollow?: (way: Way | undefined, share: number) => void;
  readonly handle?: Ref<SwipeHandle>;
  readonly children: ReactNode;
}) {
  const { onwards, nextPart, previousPart, back } = ways;
  const onMove = (move: Move) => {
    switch (move) {
      case 'next-topic':
      case 'onwards':
        onwards?.onPress();
        return;
      case 'next-part':
        nextPart?.onPress();
        return;
      case 'previous-part':
        previousPart?.onPress();
        return;
      case 'topic-before':
      case 'back':
        back?.();
    }
  };
  return (
    <SwipeFrame
      ref={handle}
      ways={waysOf({
        on: 'scroll',
        next: onwards?.label,
        hasBack: back !== undefined,
        parts: { next: nextPart?.label, previous: previousPart?.label },
      })}
      itemKey={itemKey}
      enabled={!paused}
      onMove={onMove}
      holdsPage
      {...(onFollow === undefined ? {} : { onFollow })}
      testID="reader-swipe"
    >
      {children}
    </SwipeFrame>
  );
}
