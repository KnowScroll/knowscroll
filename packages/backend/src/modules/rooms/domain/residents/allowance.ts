/**
 * What a room's residents may spend unprompted (v6 5.5, replaces the fixed 40 a day of D-164). A room earns unprompted turns from
 * the people in it: a little for each human message and a little for each hour a person has the room open. Pure: no database,
 * clock, model or network.
 *
 * The window is the room's current UTC day. Everything is counted from its start: human messages, present-person time and the
 * unprompted turns already spent. A room whose people leave earns nothing more that day, and the next day starts from zero.
 */

/** The two rates that turn people into turns. Settings: `KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE` and `KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR`. */
export interface AllowanceRates {
  /** Unprompted turns a room earns for one human message. 0.34 is about one turn for every three messages. */
  readonly perMessage: number;
  /** Unprompted turns a room earns for one hour of one person having the room open. */
  readonly perPersonHour: number;
}

/** The starting values of the settings. The builder reports real spend after a week on dev, and these are tuned from it. */
export const ALLOWANCE_DEFAULTS: AllowanceRates = { perMessage: 0.34, perPersonHour: 2 };

/** What the room has done since its allowance window began. */
export interface AllowanceFacts {
  /** Messages people wrote in the room, not removed. */
  readonly humanMessages: number;
  /** Milliseconds people have had the room open, added over every person: two people for an hour is two hours. */
  readonly presentPersonMs: number;
  /** Unprompted turns that cost a call: a scene line, a reply, a find or a greeting. An asked turn is never counted here. */
  readonly spent: number;
}

const HOUR_MS = 3_600_000;
/** Rates are compared in thousandths, so a rate such as 0.34 never loses a turn to a rounding error of the machine. */
const MILLI = 1_000;

/** The start of the allowance window that holds `now`: the UTC day. */
export function allowanceWindowStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** The whole unprompted turns the window has earned so far: `floor(messages x perMessage + person-hours x perPersonHour)`. */
export function turnsEarned(
  facts: Pick<AllowanceFacts, 'humanMessages' | 'presentPersonMs'>,
  rates: AllowanceRates,
): number {
  const perMessage = Math.round(rates.perMessage * MILLI);
  const perHour = Math.round(rates.perPersonHour * MILLI);
  const thousandths = facts.humanMessages * perMessage + (facts.presentPersonMs * perHour) / HOUR_MS;
  return Math.floor(thousandths / MILLI + 1e-9);
}

/** The unprompted turns still available in the window: what was earned, less what was spent, never below zero. */
export function turnsAvailable(facts: AllowanceFacts, rates: AllowanceRates): number {
  return Math.max(0, turnsEarned(facts, rates) - facts.spent);
}
