import type { ReactNode } from 'react';
import { printed } from '@knowscroll/design-tokens';
import { ComingPanel, SwipeFrame, waysOf, type DrawnNeighbour, type Move } from '@knowscroll/ui';
import { useEncounterMetrics } from '../encounter/encounter-metrics';
import {
  continuationLabel,
  partsBeside,
  type ReadyContinuation,
  type ReelContinuations,
} from '../encounter/continuation-intent';
import { usePartsHint } from '../encounter/use-parts-hint';

/** A part is known by its name before it is opened. */
const partBeside = (key: string, part: ReadyContinuation | undefined): DrawnNeighbour | undefined =>
  part && { key, draw: () => <ComingPanel over={continuationLabel(part)} title={part.metadata.title} /> };

/**
 * A Reel that a finger moves: up to something new, down to the one before, sideways to its parts. The whole Reel moves with its words
 * and controls, but only a finger on the video counts (`ReelStage`), so a control is never swiped by accident.
 */
export function ReelSwipe({
  itemKey,
  before,
  titleBefore,
  continuations,
  enabled,
  leans = true,
  onMove,
  children,
}: {
  readonly itemKey: string;
  /** What a swipe down goes to; `undefined` on the first Reel of the feed. */
  readonly before: 'topic-before' | 'back' | undefined;
  /** Its title, where the feed remembers it. A Reel opened by its address does not know where Back goes. */
  readonly titleBefore?: string | undefined;
  readonly continuations: ReelContinuations;
  readonly enabled: boolean;
  /** It may lean to its next part, for a person who has not seen that. Not while another hint lies over it. */
  readonly leans?: boolean;
  readonly onMove: (move: Move) => void;
  readonly children: ReactNode;
}) {
  const { bottom } = useEncounterMetrics();
  const onHint = usePartsHint();
  return (
    <SwipeFrame
      ways={waysOf({ on: 'reel', before, parts: partsBeside(continuations) })}
      itemKey={itemKey}
      enabled={enabled}
      onMove={onMove}
      beside={{
        // The server picks the next one when it is asked, and asking opens it. So nobody knows it before the swipe is done.
        up: { key: 'new', draw: () => <ComingPanel title="Something new" /> },
        down:
          titleBefore === undefined
            ? undefined
            : { key: 'before', draw: () => <ComingPanel title={titleBefore} wordsAt="foot" foot={bottom} /> },
        left: partBeside('next-part', continuations.next),
        right: partBeside('previous-part', continuations.previous),
      }}
      onHint={leans ? onHint : undefined}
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
