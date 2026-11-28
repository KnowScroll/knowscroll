/**
 * The way home falls in, as the way out does: when the crossing film home ends (finished or skipped, not a cut), your
 * own Universe is told to fall into the stop it shows from {@link HOME_FALL_SCALE} times its distance (the prototype's
 * `leave`, `DOBS · 2.4`). The visit and your Universe are two screens, so the word passes through this small store on
 * the device; the Universe screen hands it to its stage as a `FallIn` (`voyage/fall-in.ts`).
 *
 * A request is kept for {@link HOME_FALL_HELD_MS}, long enough for the Universe in front again to fall on its next
 * frame, and then dropped, so a stage that mounts much later (a tab change, List view and back) does not fall again.
 */
export const HOME_FALL_SCALE = 2.4;
export const HOME_FALL_HELD_MS = 3000;

let requested: number | null = null;
let runs = 0;
let dropTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** The film home has ended: the Universe in front next falls in. Each request is a new fall. */
export function requestHomeFall(): void {
  runs += 1;
  requested = runs;
  clearTimeout(dropTimer);
  dropTimer = setTimeout(() => {
    requested = null;
    notify();
  }, HOME_FALL_HELD_MS);
  notify();
}

/** The fall asked for and not yet dropped, by its run; null when none. */
export const homeFallRequested = (): number | null => requested;

/** Calls `listener` when a fall is asked for or dropped; returns the way to stop. */
export function subscribeHomeFall(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
