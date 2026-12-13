/** When matching looks at a person again, and how far a pass reaches. Pure numbers; the sweep and the refresh read them. */

const HOUR = 3_600_000;

export const SWEEP = {
  /** People one page of the sweep looks at. */
  batch: 200,
  /** Pages one pass takes: 200 x 50 = 10,000 people a pass, 480,000 a day at one pass each half hour. */
  pagesPerPass: 50,
  /** A person handed to a refresh is looked at again after this if the refresh was lost. */
  leaseMs: 30 * 60_000,
  /** A person whose universe cannot be refreshed now (cleared, suspended, recording off) is looked at again after this. */
  parkMs: 24 * HOUR,
  /** A person's inputs are refreshed about this often while they are opted in: the match, nightly, then reads inputs under a day old. */
  refreshEveryMs: 20 * HOUR,
  /** A person whose recording is paused is looked at again after this. */
  pausedRetryMs: 24 * HOUR,
  /** A person whose map could not be read is looked at again after this. */
  unreadableRetryMs: HOUR,
} as const;

/** Inputs older than this are never matched on: a person whose refresh keeps failing drops out of the pool by themselves. */
export const INPUTS_STALE_MS = 48 * HOUR;

/** The most people one nightly pass considers. */
export const POOL_LIMIT = 5000;
