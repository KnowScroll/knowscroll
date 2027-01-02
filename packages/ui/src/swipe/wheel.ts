/** How much wheel movement turns one cover. */
const ENOUGH = 40;
/** Wheel events closer together than this are one gesture, and one gesture turns once. A trackpad keeps rolling after the fingers left. */
const SAME_GESTURE_MS = 450;

/** Counts the wheel, and says when a gesture has turned the page: `up` to the next, as a finger that goes up. */
export function createWheel(): (delta: number, at: number) => 'up' | 'down' | undefined {
  let total = 0;
  let last = Number.NEGATIVE_INFINITY;
  let turned = false;
  return (delta, at) => {
    if (at - last > SAME_GESTURE_MS) {
      total = 0;
      turned = false;
    }
    last = at;
    total += delta;
    if (turned || Math.abs(total) < ENOUGH) return undefined;
    turned = true;
    return total > 0 ? 'up' : 'down';
  };
}
