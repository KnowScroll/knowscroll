/** Pictures a second: enough to look smooth, and less than half the work of every one the screen can show. */
export const PICTURES_A_SECOND = 25;
/** The screen's own pictures do not come exactly on time. */
const EARLY = 4;

const running = new Set<(seconds: number) => void>();
let request: number | undefined;
/** When the next picture is due. Counted from when the last one was due, not from when it came, or some would be lost. */
let due = 0;

function turn(now: number) {
  request = requestAnimationFrame(turn);
  if (now < due - EARLY) return;
  const step = 1000 / PICTURES_A_SECOND;
  due = now - due > step ? now + step : due + step;
  for (const run of running) run(now / 1000);
}

/**
 * One clock for every moving emoji on the screen (D-515). It stands still while nobody needs it, and a browser stops it in a
 * tab that is not in view. Returns how to leave it.
 */
export function onBeat(run: (seconds: number) => void): () => void {
  running.add(run);
  request ??= requestAnimationFrame(turn);
  return () => {
    running.delete(run);
    if (running.size > 0 || request === undefined) return;
    cancelAnimationFrame(request);
    request = undefined;
    due = 0;
  };
}
