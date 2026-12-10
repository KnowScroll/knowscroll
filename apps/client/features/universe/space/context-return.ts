/**
 * Bringing 3D back after the browser took the drawing away (#932). A phone drops a tab's WebGL context when the tab is in
 * the background or memory runs short. The Universe shows the plain lists while it is gone; this is what says when to try
 * 3D again, so the lists are a stop-gap and not a place the person stays.
 *
 * The canvas that lost its context is held here after the stage that owned it has gone, so the browser's
 * `webglcontextrestored` still has somewhere to arrive. Two things make 3D worth trying again: that event, and the page
 * coming back in front. Each try is one fresh stage; if that stage fails, the lists stay until a context has drawn again
 * (`drew`), so a driver that keeps failing is never retried in a loop.
 */

/** What of the page the watch needs: whether it is in front, and when it comes back in front. */
export interface WatchedPage {
  readonly visible: () => boolean;
  /** Calls `listener` each time the page comes in front; returns what stops it. */
  readonly onVisible: (listener: () => void) => () => void;
}

export interface ContextReturn {
  /** A canvas lost its context: listen for its restoring until 3D has drawn again. */
  readonly hold: (canvas: EventTarget) => void;
  /** 3D drew: whatever was lost is over, and a later loss may be tried again. */
  readonly drew: () => void;
  /**
   * While 3D is lost: calls `retry` once when the context is restored or the page comes in front (and is in front). It is
   * not called again until 3D has drawn. Returns what stops the watch.
   */
  readonly watch: (page: WatchedPage, retry: () => void) => () => void;
}

export function createContextReturn(): ContextReturn {
  const held = new Map<EventTarget, () => void>();
  const watchers = new Set<() => void>();
  // The browser restored a held canvas before anything was watching, or while the page was away.
  let restored = false;
  // A retry has been made, and 3D has not drawn since.
  let spent = false;

  const release = () => {
    for (const [canvas, listener] of held) canvas.removeEventListener('webglcontextrestored', listener);
    held.clear();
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
      restored = false;
      spent = false;
    },
    watch(page, retry) {
      const attempt = () => {
        if (spent || !page.visible()) return;
        spent = true;
        restored = false;
        release();
        retry();
      };
      // Restored on its own: a page in front tries at once; one that is away tries when it returns.
      const onRestored = () => attempt();
      watchers.add(onRestored);
      const stopVisible = page.onVisible(attempt);
      if (restored) attempt();
      return () => {
        watchers.delete(onRestored);
        stopVisible();
      };
    },
  };
}

/** The one the web's canvas and the Universe screen share. */
export const contextReturn: ContextReturn = createContextReturn();
