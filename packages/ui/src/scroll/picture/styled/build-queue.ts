/**
 * The order and the pace drawings are built at.
 *
 * Building a styled drawing measures real text and audits every state, and a Scroll has a dozen or more figures. If they
 * were all built when they mounted, in one go, the page would be unresponsive for as long as it takes to build them all
 * (seconds on a mid-range phone, a CI runner): nothing could be tapped or scrolled, and the first paint would wait. So a
 * drawing is a job in a queue. The queue runs **one job per task, after a paint**, and the job nearest the screen first
 * (a figure being read before one far down the essay, wherever the reader scrolls to meanwhile, since the distance is
 * asked when a job is picked, not when it is queued). A job is never split: a drawing is measured while its svg is at plate
 * scale (`pen.ts`), which changes the size of its plate, so it is built, audited and sized for the screen within one task.
 *
 * A figure is built before its first paint only when that is what keeps its layout stable (`takeFirstPaintSlot`): the
 * style's fonts are loaded, nothing is remembered of its picture, it is on screen, and no other figure has taken the slot
 * in this frame. At most one drawing a frame can hold a paint up.
 */

/** Something to build: when it runs it draws one picture; `distance` says how far from the screen it is. */
export interface BuildJob {
  run(): void;
  /** How far the figure is from the screen, in px (0 when any of it is on screen). Asked each time a job is picked. */
  distance(): number;
}

/** What the queue runs on: `later` runs a function in a task after the next paint. */
export interface BuildClock {
  later(task: () => void): void;
}

export interface BuildQueue {
  /** Queues a job; returns what takes it out again (a figure that went away before its turn). */
  add(job: BuildJob): () => void;
  /** How many jobs wait. */
  readonly waiting: number;
}

export function createBuildQueue(clock: BuildClock): BuildQueue {
  const pending = new Set<BuildJob>();
  let scheduled = false;

  const next = (): BuildJob | undefined => {
    let best: BuildJob | undefined;
    let nearest = Number.POSITIVE_INFINITY;
    // The first of the nearest: jobs are in the order their figures mounted, which is the order of the essay.
    for (const job of pending) {
      const away = job.distance();
      if (away < nearest) {
        nearest = away;
        best = job;
      }
    }
    return best;
  };

  const schedule = (): void => {
    if (scheduled || pending.size === 0) return;
    scheduled = true;
    clock.later(() => {
      scheduled = false;
      const job = next();
      if (job === undefined) return;
      pending.delete(job);
      try {
        job.run();
      } finally {
        schedule();
      }
    });
  };

  return {
    add(job) {
      pending.add(job);
      schedule();
      return () => {
        pending.delete(job);
      };
    },
    get waiting() {
      return pending.size;
    },
  };
}

/** After the next paint: a frame callback runs before it, so what is queued from there runs once the frame is on screen. */
const afterPaint: BuildClock = {
  later(task) {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(task, 0));
    else setTimeout(task, 0);
  },
};

/** The queue every styled picture of the page builds through. */
export const buildQueue: BuildQueue = createBuildQueue(afterPaint);

/** How far a plate is from the screen, in px: 0 when any of it is on screen. */
export function distanceFromScreen(plate: Element | null): number {
  if (plate === null) return Number.POSITIVE_INFINITY;
  const { top, bottom, width, height } = plate.getBoundingClientRect();
  if (width === 0 && height === 0) return Number.POSITIVE_INFINITY; // not laid out: nothing to measure yet
  const screen = typeof window !== 'undefined' && Number.isFinite(window.innerHeight) ? window.innerHeight : 0;
  if (top >= screen) return top - screen;
  if (bottom <= 0) return -bottom;
  return 0;
}

let slotTaken = false;

/**
 * Whether a drawing may be built right now, before the first paint of its figure: one a frame. A caller that gets `false`
 * queues the drawing instead.
 */
export function takeFirstPaintSlot(): boolean {
  if (slotTaken) return false;
  slotTaken = true;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => (slotTaken = false));
  else setTimeout(() => (slotTaken = false), 0);
  return true;
}
