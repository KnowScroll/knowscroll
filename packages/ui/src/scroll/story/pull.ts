/**
 * A pull past an end of the page: up at the very end asks for what comes next, down at the very top goes back to where the reader
 * came from. It counts only when the page stood at that end as the finger went down, so a fling that runs into the end is still
 * reading.
 */
export type PullWay = 'past-end' | 'past-top';

/** How far a finger travels for a release to count. */
const PULL_DISTANCE = 96;
/** Both sides of the screen belong to the phone's own Back gesture. */
const EDGE = 24;
/** A page can stop a pixel or two short of its end. */
const SLACK = 4;
const UPRIGHT = 1.5;

export interface PullStart {
  readonly x: number;
  readonly y: number;
  readonly screenWidth: number;
  readonly atTop: boolean;
  readonly atEnd: boolean;
}

export const endsOf = (top: number, height: number, whole: number): Pick<PullStart, 'atTop' | 'atEnd'> => ({
  atTop: top <= SLACK,
  atEnd: whole > height && top + height >= whole - SLACK,
});

/** What a finger that went down at `start` and is lifted at `x`, `y` has asked for, if anything. */
export function pullOf(start: PullStart, x: number, y: number): PullWay | null {
  if (start.x < EDGE || start.x > start.screenWidth - EDGE) return null;
  const down = y - start.y;
  if (Math.abs(down) < PULL_DISTANCE || Math.abs(down) < Math.abs(x - start.x) * UPRIGHT) return null;
  if (down < 0) return start.atEnd ? 'past-end' : null;
  return start.atTop ? 'past-top' : null;
}
