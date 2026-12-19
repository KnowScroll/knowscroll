/**
 * What an attempt is counted at when its job ran the engine and ended with no cost on record (a job that failed has none: `cost_not_reported`).
 * The top of D-464's $0.3 to $0.6 a Reel, so a failing engine still reaches the library's spend cap (D-517) instead of spending without limit.
 */
export const UNREPORTED_REEL_COST_USD = 0.6;

/** How many jobs in a row that ran the engine and ended with no Reel stop the library for the rest of the UTC day (D-517, after D-464's brake). */
export const LIBRARY_FAILURE_STREAK = 5;
