import type { DrawnNeighbour, DrawnNeighbours } from '../../swipe/swipe-frame.types';
import { ComingPanel, type ComingPanelProps } from '../story/coming-panel';
import type { NamedWay, ReaderWays } from './reader-swipe';

/** What comes in beside the page of a Scroll: what the screen can draw whole, and otherwise the name of it. Back has only its word. */
export function neighboursOf(
  { onwards, nextPart, previousPart }: ReaderWays,
  look: ComingPanelProps['look'],
): DrawnNeighbours {
  const named = (key: string, way: NamedWay | undefined): DrawnNeighbour | undefined =>
    way && {
      key,
      draw: () => <ComingPanel over={way.title && way.label} title={way.title ?? way.label} look={look} />,
    };
  const after = onwards?.beside ?? named('onwards', onwards);
  return {
    up: after && { ...after, peek: onwards?.peek },
    left: named('next-part', nextPart),
    right: named('previous-part', previousPart),
  };
}
