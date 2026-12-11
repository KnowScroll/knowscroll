/**
 * Bringing 3D back after the browser took the drawing away (#932). A phone drops a tab's WebGL context when the tab is in
 * the background or memory runs short. The Universe shows the plain lists while it is gone; this is what says when to try
 * 3D again, so the lists are a stop-gap and not a place the person stays.
 *
 * The canvas that lost its context is held here after the stage that owned it has gone, so the browser's
 * `webglcontextrestored` still has somewhere to arrive. Two things make 3D worth trying again: that event, and the page
 * coming back in front. Each try is one fresh stage. A try only ever follows one of those two events, never a failure
 * itself, so a stage that fails again waits for the next event and nothing retries in a loop.
 */

/** What of the page the watch needs: whether it is in front, and when it comes back in front. */
export interface WatchedPage {
  readonly visible: () => boolean;
  /** Calls `listener` each time the page comes in front; returns what stops it. */
  readonly onVisible: (listener: () => void) => () => void;
}

export interface ContextReturn {
  /** A canvas lost its context: listen for its restoring until 3D has drawn again or the Universe goes. */
  readonly hold: (canvas: EventTarget) => void;
  /** 3D is up: whatever was lost is over, and a later loss starts afresh. */
  readonly drew: () => void;
  /** The Universe went away: stop listening to every held canvas, so none outlives it. */
  readonly release: () => void;
  /**
   * While 3D is lost: calls `retry` when the page is in front and the context has been restored, and each time the page
   * comes back in front. Both come from outside, so a stage that fails again waits for the next one and nothing loops;
   * restores alone are also capped ({@link MAX_RESTORE_TRIES}) until 3D has drawn, for a driver that keeps restoring and
   * losing. Returns what stops the watch.
   */
  readonly watch: (page: WatchedPage, retry: () => void) => () => void;
}

/** Tries made on a restored context in a row, with no 3D drawn between: a stage that fails again is not tried for ever. */
const MAX_RESTORE_TRIES = 2;

export function createContextReturn(): ContextReturn {
  const held = new Map<EventTarget, () => void>();
  const watchers = new Set<() => void>();
  // The browser restored a held canvas before anything was watching, or while the page was away.
  let restored = false;
  // Tries made on a restored context since 3D last drew.
  let restoreTries = 0;

  const release = () => {
    for (const [canvas, listener] of held) canvas.removeEventListener('webglcontextrestored', listener);
    held.clear();
    restored = false;
  };

  return {
    hold(canvas) {
      if (held.has(canvas)) return;
      const listener = () => {
        restored = true;
        for (const watcher of [...watchers]) watcher();
      };
      held.set(canvas, listener);
      canvas.addEventListener('webglcontextrestored', listener, { once: true });
    },
    drew() {
      release();
      restoreTries = 0;
    },
    release,
    watch(page, retry) {
      const attempt = (byRestore: boolean) => {
        if (!page.visible()) return;
        if (byRestore) {
          if (restoreTries >= MAX_RESTORE_TRIES) return;
          restoreTries += 1;
        }
        release();
        retry();
      };
      // Restored on its own: a page in front tries at once; one that is away tries when it returns.
      const onRestored = () => attempt(true);
      watchers.add(onRestored);
      const stopVisible = page.onVisible(() => attempt(false));
      if (restored) attempt(true);
      return () => {
        watchers.delete(onRestored);
        stopVisible();
      };
    },
  };
}

/** The one the web's canvas and the Universe screen share. */
export const contextReturn: ContextReturn = createContextReturn();
