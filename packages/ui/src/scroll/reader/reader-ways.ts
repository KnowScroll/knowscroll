import type { DrawnNeighbour } from '../../swipe/swipe-frame.types';

/** A way on by name: "Part 2". */
export interface NamedWay {
  readonly label: string;
  readonly title?: string | undefined;
  readonly onPress: () => void;
  /** So much of it is on the page already. */
  readonly peek?: number | undefined;
  /** What the screen itself draws for it, beside the page. Without it there is a panel with its name. */
  readonly beside?: DrawnNeighbour | undefined;
}

export interface ReaderWays {
  /** What the end of the Scroll names as next. */
  readonly onwards: NamedWay | undefined;
  readonly nextPart: NamedWay | undefined;
  readonly previousPart: NamedWay | undefined;
  readonly back: (() => void) | undefined;
}
