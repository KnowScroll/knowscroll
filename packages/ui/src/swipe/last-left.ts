import { outOf, type Offset, type Size } from './swipe';
import type { Move, Way } from './ways';

/** The next one comes in from its side only if it is there this soon after the last one left. */
const FOLLOWS_MS = 3000;
/** What Back returns to is there already. A picture that comes later than this was opened by the person, and has no side to come from. */
const BACK_FOLLOWS_MS = 600;

const OPPOSITE: Readonly<Record<Way, Way>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** The way a picture left. */
export interface Left {
  readonly way: Way;
  readonly until: number;
  /** How far the one beside it still was from its place. The next one begins there. */
  readonly rest: (() => Offset) | undefined;
}

export const leftBy = (way: Way, move: Move, now: number, rest: Left['rest']): Left => ({
  way,
  until: now + (move === 'back' ? BACK_FOLLOWS_MS : FOLLOWS_MS),
  rest,
});

/** Where the next picture begins its way in, or nothing when it has no side to come from. */
export function comesFrom(left: Left | undefined, now: number, size: () => Size): Offset | undefined {
  if (left === undefined || now > left.until) return undefined;
  return left.rest?.() ?? outOf(OPPOSITE[left.way], size());
}

/** The way the last picture left. Each Reel and each Scroll has a frame of its own, so the next frame reads it here. */
let last: Left | undefined;

export function rememberLeft(left: Left): void {
  last = left;
}

export function forgetLeft(): void {
  last = undefined;
}

/** Only one picture comes in from there. */
export function takeLeft(): Left | undefined {
  const left = last;
  last = undefined;
  return left;
}

/** The frame goes, and the next one still asks where its neighbour was. */
export function freezeLeft(left: Left | undefined): void {
  if (left === undefined || left !== last || left.rest === undefined) return;
  const rest = left.rest();
  last = { ...left, rest: () => rest };
}
