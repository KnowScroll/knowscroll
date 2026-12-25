/**
 * `notifyOnChangeProps` for a query that only keeps a controller fresh and whose result nobody reads: the screen draws from
 * the controller's own state. Without it such a query draws its screen again as each fetch starts and ends, because its
 * answer (`Date.now()`) is never the same twice.
 */
export const RESULT_UNREAD: never[] = [];
