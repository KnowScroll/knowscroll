/** Which of the three daily limits turned an ask away. */
export type ReelLimit = 'person_limit' | 'room_limit' | 'world_limit';

/** The states of a request for a Reel (migration 0152). */
export type ReelRequestState = 'queued' | 'making' | 'ready' | 'failed' | 'refused';

/** The three daily limits of "Make it a Reel", as a world sets them (`KS_ROOMS_REEL_*_DAILY_CAP`). */
export interface ReelCaps {
  readonly personDailyCap: number;
  readonly roomDailyCap: number;
  readonly worldDailyCap: number;
}

/** The starting values of the three limits (`KS_ROOMS_REEL_*_DAILY_CAP` default to them): the design's, which the settings test pins. */
export const REEL_CAPS_DEFAULTS: ReelCaps = { personDailyCap: 2, roomDailyCap: 3, worldDailyCap: 20 };

/** What one UTC day has counted so far for one person, one room and the world. */
export interface ReelCounts {
  readonly person: number;
  readonly room: number;
  readonly world: number;
}

/**
 * How long a request that has not reached the engine may wait in the queue before it is given up on (an engine that is down for half a day
 * has told the room nothing, and a request must not stay live, and counted, for ever): twelve hours.
 */
export const REEL_QUEUE_PATIENCE_MS = 12 * 3_600_000;
/** How long a request the engine holds may take before it is given up on. A job takes 15 to 25 minutes; this is several times that. */
export const REEL_MAKING_PATIENCE_MS = 3 * 3_600_000;

/** The UTC day of an instant, as the `day` column holds it (`YYYY-MM-DD`). The limits reset when it changes. */
export const reelDayOf = (instant: Date): string => instant.toISOString().slice(0, 10);

/** A request that still waits for the engine or is at it. At most one is live for a recipe in the world, and the rest join it. */
export const isLive = (state: ReelRequestState): boolean => state === 'queued' || state === 'making';

/**
 * Whether a request counts against the daily limits: one the engine is to make, is making or has made, and one that failed after the
 * engine had run and finished its job (`engineRan`): that job was paid for, so spend on a recipe that keeps failing is capped like any other.
 * A request that failed before the engine ran (it gave up waiting, a job never sent), or that the engine's own rules refused, used nothing
 * and counts for nothing, and a Reel the library already held writes no request at all.
 */
export const countsAgainstLimits = (state: ReelRequestState, engineRan: boolean): boolean =>
  state === 'failed' ? engineRan : state !== 'refused';

/** The size of the limit that turned an ask away, so the words can say it ("You've asked for 2 Reels today"). */
export const capOf = (limit: ReelLimit, caps: ReelCaps): number =>
  limit === 'person_limit' ? caps.personDailyCap : limit === 'room_limit' ? caps.roomDailyCap : caps.worldDailyCap;

/**
 * The first limit an ask would pass, in the order a person can act on them: their own, then the room's, then the world's. A cap of zero
 * rests that bound. An ask that joins a Reel already queued for another asker costs the engine nothing, so it is not counted against the
 * world's limit, only against the person's and the room's.
 */
export function limitRefusal(
  counts: ReelCounts,
  caps: ReelCaps,
  options: { readonly joined?: boolean } = {},
): ReelLimit | undefined {
  if (counts.person >= caps.personDailyCap) return 'person_limit';
  if (counts.room >= caps.roomDailyCap) return 'room_limit';
  if (options.joined !== true && counts.world >= caps.worldDailyCap) return 'world_limit';
  return undefined;
}

/** Whether a live request has waited longer than the world is willing to wait for its state. */
export function runsOutOfPatience(state: ReelRequestState, since: Date, now: Date): boolean {
  if (state === 'queued') return now.getTime() - since.getTime() >= REEL_QUEUE_PATIENCE_MS;
  if (state === 'making') return now.getTime() - since.getTime() >= REEL_MAKING_PATIENCE_MS;
  return false;
}
