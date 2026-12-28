import type { ReactNode } from 'react';
import { printed } from '@knowscroll/design-tokens';
import { SwipeFrame, waysOf, type Move } from '@knowscroll/ui';
import { useEncounterMetrics } from '../encounter/encounter-metrics';
import { partsBeside, type ReelContinuations } from '../encounter/continuation-intent';

/**
 * A Reel that a finger moves: up to something new, down to the one before, sideways to its parts. The whole Reel moves with its words
 * and controls, but only a finger on the video counts (`ReelStage`), so a control is never swiped by accident.
 */
export function ReelSwipe({
  itemKey,
  before,
  continuations,
  enabled,
  onMove,
  children,
}: {
  readonly itemKey: string;
  /** What a swipe down goes to; `undefined` on the first Reel of the feed. */
  readonly before: 'topic-before' | 'back' | undefined;
  readonly continuations: ReelContinuations;
  readonly enabled: boolean;
  readonly onMove: (move: Move) => void;
  readonly children: ReactNode;
}) {
  const { bottom } = useEncounterMetrics();
  return (
    <SwipeFrame
      ways={waysOf({ on: 'reel', before, parts: partsBeside(continuations) })}
      itemKey={itemKey}
      enabled={enabled}
      onMove={onMove}
      startsIn="area"
      mouseDrags
      ground={printed.ink}
      foot={bottom}
      testID="reel-swipe"
    >
      {children}
    </SwipeFrame>
  );
}
