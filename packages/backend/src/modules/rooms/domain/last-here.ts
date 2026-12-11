/** How long ago, in the steps `lastHere` picks from. The wire contract (`RoomLastHereSchema`) has the same shape, and the use case parses into it. */
export type LastHere =
  | { readonly kind: 'today_hours'; readonly hours: number }
  | { readonly kind: 'last_night' }
  | { readonly kind: 'days'; readonly days: number }
  | { readonly kind: 'weeks'; readonly weeks: number }
  | { readonly kind: 'long_ago' };

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
/** Under this long ago, the answer is hours, whatever day it was. */
const HOURS_UNTIL_MS = 12 * HOUR_MS;
/** The evening that "last night" starts from, as a UTC hour. */
const EVENING_FROM_HOUR = 18;
/** "Last night" is said until this UTC hour of the morning. */
const MORNING_UNTIL_HOUR = 12;
/** Past this many weeks the answer is `long_ago`. */
const WEEKS_MAX = 4;

const dayOf = (time: Date): number => Math.floor(time.getTime() / DAY_MS);

/**
 * How long ago a member was last here, in steps too coarse to read a time off (Rooms v6). Pure: no database, no clock.
 *
 * The steps, from the newest:
 * - `today_hours`: under twelve hours ago, or any time earlier the same UTC day (so at most 23 hours). The number is whole hours,
 *   never less than one, because a lease that has only just ended is "1 h ago" and "0 h ago" would say they are here. Without the
 *   same-day rule a visit at 03:00 read at 15:00 would fall to `days` and say "yesterday".
 * - `last_night`: seen on the day before today (UTC) at or after 18:00, while now is before 12:00 today. It covers the twelve to
 *   eighteen hours the hours step has let go of; "here last night" reads better than "here 14 h ago" over breakfast.
 * - `days`: under seven days, whole days, at least one (so an afternoon visit read the next morning is "1 day ago").
 * - `weeks`: under five weeks, whole weeks.
 * - `long_ago`: anything older.
 *
 * A time ahead of `now` is read as `now`: a clock that disagrees must not turn a face into an error.
 */
export function lastHere(lastSeenAt: Date, now: Date): LastHere {
  const elapsed = Math.max(0, now.getTime() - lastSeenAt.getTime());
  const hoursAgo = { kind: 'today_hours', hours: Math.max(1, Math.floor(elapsed / HOUR_MS)) } as const;
  if (elapsed < HOURS_UNTIL_MS) return hoursAgo;
  const yesterdayEvening = dayOf(now) - dayOf(lastSeenAt) === 1 && lastSeenAt.getUTCHours() >= EVENING_FROM_HOUR;
  if (yesterdayEvening && now.getUTCHours() < MORNING_UNTIL_HOUR) return { kind: 'last_night' };
  if (dayOf(now) === dayOf(lastSeenAt)) return hoursAgo;
  if (elapsed < WEEK_MS) return { kind: 'days', days: Math.max(1, Math.floor(elapsed / DAY_MS)) };
  if (elapsed < (WEEKS_MAX + 1) * WEEK_MS) return { kind: 'weeks', weeks: Math.floor(elapsed / WEEK_MS) };
  return { kind: 'long_ago' };
}
