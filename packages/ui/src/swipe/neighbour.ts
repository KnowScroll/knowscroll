import { outOf, type Offset, type Size } from './swipe';
import type { Way } from './ways';

/** The dark line between a picture and the one that comes in beside it. */
export const BETWEEN = 8;

/** What lies beside a picture, on the side it comes in from. It is there only while the picture is away from its place. */
export interface Neighbour {
  /** Which one it is. A frame whose picture changes to this one keeps it where it stands. */
  readonly key: string;
  /** So much of it is on the screen already, at the foot of the picture. */
  readonly peek?: number | undefined;
  /** It is drawn whole, and nothing has to be fetched for it. So it takes its place first, and is asked for then. */
  readonly whole?: boolean | undefined;
}

export type Neighbours = Readonly<Partial<Record<Way, Neighbour | undefined>>>;

/** Where the picture is once the one beside it has taken its place. */
export function besideTo(way: Way, { width, height }: Size, { peek }: Neighbour): Offset {
  const further = peek === undefined ? BETWEEN : -peek;
  return outOf(way, { width: width + further, height: height + further });
}

export const minus = (from: Offset, by: Offset): Offset => ({ x: from.x - by.x, y: from.y - by.y });
